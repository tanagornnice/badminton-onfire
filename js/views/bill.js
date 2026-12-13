// หน้าเก็บเงิน (#/s/:sid/bill) — spec ข้อ 7
// ทุกคน: ยอดคนละเท่าไร + QR PromptPay ยอด perHead + รายชื่อ จ่ายแล้ว/ค้าง + คัดลอกสรุป
// admin: ติ๊ก จ่ายแล้ว/ค้าง (rules: paid แก้ได้เฉพาะ admin)
// Week 4: สมาชิกกด "ฉันโอนแล้ว" (paidClaimedAt) → admin เห็นป้าย แล้วติ๊กยืนยันเอง
import { db, doc, updateDoc, serverTimestamp } from '../firebase.js';
import { afterSignIn, getState, subscribe, setCurrentGroup } from '../state.js';
import { groupIdOf, canAdminGroup } from '../groups.js';
import { h, render, toast, attempt, copyText } from '../dom.js';
import { watchSession, watchEntries } from '../data.js';
import { payersOf, formatBaht, formatBillSummary } from '../cost.js';
import { promptpayPayload, formatPhoneTarget } from '../promptpay.js';
import { qrSvg } from '../qr.js';
import { getMyMemberId } from '../me.js';
import { sessionSummary } from './roster.js';
import { showTextDialog, shareLineButton } from './announce.js';
import { icon } from '../icons.js';

/** ลิงก์หน้า bill (ตัด query string เช่น ?prod) */
export const billUrl = (sid) => `${location.origin}${location.pathname}#/s/${sid}/bill`;

