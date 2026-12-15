// หน้ารอบสำหรับสมาชิก (#/s/:sid): เลือกชื่อ → ลงชื่อ + หมายเหตุ / ยกเลิก, เห็น confirmed vs waitlist แบบ realtime
// Week 2: มาถึงแล้ว / พัก / กลับมาเล่น / กลับแล้ว + จำนวนเกม/ลำดับคิวของฉัน
// Phase 2 ข้อ 1 (LIFF แบบ A): ถ้าใช้ LIFF → รู้ตัวตนจาก LINE, เลือกชื่อครั้งเดียวแล้วผูก (members.lineKey),
//   ชื่อที่ผูกแล้วไม่แสดงให้เลือก, เปลี่ยนชื่อเองไม่ได้ (admin ยกเลิกการผูกได้)
import {
  db, collection, doc, setDoc, updateDoc, onSnapshot, serverTimestamp,
} from '../firebase.js';
import { afterSignIn, setCurrentGroup } from '../state.js';
import { groupIdOf, inGroup } from '../groups.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { buildQueue, canSelfCheckIn } from '../queue-state.js';
import { checkIn, rest, resume, leave } from '../onsite.js';
import { splitRoster } from '../roster.js';
import { validateNote } from '../validate.js';
import { getMyMemberId, setMyMemberId } from '../me.js';
import { askConfirm, askText } from '../dialogs.js';
import { liffEnabled, checkLine, initLiff } from '../liff.js';
import { resolveMe, lineStep } from '../line-key.js';
import { rosterView, sessionSummary } from './roster.js';
import { welcomeView } from './welcome.js';
import { personTag, profileHref } from './avatar.js';
import { copyAnnouncementButton, shareAnnouncementButton } from './announce.js';
import { icon } from '../icons.js';

const byThaiName = (a, b) => a.name.localeCompare(b.name, 'th');

