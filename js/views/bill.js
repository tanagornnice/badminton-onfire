// หน้าเก็บเงิน (#/s/:sid/bill) — spec ข้อ 7
// ทุกคน: ยอดคนละเท่าไร + QR PromptPay ยอด perHead + รายชื่อ จ่ายแล้ว/ค้าง + คัดลอกสรุป
// admin: ติ๊ก จ่ายแล้ว/ค้าง (rules: paid แก้ได้เฉพาะ admin)
// Week 4: สมาชิกกด "ฉันโอนแล้ว" (paidClaimedAt) → admin เห็นป้าย แล้วติ๊กยืนยันเอง
import { errorText } from '../error-text.js';
import { db, doc, updateDoc, serverTimestamp } from '../firebase.js';
import { afterSignIn, getState, subscribe, setCurrentGroup } from '../state.js';
import { groupIdOf, canAdminGroup, groupTitle } from '../groups.js';
import { h, render, toast, attempt, copyText } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { sessionResultLine } from '../stats.js';
import { payersOf, formatBaht, formatBillSummary } from '../cost.js';
import { formatThaiDate } from '../line-text.js';
import { promptpayPayload, formatPhoneTarget } from '../promptpay.js';
import { qrSvg } from '../qr.js';
import { saveQrImage } from '../qr-image.js';
import { getMyMemberId } from '../me.js';
import { payBar } from '../my-bar.js';
import { mebar } from './mebar.js';
import { createBarMotion } from '../motion.js';
import { showTextDialog, shareLineButton } from './announce.js';
import { icon } from '../icons.js';
import { loadMyOwed } from '../owed-data.js';
import { askConfirm } from '../dialogs.js';

/** ลิงก์หน้า bill (ตัด query string เช่น ?prod) */
export const billUrl = (sid) => `${location.origin}${location.pathname}#/s/${sid}/bill`;

const maskPhone = (phone) => `${phone.slice(0, 3)}-xxx-${phone.slice(-4)}`;