export function billView(outlet, { sid }) {
  let session;
  let entries = [];
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;  // "ฉันคือใคร" ของก๊วนนี้
  const busyIds = new Set();

  const el = h('div');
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
        qrEl = h('p', { class: 'error' }, 'สร้าง QR ไม่ได้: ' + err.message);
      }
    }
    return qrEl;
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
  function setClaim(e, claimed) {
    if (claimBusy) return;
    if (!claimed && !confirm('ยกเลิกการแจ้งโอน?')) return;
    claimBusy = true;
    draw();
    attempt(() => updateDoc(doc(db, 'sessions', sid, 'entries', e.id), { paidClaimedAt: claimed ? serverTimestamp() : null }),
      claimed ? 'แจ้งโอนแล้ว — รอ admin ยืนยัน' : 'ยกเลิกการแจ้งแล้ว')
      .finally(() => { claimBusy = false; draw(); });
  }
  const claimed = (e) => !e.paid && e.paidClaimedAt != null;

  const summaryText = () => formatBillSummary({ groupName: getState().config?.groupName, session, entries, url: billUrl(sid) });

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
      return render(el, h('h1', {}, [icon('wallet'), 'เก็บเงิน']),
        h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, 'ยังไม่ได้ปิดรอบ — admin จะสรุปยอดหลังเล่นเสร็จ')));
    }

    const isAdmin = canAdminGroup(getState(), gid);
    const phone = getState().config?.promptpayPhone || '';
    const payers = payersOf(entries);
    const paidCount = payers.filter((e) => e.paid).length;
    const me = payers.find((e) => e.id === myId);
    const claimCount = payers.filter(claimed).length;

    // ---- ยอด + QR ----
    const amountCard = h('div', { class: 'card stack center' },
      h('div', { class: 'muted' }, 'คนละ'),
      h('div', { class: 'big-amount' }, `${formatBaht(session.perHead)} บาท`),
      me ? h('div', { class: 'stack', style: 'align-items:center' },
        me.paid
          ? h('span', { class: 'pill ok' }, [icon('check'), `${me.name} — จ่ายแล้ว`])
          : claimed(me)
            ? h('span', { class: 'pill info' }, `${me.name} — แจ้งโอนแล้ว รอ admin ยืนยัน`)
            : h('span', { class: 'pill warn' }, `${me.name} — ยังไม่ได้จ่าย`),
        me.paid ? null : claimed(me)
          ? h('button', { class: 'btn small secondary', type: 'button', disabled: claimBusy, onclick: () => setClaim(me, false) }, 'ยกเลิกการแจ้ง')
          : h('button', { class: 'btn', type: 'button', disabled: claimBusy, onclick: () => setClaim(me, true) }, [icon('send'), 'ฉันโอนแล้ว'])) : null,
      session.perHead > 0
        ? (formatPhoneTarget(phone)
            ? h('div', { class: 'stack' },
                qrBlock(phone, session.perHead),
                h('p', { class: 'muted small', style: 'margin:0' },
                  `สแกนด้วยแอปธนาคาร (PromptPay ${phone.slice(0, 3)}-xxx-${phone.slice(-4)}) · โอนแล้วกด "ฉันโอนแล้ว" หรือแจ้ง admin`))
            : h('p', { class: 'muted small' }, 'admin ยังไม่ได้ตั้งเบอร์ PromptPay (หน้าจัดการ → ตั้งค่าก๊วน)'))
        : null,
    );

    // ---- รายชื่อ ----
    const list = h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('strong', {}, `จ่ายแล้ว ${paidCount}/${payers.length}`),
        paidCount === payers.length ? h('span', { class: 'pill ok' }, 'ครบแล้ว') : h('span', { class: 'pill warn' }, `ค้าง ${payers.length - paidCount}`)),
      claimCount ? h('p', { class: 'muted small', style: 'margin:4px 0 0' }, [icon('send'), `แจ้งโอนแล้ว ${claimCount} คน${isAdmin ? ' — เช็คยอดเข้าแล้วติ๊กยืนยัน' : ' (รอ admin ยืนยัน)'}`]) : null,
      h('ol', { class: 'list roster-list' }, payers.map((e, i) => h('li', { class: `roster-row${e.id === myId ? ' me' : ''}` },
        h('span', { class: 'idx' }, `${i + 1}.`),
        h('span', { class: 'grow' }, h('span', { class: 'name' }, e.name), e.isGuest ? h('span', { class: 'muted small' }, ' (แขก)') : null,
          isAdmin && claimed(e) ? h('span', { class: 'pill small info', style: 'margin-left:6px' }, [icon('send'), 'แจ้งโอนแล้ว']) : null),
        isAdmin
          ? h('label', { class: 'paid-toggle' },
              h('input', { type: 'checkbox', checked: !!e.paid, disabled: busyIds.has(e.id), onchange: () => togglePaid(e) }),
              e.paid ? 'จ่ายแล้ว' : 'ค้าง')
          : h('span', { class: `pill small ${e.paid ? 'ok' : claimed(e) ? 'info' : 'warn'}` }, e.paid ? 'จ่ายแล้ว' : claimed(e) ? 'แจ้งโอนแล้ว' : 'ค้าง')))),
    );

    render(el,
      h('h1', {}, [icon('wallet'), 'เก็บเงิน']),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, sessionSummary(session)),
      h('div', { class: 'row', style: 'margin-bottom:12px' },
        h('button', { class: 'btn small secondary', type: 'button', onclick: copySummary }, [icon('copy'), 'คัดลอกสรุป']),
        shareLineButton(summaryText),
        isAdmin ? h('a', { class: 'btn small secondary', href: `#/admin/s/${sid}` }, 'จัดการรอบ') : null),
      amountCard,
      list,
      h('p', { class: 'muted small' },
        `ค่าคอร์ท ${formatBaht(session.courtFee)} + ลูก ${formatBaht(session.shuttleCount)}×${formatBaht(session.shuttlePrice)} บาท · หารตามคนที่ check-in จริง`),
    );
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        if (s) { gid = groupIdOf(s); myId = getMyMemberId(gid); setCurrentGroup(gid); }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; draw(); }, onError),
      subscribe(() => draw()), // config (เบอร์/ชื่อก๊วน) + สิทธิ์ admin มาทีหลังได้
    ];
    return () => stops.forEach((s) => s());
  });
}
