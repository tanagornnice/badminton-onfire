// หน้าแรก + เลือกก๊วน (phase 2 ข้อ 4: หลายก๊วน)
//  #/          → มีก๊วนเดียว หรือเคยเลือกก๊วนแล้ว → ไปหน้าก๊วนนั้น / ยังไม่เคยเลือก → หน้าเลือกก๊วน
//  #/groups    → รายชื่อก๊วนทั้งหมด (เปลี่ยนก๊วน)
//  #/g/:gid    → รอบที่เปิดอยู่ของก๊วน: มีรอบเดียว → ไปหน้ารอบนั้นเลย / หลายรอบ → ให้เลือก
import { errorText } from '../error-text.js';
import { getState, subscribe, setCurrentGroup, hasChosenGroup } from '../state.js';
import { h, render } from '../dom.js';
import { watchOpenSessions } from '../data.js';
import { groupTitle } from '../groups.js';
import { db, doc, getDoc } from '../firebase.js';
import { getMyMemberId } from '../me.js';
import { pickLive, dayTag } from '../rounds.js';
import { sessionLines } from './roster.js';
import { pageBand, linkRow } from './page.js';
import { hero } from './hero.js';

const loading = () => h('p', { class: 'muted center' }, 'กำลังโหลด…');

/** ฉันลงชื่อรอบนี้หรือยัง → [class ของป้าย, ข้อความ] */
const myStatus = (entry) => (!entry || entry.status === 'cancelled' ? ['warn', 'ยังไม่ลงชื่อ']
  : entry.status === 'signed' ? ['ok', 'ลงชื่อแล้ว'] : ['ok', 'มาถึงแล้ว']);

/** แถวของรอบ: รอบปัจจุบันขึ้นก่อน + บอกว่าวันไหนและฉันลงชื่อหรือยัง (mine: sid → entry | null, ยังไม่รู้ = ไม่มี key) */
function roundRows(sessions, mine) {
  const live = pickLive(sessions);
  return [...sessions].sort((a, b) => (b.id === live.id) - (a.id === live.id)).map((x) => {
    const [title, href, sub] = sessionLines(x, `#/s/${x.id}`);
    const [cls, text] = mine.has(x.id) ? myStatus(mine.get(x.id)) : [];
    const tag = dayTag(x.date);
    return linkRow('shuttle', title, href, [sub, h('span', { class: 'round-tags' },
      h('span', { class: `pill small${tag === 'วันนี้' ? ' today' : ''}` }, tag),
      text ? h('span', { class: `pill small ${cls}` }, text) : null)]);
  });
}

export function homeView(outlet) {
  render(outlet, loading());
  return subscribe((s) => {
    if (!s.groups) return;
    const known = s.groups.some((g) => g.id === s.groupId);
    if (s.groups.length === 1) location.replace(`#/g/${s.groups[0].id}`);
    else if (known && hasChosenGroup()) location.replace(`#/g/${s.groupId}`);
    else location.replace('#/groups');
  });
}

export function groupsView(outlet) {
  render(outlet, loading());
  return subscribe((s) => {
    if (!s.groups) return;
    render(outlet,
      pageBand(null, 'เลือกก๊วน'),
      h('div', { class: 'sheet' },
        h('ul', { class: 'list link-list' }, s.groups.map((g) => linkRow('users', groupTitle(g), `#/g/${g.id}`,
          g.id === s.groupId && hasChosenGroup() ? 'ใช้อยู่' : null)))),
    );
  });
}

export function groupHomeView(outlet, { gid }) {
  render(outlet, loading());
  let stopSessions = null;
  let shownFor = null;
  let drawn = 0;   // รายการชุดล่าสุด (ออกจากหน้าแล้ว → คำตอบที่มาช้าต้องไม่วาดทับ)

  const stopState = subscribe((s) => {
    if (!s.groups) return;
    const group = s.groups.find((g) => g.id === gid);
    if (!group) {
      shownFor = null;
      stopSessions?.(); stopSessions = null;
      return render(outlet, h('div', { class: 'card center' },
        h('p', {}, 'ไม่พบก๊วนนี้'), h('a', { href: '#/groups', class: 'btn secondary' }, 'เลือกก๊วน')));
    }
    setCurrentGroup(gid);
    if (shownFor === gid) return;
    shownFor = gid;
    stopSessions = watchOpenSessions(gid,
      (sessions) => {
        if (sessions.length === 1) {
          location.replace(`#/s/${sessions[0].id}`);
          return;
        }
        const mine = new Map();
        const draw = () => render(outlet,
          hero('home', pageBand(null, 'รอบที่เปิดลงชื่อ')),
          h('div', { class: 'sheet' },
            sessions.length
              ? h('ul', { class: 'list link-list' }, roundRows(sessions, mine))
              : h('p', { class: 'muted', style: 'margin-top:0' }, 'ตอนนี้ยังไม่มีรอบที่เปิดลงชื่อ'),
            multi() ? h('p', { class: 'center' }, h('a', { class: 'btn small secondary', href: '#/groups' }, 'เปลี่ยนก๊วน')) : null),
        );
        draw();
        const myId = getMyMemberId(gid);
        const turn = ++drawn;
        if (myId) for (const x of sessions) {
          getDoc(doc(db, 'sessions', x.id, 'entries', myId))
            .then((snap) => { if (turn === drawn) { mine.set(x.id, snap.data() ?? null); draw(); } }, () => {});   // ไม่รู้ = ไม่แสดงป้าย
        }
      },
      (err) => render(outlet, h('p', { class: 'error' }, 'โหลดรอบไม่สำเร็จ: ' + errorText(err))));
  });

  // groups โหลดหลัง sign in เสมอ (state.js) → ถึงตรงนี้อ่าน sessions ได้แล้ว
  const multi = () => (getState().groups?.length ?? 0) > 1;
  return () => { drawn++; stopState(); stopSessions?.(); };
}
