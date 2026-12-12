// หน้ารอบสำหรับสมาชิก (#/s/:sid): เลือกชื่อ → ลงชื่อ + หมายเหตุ / ยกเลิก, เห็น confirmed vs waitlist แบบ realtime
// Week 2: มาถึงแล้ว / พัก / กลับมาเล่น / กลับแล้ว + จำนวนเกม/ลำดับคิวของฉัน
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
import { rosterView, sessionSummary } from './roster.js';
import { copyAnnouncementButton } from './announce.js';
import { icon } from '../icons.js';

const byThaiName = (a, b) => a.name.localeCompare(b.name, 'th');

export function sessionView(outlet, { sid }) {
  let session;           // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let games = [];
  let members = null;    // null = กำลังโหลด (สมาชิกทุกก๊วน — ใช้ผ่าน groupMembers())
  let gid = null;        // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;       // "ฉันคือใคร" ของก๊วนนี้ (จำแยกต่อก๊วน)
  let picking = false;   // แสดงหน้าเลือกชื่อ
  const groupMembers = () => members?.filter(inGroup(gid)) ?? null;
  let busy = false;

  const headerEl = h('div');
  const meEl = h('div');
  const rosterEl = h('div');
  render(outlet, headerEl, meEl, rosterEl);

  // ---------- เลือกชื่อ ----------
  const search = h('input', {
    type: 'search', placeholder: 'พิมพ์ค้นหาชื่อ…', autocomplete: 'off',
    oninput: () => drawMe(),
  });

  function choose(m) {
    if (!confirm(`คุณคือ "${m.name}" ใช่ไหม?`)) return;
    myId = m.id;
    setMyMemberId(m.id, gid);
    picking = false;
    search.value = '';
    noteInput.value = '';   // ไม่ให้หมายเหตุของคนก่อนหน้าติดไปกับคนใหม่
    drawAll();
  }

  function pickerView() {
    if (members == null) return h('p', { class: 'muted' }, 'กำลังโหลดรายชื่อ…');
    const q = search.value.trim();
    const list = groupMembers().filter((m) => m.active && (!q || m.name.includes(q))).sort(byThaiName);
    return h('div', { class: 'card stack' },
      h('strong', {}, 'คุณคือใคร?'),
      h('p', { class: 'muted small', style: 'margin:0' }, 'เลือกชื่อตัวเองครั้งเดียว เครื่องนี้จะจำไว้'),
      search,
      list.length
        ? h('div', { class: 'name-grid' },
            list.map((m) => h('button', { class: 'btn secondary', type: 'button', onclick: () => choose(m) }, m.name)))
        : h('p', { class: 'muted' }, 'ไม่พบชื่อ — ถ้ายังไม่มีชื่อในก๊วน ให้แจ้ง admin'),
      myId ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => { picking = false; drawAll(); } }, 'ยกเลิก') : null,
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

  function cancel(me) {
    if (!confirm('ยกเลิกการลงชื่อ? (ถ้าลงใหม่จะไปต่อท้ายคิว)')) return;
    run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { status: 'cancelled' }), 'ยกเลิกแล้ว');
  }

  function saveNote(me, entry) {
    const next = prompt('หมายเหตุ (≤ 30 ตัวอักษร)', entry.note || '');
    if (next == null) return;
    const error = validateNote(next);
    if (error) return toast(error, 'error');
    run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { note: next.trim() }), 'บันทึกหมายเหตุแล้ว');
  }

  // ---------- หน้างาน (Week 2) ----------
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
      return h('div', { class: 'stack' },
        h('div', {},
          game
            ? h('span', { class: 'pill ok' }, [icon('shuttle'), `กำลังเล่น คอร์ท ${game.court}`])
            : h('span', { class: 'pill ok' }, pos >= 0 ? `รอคิว — ลำดับ ${pos + 1}` : 'อยู่ในคิว'),
          ' ', gamesLine),
        h('div', { class: 'row' },
          btn([icon('coffee'), 'พัก'], () => run(() => rest(sid, entry), 'พักแล้ว — ไม่ถูกจัดลงเกม'), 'btn secondary', !!game),
          btn([icon('home'), 'กลับบ้านแล้ว'], () => confirm('กลับบ้านแล้ว? (ยังนับว่ามาเล่นรอบนี้)') && run(() => leave(sid, entry), 'บันทึกแล้ว'), 'btn secondary', !!game),
        ),
        game ? h('p', { class: 'muted small', style: 'margin:0' }, 'จบเกมก่อนถึงจะพัก/กลับได้') : null,
      );
    }
    if (entry.status === 'resting') {
      return h('div', { class: 'stack' },
        h('div', {}, h('span', { class: 'pill warn' }, [icon('coffee'), 'พักอยู่ — ไม่ถูกจัดลงเกม']), ' ', gamesLine),
        h('div', { class: 'row' },
          btn('▶ กลับมาเล่น', () => run(() => resume(sid, entry), 'เข้าคิวแล้ว'), 'btn'),
          btn([icon('home'), 'กลับบ้านแล้ว'], () => confirm('กลับบ้านแล้ว? (ยังนับว่ามาเล่นรอบนี้)') && run(() => leave(sid, entry), 'บันทึกแล้ว')),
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
    const changeBtn = h('button', {
      class: 'btn small secondary', type: 'button', onclick: () => { picking = true; drawAll(); },
    }, 'ไม่ใช่ฉัน / เปลี่ยนชื่อ');

    if (!me || !me.active) {
      return h('div', { class: 'card stack' },
        h('p', { class: 'error', style: 'margin:0' }, me ? `"${me.name}" ถูกปิดใช้งาน — ติดต่อ admin` : 'ไม่พบชื่อที่เลือกไว้'),
        changeBtn);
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
        ? h('span', { class: 'pill ok' }, `ได้ที่แล้ว — ลำดับ ${ci + 1}`)
        : h('span', { class: 'pill warn' }, `Waitlist ลำดับ ${waitlist.findIndex((e) => e.id === me.id) + 1}`);
    } else {
      statusLine = h('span', { class: 'pill' }, entry ? 'ยกเลิกแล้ว' : 'ยังไม่ได้ลงชื่อ');
    }

    return h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('span', {}, 'ฉันคือ ', h('strong', {}, me.name)), changeBtn),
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
    render(headerEl,
      h('h1', {}, [icon('shuttle'), 'ลงชื่อตีแบด']),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, sessionSummary(session)),
      h('div', { class: 'row', style: 'margin-bottom:12px' },
        // คิวสด / สถิติ อยู่ในแถบเมนูล่างแล้ว (ขั้น 6)
        copyAnnouncementButton(() => ({ session, entries }))),
    );
  }
  function drawMe() {
    if (!session) return render(meEl);
    // วาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน → คืน focus/cursor ให้ช่องที่กำลังพิมพ์อยู่ (ช่องค้นหา/หมายเหตุ)
    const focused = document.activeElement;
    const keep = (focused === search || focused === noteInput) ? focused : null;
    const sel = keep ? [keep.selectionStart, keep.selectionEnd] : null;
    render(meEl, picking ? pickerView() : myStatusView());
    if (keep?.isConnected) {
      keep.focus();
      try { keep.setSelectionRange(...sel); } catch { /* type=search บาง browser ไม่รองรับ */ }
    }
  }
  function drawRoster() {
    if (!session) return render(rosterEl);
    render(rosterEl, rosterView(entries, session.capacity, { highlightId: myId }));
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
          if (g !== gid) { gid = g; myId = getMyMemberId(g); picking = !myId; }
        }
        drawAll();
      }, onError),
      watchEntries(sid, (list) => { entries = list; drawMe(); drawRoster(); }, onError),
      watchGames(sid, (list) => { games = list; drawMe(); }, onError),
      onSnapshot(collection(db, 'members'),
        (snap) => { members = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawMe(); }, onError),
    ];
    return () => stops.forEach((stop) => stop());
  });
}