export function sessionView(outlet, { sid }) {
  let session;           // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let entriesReady = false;
  let games = [];
  let members = null;    // null = กำลังโหลด (สมาชิกทุกก๊วน — ใช้ผ่าน groupMembers())
  let gid = null;        // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;       // "ฉันคือใคร" ของก๊วนนี้ (จำแยกต่อก๊วน)
  let picking = false;   // แสดงหน้าเลือกชื่อ
  const groupMembers = () => members?.filter(inGroup(gid)) ?? null;
  let busy = false;
  // LIFF: 'off' = ไม่ใช้ (เลือกชื่อแบบเดิม) / 'pending' = กำลังเช็ค / 'welcome' = การ์ดต้อนรับ รอกดปุ่ม /
  //   'login' = กำลังเข้าสู่ระบบ / 'redirect' / 'error' / 'ready'
  let line = liffEnabled() ? 'pending' : 'off';
  let loggedIn = null;   // null = ยังไม่รู้
  let lineKey = null;
  let lineError = null;
  let binding = false;   // กำลังเขียน lineKey
  // ผูกอัตโนมัติจากชื่อที่เครื่องนี้เคยเลือก ทำได้ครั้งเดียวต่อก๊วน (Q2) — หลังจากนั้นไม่ผูกเองอีก
  const autoBindKey = () => `badminton.lineChecked.${gid}`;
  const autoBindAllowed = () => { try { return !localStorage.getItem(autoBindKey()); } catch { return false; } };
  const autoBindDone = () => { try { localStorage.setItem(autoBindKey(), '1'); } catch { /* ไม่เป็นไร */ } };

  const headerEl = h('div');
  const meEl = h('div');
  const rosterEl = h('div', { class: 'peach-zone' });
  render(outlet, headerEl, meEl, rosterEl);

  // ---------- เลือกชื่อ ----------
  const search = h('input', {
    type: 'search', placeholder: 'พิมพ์ค้นหาชื่อ…', autocomplete: 'off',
    oninput: () => drawMe(),
  });

  async function choose(m) {
    if (line === 'ready') return bindLine(m, true);
    if (!(await askConfirm({ title: `คุณคือ "${m.name}" ใช่ไหม?`, ok: 'ใช่ ฉันเอง' }))) return;
    myId = m.id;
    setMyMemberId(m.id, gid);
    picking = false;
    search.value = '';
    noteInput.value = '';   // ไม่ให้หมายเหตุของคนก่อนหน้าติดไปกับคนใหม่
    drawAll();
  }

  // ---------- LIFF: ผูกชื่อกับ LINE ----------
  async function bindLine(m, ask) {
    if (binding) return;
    if (ask && !(await askConfirm({
      title: `คุณคือ "${m.name}" ใช่ไหม?`,
      body: 'ชื่อนี้จะผูกกับบัญชี LINE ของคุณ — เปลี่ยนเองไม่ได้ (ถ้าผิด ให้ admin ยกเลิกการผูก)',
      ok: 'ใช่ ผูกชื่อนี้',
    }))) return;
    binding = true; drawMe();
    let ok = false;
    try {
      await updateDoc(doc(db, 'members', m.id), { lineKey });
      ok = true;
      toast(`ผูก "${m.name}" กับ LINE แล้ว`);
    } catch (err) {
      toast(err.code === 'permission-denied'
        ? `ผูก "${m.name}" ไม่ได้ — ชื่อนี้ถูกผูกไปแล้วหรือถูกปิดใช้งาน (ถ้าเป็นชื่อคุณ ให้แจ้ง admin)`
        : 'ผูกไม่สำเร็จ: ' + err.message, 'error');
    }
    binding = false;
    if (ok) { search.value = ''; noteInput.value = ''; }
    reconcile();   // snapshot ของ members จะตามมาอีกที
  }

  /** ใช้ LIFF: ตัดสินว่าเป็นใครจาก lineKey (เรียกทุกครั้งที่ members / ก๊วน / lineKey เปลี่ยน) */
  function reconcile() {
    if (line !== 'ready' || members == null || !gid) return;
    const r = resolveMe(groupMembers(), lineKey, getMyMemberId(gid), autoBindAllowed() && !binding);
    if (binding && r.kind !== 'bound') return drawMe();   // รอผลการผูก
    autoBindDone();
    if (r.kind === 'autobind') return bindLine(r.member, false);
    if (r.kind === 'bound') {
      if (myId !== r.member.id) noteInput.value = '';
      myId = r.member.id;
      setMyMemberId(myId, gid);   // หน้าอื่น (คิวสด / จ่ายเงิน / สถิติ) ใช้ค่านี้ไฮไลต์ "ฉัน"
      picking = false;
    } else {
      myId = null;
      setMyMemberId(null, gid);   // ยังไม่ผูก → ล้างชื่อเดิมในเครื่อง (หน้าอื่นจะได้ไม่ไฮไลต์ผิดคน)
      picking = true;
    }
    drawMe(); drawRoster();
  }

  function startLine() {
    line = 'pending'; lineError = null; loggedIn = null; drawAll();
    checkLine().then((r) => {
      if (!r) { line = 'off'; return drawAll(); }
      loggedIn = r.loggedIn;
      decideLine();
    }, lineFailed);
  }

  /** เข้าสู่ระบบเลย หรือแสดงการ์ดต้อนรับก่อน — ยังไม่ได้เข้าสู่ระบบต้องรู้ก๊วนก่อน (ชื่อที่จำไว้แยกต่อก๊วน) */
  function decideLine() {
    if (line !== 'pending' || loggedIn === null || (!loggedIn && !gid)) return;
    if (lineStep({ loggedIn, storedId: gid && getMyMemberId(gid) }) === 'login') return loginLine();
    line = 'welcome';
    drawAll();
  }

  function loginLine() {
    line = 'login'; drawAll();
    initLiff().then((r) => {
      if (!r) line = 'off';
      else if (r.redirecting) line = 'redirect';
      else { line = 'ready'; lineKey = r.lineKey; }
      drawMe();
      reconcile();
    }, lineFailed);
  }

  function lineFailed(err) { line = 'error'; lineError = err.message; drawAll(); }

  // กดย้อนกลับจากหน้าเข้าสู่ระบบ LINE แล้วเบราว์เซอร์คืนหน้าเดิมทั้งหน้า → ไม่ค้างที่ "กำลังไป…"
  function onPageShow(event) {
    if (!event.persisted || line !== 'redirect') return;
    line = 'welcome';
    drawAll();
  }

  function lineStatusView() {
    if (line === 'error') {
      return h('div', { class: 'card stack' },
        h('p', { class: 'error', style: 'margin:0' }, `เชื่อมบัญชี LINE ไม่สำเร็จ: ${lineError}`),
        h('button', { class: 'btn', type: 'button', onclick: startLine }, 'ลองใหม่'));
    }
    return h('p', { class: 'muted' }, line === 'redirect' ? 'กำลังไปหน้าเข้าสู่ระบบ LINE…' : 'กำลังเชื่อมบัญชี LINE…');
  }

  function pickerView() {
    if (members == null) return h('p', { class: 'muted' }, 'กำลังโหลดรายชื่อ…');
    if (binding) return h('p', { class: 'muted' }, 'กำลังผูกชื่อกับ LINE…');
    const q = search.value.trim();
    const viaLine = line === 'ready';
    const list = groupMembers()
      .filter((m) => m.active && (!viaLine || !m.lineKey) && (!q || m.name.includes(q))).sort(byThaiName);
    return h('div', { class: 'card stack' },
      h('strong', {}, 'คุณคือใคร?'),
      h('p', { class: 'muted small', style: 'margin:0' }, viaLine
        ? 'เลือกชื่อตัวเองครั้งเดียว ระบบจะผูกกับบัญชี LINE นี้ (ชื่อที่มีคนผูกแล้วจะไม่แสดง)'
        : 'เลือกชื่อตัวเองครั้งเดียว เครื่องนี้จะจำไว้'),
      search,
      list.length
        ? h('div', { class: 'name-grid' },
            list.map((m) => h('button', { class: 'btn secondary', type: 'button', onclick: () => choose(m) }, m.name)))
        : h('p', { class: 'muted' }, viaLine
          ? 'ไม่พบชื่อ — ถ้ายังไม่มีชื่อในก๊วน หรือชื่อตัวเองถูกคนอื่นผูกไปแล้ว ให้แจ้ง admin'
          : 'ไม่พบชื่อ — ถ้ายังไม่มีชื่อในก๊วน ให้แจ้ง admin'),
      myId && !viaLine ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => { picking = false; drawAll(); } }, 'ยกเลิก') : null,
    );
  }

  // ---------- สถานะของฉัน ----------
  const noteInput = h('input', { type: 'text', maxlength: 30, placeholder: 'หมายเหตุ (ไม่บังคับ) เช่น 17.30' });

  async function run(fn, okMsg) {
    if (busy) return;
    busy = true;
    drawMe();
    const ok = await attempt(fn, okMsg);
    busy = false;
    drawMe();
    return ok;
  }

  function signUp(me, entry) {
    const error = validateNote(noteInput.value);
    if (error) return toast(error, 'error');
    const note = noteInput.value.trim();
    const ref = doc(db, 'sessions', sid, 'entries', me.id);
    run(() => (entry
      // เคยลงแล้วยกเลิก → ลงใหม่ต่อท้าย (rules บังคับ signedAt = เวลา server)
      ? updateDoc(ref, { status: 'signed', signedAt: serverTimestamp(), note })
      : setDoc(ref, {
          name: me.name, level: me.level, isGuest: false, status: 'signed', note,
          signedAt: serverTimestamp(), arrivedAt: null, gameOffset: 0, waitSince: null, paid: false,
        })), 'ลงชื่อแล้ว')
      .then((ok) => { if (ok) noteInput.value = ''; });
  }

  async function cancel(me) {
    if (!(await askConfirm({ title: 'ยกเลิกการลงชื่อ?', body: 'ถ้าลงใหม่จะไปต่อท้ายคิว', ok: 'ยกเลิกการลงชื่อ', cancel: 'ไม่ยกเลิก' }))) return;
    run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { status: 'cancelled' }), 'ยกเลิกแล้ว');
  }

  async function saveNote(me, entry) {
    const next = await askText({ title: 'หมายเหตุ', label: 'ไม่เกิน 30 ตัวอักษร เช่น มาสาย 20 นาที', value: entry.note || '', maxLength: 30 });
    if (next == null) return;
    const error = validateNote(next);
    if (error) return toast(error, 'error');
    run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { note: next.trim() }), 'บันทึกหมายเหตุแล้ว');
  }

  // ---------- หน้างาน (Week 2) ----------
  const askLeave = () => askConfirm({ title: 'กลับบ้านแล้ว?', body: 'ยังนับว่ามาเล่นรอบนี้ (หารค่าใช้จ่ายด้วย)', ok: 'กลับบ้านแล้ว' });

  function onsiteView(entry, confirmedIds) {
    const btn = (label, onclick, cls = 'btn secondary', disabled = false) =>
      h('button', { class: cls, type: 'button', disabled: busy || disabled, onclick }, label);
    const q = buildQueue(entries, games);
    const p = q.people.get(entry.id);
    const gamesLine = p && entry.status !== 'signed'
      ? h('span', { class: 'muted' }, `เล่นแล้ว ${p.gamesPlayed} เกม`)
      : null;

    if (entry.status === 'signed') {
      return canSelfCheckIn(entry, confirmedIds)
        ? h('div', { class: 'stack' },
            btn([icon('pin'), 'มาถึงสนามแล้ว'], () => run(() => checkIn(sid, entry, entries, games), 'เข้าคิวแล้ว'), 'btn'))
        : h('p', { class: 'muted small', style: 'margin:0' }, 'อยู่ใน waitlist — ถ้ามาถึงสนามแล้ว ให้แจ้ง admin เพื่อ check-in');
    }
    if (entry.status === 'arrived') {
      const game = p?.busy ? games.find((g) => g.id === p.gameId) : null;
      const pos = q.available.findIndex((x) => x.id === entry.id);
      // แถบคิวของฉัน (สีลูกขนไก่ แบบเดียวกับการ์ดในหน้าคิวสด) — ตอบ "ฉันได้เล่นเมื่อไหร่" ทันทีที่เปิดหน้านี้
      // โหมดทีม: คิวเป็นทีม ลำดับรายคนไม่มีความหมาย → ไม่แสดงเลข
      const numbered = pos >= 0 && session?.queueMode !== 'teams';
      const [big, label, text] = game ? [icon('shuttle'), `คอร์ท ${game.court}`, `กำลังเล่น คอร์ท ${game.court}`]
        : numbered ? [`#${pos + 1}`, 'ในคิว', `รอคิวลำดับที่ ${pos + 1} จาก ${q.available.length} คน`]
        : [icon('clock'), 'ในคิว', 'อยู่ในคิว'];
      return h('div', { class: 'stack' },
        h('a', { class: 'my-queue', href: `#/s/${sid}/queue` },
          h('span', { class: 'my-queue-big' }, big, h('span', { class: 'my-queue-label' }, label)),
          h('span', { class: 'grow' }, h('strong', {}, text), h('span', { class: 'small' }, game ? 'ดูคอร์ท ›' : 'ดูคิวสด ›'))),
        gamesLine,
        h('div', { class: 'row' },
          btn([icon('coffee'), 'พัก'], () => run(() => rest(sid, entry), 'พักแล้ว — ไม่ถูกจัดลงเกม'), 'btn secondary', !!game),
          btn([icon('home'), 'กลับบ้านแล้ว'], async () => (await askLeave()) && run(() => leave(sid, entry), 'บันทึกแล้ว'), 'btn secondary', !!game),
        ),
        game ? h('p', { class: 'muted small', style: 'margin:0' }, 'จบเกมก่อนถึงจะพัก/กลับได้') : null,
      );
    }
    if (entry.status === 'resting') {
      return h('div', { class: 'stack' },
        h('div', {}, h('span', { class: 'pill warn' }, [icon('coffee'), 'พักอยู่ — ไม่ถูกจัดลงเกม']), ' ', gamesLine),
        h('div', { class: 'row' },
          btn('▶ กลับมาเล่น', () => run(() => resume(sid, entry), 'เข้าคิวแล้ว'), 'btn'),
          btn([icon('home'), 'กลับบ้านแล้ว'], async () => (await askLeave()) && run(() => leave(sid, entry), 'บันทึกแล้ว')),
        ),
      );
    }
    if (entry.status === 'left') {
      return h('div', { class: 'stack' },
        h('div', {}, h('span', { class: 'pill' }, [icon('home'), 'กลับบ้านแล้ว']), ' ', gamesLine),
        h('div', { class: 'row' },
          btn([icon('pin'), 'กลับมาที่สนามอีกครั้ง'], () => run(() => checkIn(sid, entry, entries, games), 'เข้าคิวแล้ว'))),
      );
    }
    return null;
  }

  function myStatusView() {
    const me = groupMembers()?.find((m) => m.id === myId);
    if (members == null) return h('p', { class: 'muted' }, 'กำลังโหลด…');
    // ใช้ LIFF: เปลี่ยนชื่อเองไม่ได้ (ผูกกับ LINE แล้ว)
    const changeBtn = line === 'ready'
      ? h('span', { class: 'pill ok' }, 'ผูกกับ LINE แล้ว')
      : h('button', {
          class: 'btn small secondary', type: 'button', onclick: () => { picking = true; drawAll(); },
        }, 'ไม่ใช่ฉัน / เปลี่ยนชื่อ');

    if (me && !me.active) {
      return h('div', { class: 'card stack' },
        h('p', { class: 'error', style: 'margin:0' }, `"${me.name}" ถูกปิดใช้งาน — ติดต่อ admin`),
        line === 'ready' ? null : changeBtn);
    }
    // ชื่อที่จำไว้ไม่อยู่ในก๊วนนี้ (ถูกลบ / เปลี่ยนก๊วน) — ไม่ใช่ error ของผู้ใช้: ชวนเลือกชื่อใหม่
    if (!me) {
      return h('div', { class: 'card stack' },
        h('p', { style: 'margin:0' }, line === 'ready'
          ? 'ชื่อที่ผูกกับ LINE ไม่อยู่ในรายชื่อก๊วนนี้ — ติดต่อ admin ให้เพิ่มชื่อ'
          : 'ยังไม่รู้ว่าคุณคือใครในก๊วนนี้ — เลือกชื่อของคุณก่อนลงชื่อ'),
        line === 'ready' ? null : h('button', {
          class: 'btn', type: 'button', onclick: () => { picking = true; drawAll(); },
        }, 'เลือกชื่อของคุณ'));
    }

    const entry = entries.find((e) => e.id === me.id);
    const active = entry && entry.status !== 'cancelled';
    const open = session.status === 'open';
    let statusLine;
    const { confirmed, waitlist } = splitRoster(entries, session.capacity);
    const confirmedIds = new Set(confirmed.map((e) => e.id));
    if (active) {
      const ci = confirmed.findIndex((e) => e.id === me.id);
      statusLine = ci >= 0
        ? h('span', { class: 'pill ok' }, `ได้ที่แล้ว — ลงชื่อลำดับที่ ${ci + 1}`)
        : h('span', { class: 'pill warn' }, `สำรอง (waitlist) ลำดับที่ ${waitlist.findIndex((e) => e.id === me.id) + 1}`);
    } else {
      statusLine = h('span', { class: 'pill' }, entry ? 'ยกเลิกแล้ว' : 'ยังไม่ได้ลงชื่อ');
    }

    return h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('span', { class: 'row' }, 'ฉันคือ', personTag(me.name, me),
        h('a', { class: 'profile-link small', href: profileHref(me.id) }, 'โปรไฟล์ ›')), changeBtn),
      h('div', {}, statusLine, active && entry.note ? h('span', { class: 'muted' }, ` · ${entry.note}`) : null),
      !open
        ? h('div', { class: 'stack' },
            h('p', { class: 'muted', style: 'margin:0' }, 'รอบนี้ปิดแล้ว'),
            session.perHead != null
              ? h('a', { class: 'btn', href: `#/s/${sid}/bill` }, [icon('wallet'), `ดูยอด / จ่ายเงิน (คนละ ${session.perHead} บาท)`])
              : null)
        : active
          ? h('div', { class: 'stack' },
              onsiteView(entry, confirmedIds),
              h('div', { class: 'row' },
                h('button', { class: 'btn small secondary', type: 'button', disabled: busy, onclick: () => saveNote(me, entry) }, 'แก้หมายเหตุ'),
                // ยกเลิกได้เฉพาะก่อนมาถึงสนาม (rules: arrived → cancelled ไม่ได้)
                entry.status === 'signed'
                  ? h('button', { class: 'btn small danger', type: 'button', disabled: busy, onclick: () => cancel(me) }, 'ยกเลิก')
                  : null,
              ),
            )
          : h('div', { class: 'stack' },
              noteInput,
              h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => signUp(me, entry) },
                splitRoster(entries, session.capacity).full ? 'ลงชื่อ (เข้า waitlist)' : 'ลงชื่อ'),
            ),
    );
  }

  // ---------- วาด ----------
  function drawHeader() {
    if (session === undefined) return render(headerEl, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(headerEl, h('div', { class: 'card center' }, h('p', {}, 'ไม่พบรอบนี้'), h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก')));
    render(headerEl, h('section', { class: 'hero' },
      h('h1', {}, [icon('shuttle'), 'ลงชื่อตีแบด']),
      h('p', { class: 'hero-sub' }, sessionSummary(session)),
      // การ์ดต้อนรับ: เหลือปุ่มเข้าสู่ระบบปุ่มเดียว
      line === 'welcome' ? null : h('div', { class: 'row' },
        // คิวสด / สถิติ อยู่ในแถบเมนูล่างแล้ว (ขั้น 6)
        copyAnnouncementButton(() => ({ session, entries })),
        shareAnnouncementButton(() => ({ session, entries }))),
    ));
  }
  function drawMe() {
    if (!session) return render(meEl);
    // วาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน → คืน focus/cursor ให้ช่องที่กำลังพิมพ์อยู่ (ช่องค้นหา/หมายเหตุ)
    const focused = document.activeElement;
    const keep = (focused === search || focused === noteInput) ? focused : null;
    const sel = keep ? [keep.selectionStart, keep.selectionEnd] : null;
    const lineBusy = line === 'pending' || line === 'login' || line === 'redirect' || line === 'error';
    render(meEl, lineBusy ? lineStatusView()
      : line === 'welcome' ? welcomeView({ session, entries: entriesReady ? entries : null, onLogin: loginLine })
      : binding && !myId ? h('p', { class: 'muted' }, 'กำลังผูกชื่อกับ LINE…')
      : picking ? pickerView() : myStatusView());
    if (keep?.isConnected) {
      keep.focus();
      try { keep.setSelectionRange(...sel); } catch { /* type=search บาง browser ไม่รองรับ */ }
    }
  }
  function drawRoster() {
    rosterEl.hidden = !session;
    if (!session) return render(rosterEl);
    render(rosterEl, rosterView(entries, session.capacity, {
      highlightId: myId, members: new Map((members ?? []).map((m) => [m.id, m])),
    }));
  }
  function drawAll() { drawHeader(); drawMe(); drawRoster(); }
  drawAll();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        if (s) {
          const g = groupIdOf(s);
          setCurrentGroup(g);
          if (g !== gid) {
            gid = g;
            myId = line === 'off' ? getMyMemberId(g) : null;   // ใช้ LIFF → รอ reconcile ตัดสินจาก LINE
            picking = line === 'off' ? !myId : false;
          }
        }
        drawAll();
        decideLine();
        reconcile();
      }, onError),
      watchEntries(sid, (list) => { entries = list; entriesReady = true; drawMe(); drawRoster(); }, onError),
      watchGames(sid, (list) => { games = list; drawMe(); }, onError),
      onSnapshot(collection(db, 'members'),
        (snap) => { members = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawMe(); drawRoster(); reconcile(); }, onError),
    ];
    window.addEventListener('pageshow', onPageShow);
    stops.push(() => window.removeEventListener('pageshow', onPageShow));
    if (line === 'pending') startLine();
    return () => stops.forEach((stop) => stop());
  });
}