export function billView(outlet, { sid }) {
  let session;
  let entries = [];
  let games = [];   // ใช้ทำบรรทัดผลเล่นในข้อความสรุป
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;  // "ฉันคือใคร" ของก๊วนนี้
  const busyIds = new Set();
  let owed = null;      // ค้างจ่ายจากรอบก่อนของฉัน (โหลดครั้งเดียวต่อการเปิดหน้า)
  let owedFor = null;

  function loadOwed() {
    if (!gid || !myId || owedFor === `${gid}|${myId}`) return;
    owedFor = `${gid}|${myId}`;
    loadMyOwed(gid, myId, sid)
      .then((items) => { owed = items; draw(); })
      .catch(() => { owed = []; }); // โหลดไม่ได้ก็ไม่แสดงการ์ด (ไม่ใช่ส่วนหลักของหน้า)
  }

  /** "ค้างจ่ายจากรอบก่อน" — แสดงเฉพาะตอนมียอดค้าง */
  function owedCard() {
    if (!owed?.length) return null;
    const total = owed.reduce((t, i) => t + Math.round(i.amount * 100), 0) / 100;
    // รอบนี้ปิดแล้วและฉันยังไม่ได้จ่าย → บอกยอดรวมทั้งหมดที่ต้องจ่าย (ยังจ่ายทีละรอบ)
    const meNow = session?.status === 'closed' && session.perHead > 0 ? payersOf(entries).find((e) => e.id === myId) : null;
    const due = meNow && !meNow.paid ? Math.round(session.perHead * 100) : 0;
    const grand = (Math.round(total * 100) + due) / 100;
    return h('section', { class: 'card owed-card' },
      h('div', { class: 'row between' },
        h('h2', {}, session?.status === 'open' ? 'ค้างจ่ายจากรอบก่อน' : 'ค้างจ่ายรอบอื่น'),
        h('span', { class: 'pill warn' }, `รวม ${formatBaht(total)} บาท`)),
      h('ul', { class: 'list' }, owed.map((i) => h('li', {},
        h('a', { class: 'row between owed-row', href: `#/s/${i.sid}/bill` },
          h('span', {}, formatThaiDate(i.date)),
          h('span', { class: 'row', style: 'gap:6px' },
            i.claimed ? h('span', { class: 'pill small info' }, 'แจ้งโอนแล้ว') : null,
            h('strong', {}, `${formatBaht(i.amount)} บาท`), icon('chevron')))))),
      grand > total
        ? h('div', { class: 'row between owed-grand' },
            h('span', {}, 'รวมรอบนี้ด้วย'), h('strong', {}, `${formatBaht(grand)} บาท`))
        : null,
      h('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'แตะรอบเพื่อสแกนจ่าย / กด "ฉันโอนแล้ว"'));
  }

  const el = h('div');
  const barMotion = createBarMotion();
  let entriesReady = false;
  render(outlet, el);

  // QR วาดใหม่เฉพาะตอนยอด/เบอร์เปลี่ยน (ไม่ต้องสร้างทุก snapshot)
  let qrKey = null;
  let qrEl = null;
  function qrBlock(phone, amount) {
    const key = `${phone}|${amount}`;
    if (key !== qrKey) {
      qrKey = key;
      try {
        qrEl = h('div', { class: 'qr-box' },
          qrSvg(promptpayPayload(phone, amount), { size: 240, label: `QR PromptPay ${amount} บาท` }));
      } catch (err) {
        qrEl = h('p', { class: 'error' }, 'สร้าง QR ไม่ได้: ' + errorText(err));
      }
    }
    return qrEl;
  }

  let saving = false;
  async function saveQr(phone) {
    if (saving) return;
    saving = true;
    try {
      const amount = session.perHead;
      await saveQrImage({
        payload: promptpayPayload(phone, amount), title: `${formatBaht(amount)} บาท`, name: `promptpay-${session.date}-${amount}.png`,
        lines: [`PromptPay ${maskPhone(phone)}`, `${groupTitle(getState().config)} · ${formatThaiDate(session.date)}`],
      });
    } catch (err) {
      console.error(err);
      toast('บันทึกรูปไม่สำเร็จ แคปหน้าจอแทนได้', 'error');
    } finally { saving = false; }
  }

  function togglePaid(e) {
    if (busyIds.has(e.id)) return;
    busyIds.add(e.id);
    draw();
    attempt(() => updateDoc(doc(db, 'sessions', sid, 'entries', e.id), { paid: !e.paid }),
      e.paid ? `${e.name}: ค้างจ่าย` : `${e.name}: จ่ายแล้ว ✅`)
      .finally(() => { busyIds.delete(e.id); draw(); });
  }

  let claimBusy = false;
  async function setClaim(e, claimed) {
    if (claimBusy) return;
    if (!claimed && !(await askConfirm({ title: 'ยกเลิกการแจ้งโอน?', body: 'แอดมินจะเห็นว่าคุณยังไม่ได้โอน', ok: 'ยกเลิกการแจ้ง', cancel: 'ไม่ยกเลิก' }))) return;
    claimBusy = true;
    draw();
    attempt(() => updateDoc(doc(db, 'sessions', sid, 'entries', e.id), { paidClaimedAt: claimed ? serverTimestamp() : null }),
      claimed ? 'แจ้งโอนแล้ว — รอแอดมินยืนยัน' : 'ยกเลิกการแจ้งแล้ว')
      .finally(() => { claimBusy = false; draw(); });
  }
  const claimed = (e) => !e.paid && e.paidClaimedAt != null;

  const summaryText = () => formatBillSummary({
    groupName: getState().config?.groupName, session, entries, url: billUrl(sid),
    results: sessionResultLine(games, new Map(entries.map((e) => [e.id, e.name]))),
  });

  async function copySummary() {
    const text = summaryText();
    if (await copyText(text)) toast('คัดลอกสรุปแล้ว — วางในกลุ่ม LINE ได้เลย');
    else showTextDialog(text);
  }

  function draw() {
    if (session === undefined) return render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) {
      return render(el, h('div', { class: 'card center' }, h('p', {}, 'ไม่พบรอบนี้'), h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก')));
    }
    if (session.status !== 'closed' || session.perHead == null) {
      return render(el,
        h('div', { class: 'band' }, h('h1', { class: 'sr-only' }, 'จ่ายเงิน'),
          h('div', { class: 'band-mid' }, 'ยังไม่มียอด'), h('p', {}, 'แอดมินจะสรุปยอดหลังเล่นเสร็จ')),
        h('div', { class: 'sheet' }, owedCard(), h('p', { class: 'muted', style: 'margin:0' }, 'ยอดของรอบนี้และ QR สำหรับจ่ายจะขึ้นที่หน้านี้')));
    }

    const isAdmin = canAdminGroup(getState(), gid);
    const phone = getState().config?.promptpayPhone || '';
    const payers = payersOf(entries);
    const paidCount = payers.filter((e) => e.paid).length;
    const me = payers.find((e) => e.id === myId);
    const claimCount = payers.filter(claimed).length;

    // ---- QR ----
    const qr = session.perHead > 0
      ? h('section', { class: 'card center' },
          formatPhoneTarget(phone)
            ? [qrBlock(phone, session.perHead),
                h('p', { class: 'muted small', style: 'margin:4px 0 0' }, `PromptPay ${maskPhone(phone)}`),
                h('button', { class: 'btn', type: 'button', style: 'margin-top:12px', onclick: () => saveQr(phone) }, [icon('import'), 'บันทึกรูป QR']),
                h('p', { class: 'muted small', style: 'margin:8px 0 0' }, 'บันทึกแล้วเลือกสแกนจากรูปในแอปธนาคาร')]
            : h('p', { class: 'muted', style: 'margin:0' }, 'แอดมินยังไม่ได้ตั้งเบอร์ PromptPay (หน้าจัดการ → ตั้งค่าก๊วน)'))
      : null;

    // ---- ที่มาของยอด ----
    const line = (label, value) => h('li', { class: 'row between' }, h('span', {}, label), h('strong', {}, value));
    const breakdown = h('section', { class: 'card' },
      h('h2', {}, 'คิดจาก'),
      h('ul', { class: 'list bill-lines' },
        line('ค่าคอร์ท', formatBaht(session.courtFee)),
        line(`ลูก ${formatBaht(session.shuttleCount)} × ${formatBaht(session.shuttlePrice)}`, formatBaht(session.shuttleCount * session.shuttlePrice)),
        line(`หาร ${payers.length} คนที่มาเล่น (ปัดขึ้น)`, `${formatBaht(session.perHead)} บาท`)));

    // ---- รายชื่อ ----
    const list = h('section', { class: 'card' },
      h('div', { class: 'row between' },
        h('h2', {}, `จ่ายแล้ว ${paidCount}/${payers.length} คน`),
        paidCount === payers.length ? h('span', { class: 'pill ok' }, 'ครบแล้ว') : h('span', { class: 'pill warn' }, `ค้าง ${payers.length - paidCount}`)),
      claimCount ? h('p', { class: 'muted small', style: 'margin:4px 0 0' }, [icon('send'), `แจ้งโอนแล้ว ${claimCount} คน${isAdmin ? ' — เช็คยอดเข้าแล้วติ๊กยืนยัน' : ' (รอแอดมินยืนยัน)'}`]) : null,
      h('ol', { class: 'list roster-list' }, payers.map((e, i) => h('li', { class: `roster-row${e.id === myId ? ' me' : ''}` },
        h('span', { class: 'idx' }, String(i + 1)),
        h('span', { class: 'grow' }, h('span', { class: 'name' }, e.name), e.isGuest ? h('span', { class: 'muted small' }, ' (แขก)') : null,
          isAdmin && claimed(e) ? h('span', { class: 'pill small info', style: 'margin-left:6px' }, [icon('send'), 'แจ้งโอนแล้ว']) : null),
        isAdmin
          ? h('label', { class: 'paid-toggle' },
              h('input', { type: 'checkbox', checked: !!e.paid, disabled: busyIds.has(e.id), onchange: () => togglePaid(e) }),
              e.paid ? 'จ่ายแล้ว' : 'ค้าง')
          : h('span', { class: `pill small ${e.paid ? 'ok' : claimed(e) ? 'info' : 'warn'}` }, e.paid ? 'จ่ายแล้ว' : claimed(e) ? 'แจ้งโอนแล้ว' : 'ค้าง')))),
    );

    const bar = payBar(me);
    render(el,
      h('div', { class: 'band' },
        h('h1', { class: 'sr-only' }, 'จ่ายเงิน'),
        h('div', { class: 'band-big' }, formatBaht(session.perHead), h('span', { class: 'band-unit' }, ' บาท')),
        h('p', {}, !me ? 'ต่อคน' : me.paid ? [icon('check'), `${me.name} จ่ายแล้ว`]
          : claimed(me) ? `${me.name} แจ้งโอนแล้ว รอแอดมินยืนยัน` : `${me.name} ยังไม่ได้จ่าย`)),
      h('div', { class: 'sheet' },
        qr,
        owedCard(),
        breakdown,
        list,
        h('div', { class: 'grid-2 sheet-actions' },
          shareLineButton(summaryText),
          h('button', { class: 'btn small secondary', type: 'button', onclick: copySummary }, [icon('copy'), 'คัดลอกสรุป'])),
        isAdmin ? h('a', { class: 'btn small secondary block', href: `#/admin/s/${sid}` }, 'จัดการรอบ') : null),
      mebar(bar, { disabled: claimBusy, onAct: (action) => setClaim(me, action === 'claim') }));
    barMotion(el, bar, entriesReady);
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        if (s) { gid = groupIdOf(s); myId = getMyMemberId(gid); setCurrentGroup(gid); loadOwed(); }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; entriesReady = true; draw(); }, onError),
      watchGames(sid, (list) => { games = list; }, onError), // ไม่ต้องวาดใหม่ — ใช้ตอนกดส่ง/คัดลอก
      subscribe(() => draw()), // config (เบอร์/ชื่อก๊วน) + สิทธิ์ admin มาทีหลังได้
    ];
    const onShow = () => { if (!document.hidden) draw(); };   // กลับมาเปิดจอ → เล่นสิ่งที่เปลี่ยนไประหว่างนั้น
    document.addEventListener('visibilitychange', onShow);
    stops.push(() => document.removeEventListener('visibilitychange', onShow));
    return () => stops.forEach((s) => s());
  });
}
