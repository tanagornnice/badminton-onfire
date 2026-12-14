// หน้าแรก + เลือกก๊วน (phase 2 ข้อ 4: หลายก๊วน)
//  #/          → มีก๊วนเดียว หรือเคยเลือกก๊วนแล้ว → ไปหน้าก๊วนนั้น / ยังไม่เคยเลือก → หน้าเลือกก๊วน
//  #/groups    → รายชื่อก๊วนทั้งหมด (เปลี่ยนก๊วน)
//  #/g/:gid    → รอบที่เปิดอยู่ของก๊วน: มีรอบเดียว → ไปหน้ารอบนั้นเลย / หลายรอบ → ให้เลือก
import { getState, subscribe, setCurrentGroup, hasChosenGroup } from '../state.js';
import { h, render } from '../dom.js';
import { watchOpenSessions } from '../data.js';
import { groupTitle } from '../groups.js';
import { sessionSummary } from './roster.js';
import { icon } from '../icons.js';

// สีไอคอนนูนของการ์ดก๊วน (วนตามลำดับ)
const TILE_TONES = ['', 'orange', 'blue', 'yellow'];
const tile = (name, tone = '') => {
  const svg = icon(name);
  svg.classList.add('tile');
  if (tone) svg.classList.add(tone);
  return svg;
};

const loading = () => h('p', { class: 'muted center' }, 'กำลังโหลด…');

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
      h('h1', {}, 'เลือกก๊วน'),
      h('div', { class: 'menu tiles' },
        s.groups.map((g, i) => {
          const current = g.id === s.groupId && hasChosenGroup();
          return h('a', { class: `card${current ? ' current' : ''}`, href: `#/g/${g.id}` },
            current ? h('span', { class: 'badge green' }, 'ใช้อยู่') : null,
            tile('users', TILE_TONES[i % TILE_TONES.length]),
            h('strong', {}, groupTitle(g)));
        })),
      h('p', { class: 'muted small center' }, h('a', { class: 'tap-link', href: '#/status' }, 'สถานะระบบ / UID')),
    );
  });
}

export function groupHomeView(outlet, { gid }) {
  render(outlet, loading());
  let stopSessions = null;
  let shownFor = null;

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
        render(outlet,
          h('h1', {}, 'รอบที่เปิดลงชื่อ'),
          h('p', { class: 'muted', style: 'margin-top:-6px' }, groupTitle(getGroup())),
          sessions.length
            ? h('div', { class: 'menu' },
                sessions.map((x) => h('a', { class: 'card', href: `#/s/${x.id}` },
                  tile('shuttle'), h('span', { class: 'grow' }, sessionSummary(x)))))
            : h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'ตอนนี้ยังไม่มีรอบที่เปิดลงชื่อ')),
          multi() ? h('p', { class: 'center' }, h('a', { class: 'btn small secondary', href: '#/groups' }, 'เปลี่ยนก๊วน')) : null,
          h('p', { class: 'muted small center' }, h('a', { class: 'tap-link', href: '#/status' }, 'สถานะระบบ / UID')),
        );
      },
      (err) => render(outlet, h('p', { class: 'error' }, 'โหลดรอบไม่สำเร็จ: ' + err.message)));
  });

  // groups โหลดหลัง sign in เสมอ (state.js) → ถึงตรงนี้อ่าน sessions ได้แล้ว
  const getGroup = () => getState().groups?.find((g) => g.id === gid);
  const multi = () => (getState().groups?.length ?? 0) > 1;
  return () => { stopState(); stopSessions?.(); };
}
