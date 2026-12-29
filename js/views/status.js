// หน้าสถานะระบบ (#/status): ดู UID สำหรับขอสิทธิ์ admin + ตรวจการเชื่อมต่อ
import { errorText } from '../error-text.js';
import { db, USE_EMULATOR, collection, onSnapshot } from '../firebase.js';
import { subscribe } from '../state.js';
import { inGroup, groupTitle, roleName } from '../groups.js';
import { LIFF_ID } from '../liff-config.js';
import { liffEnabled } from '../liff.js';
import { h, render, toast } from '../dom.js';
import { appVersion } from '../update.js';
import { pageBand } from './page.js';

export function statusView(outlet) {
  let members = null;
  let membersError = null;
  let appState = null;
  let stopMembers = null;

  function draw() {
    const s = appState;
    const userType = !s?.user ? 'กำลังเชื่อมต่อ…'
      : s.user.isAnonymous ? 'สมาชิก (anonymous)'
      : `Google: ${s.user.email || s.user.displayName || '-'}`;
    const role = s?.isAdmin ? h('span', { class: 'pill ok' }, roleName(s.adminRole))
      : s?.user && !s.user.isAnonymous ? h('span', { class: 'pill warn' }, 'ยังไม่ใช่แอดมิน')
      : h('span', { class: 'pill' }, '-');

    render(outlet,
      pageBand(['#/', 'กลับหน้าแรก'], 'สถานะระบบ'),
      h('div', { class: 'sheet' }, h('div', { class: 'card' },
        h('dl', { class: 'kv' },
          h('dt', {}, 'เวอร์ชัน'), h('dd', {}, appVersion()),
          h('dt', {}, 'Backend'), h('dd', {}, USE_EMULATOR ? 'Emulator (localhost)' : 'Firebase จริง'),
          h('dt', {}, 'ผู้ใช้'), h('dd', {}, userType),
          h('dt', {}, 'รหัสบัญชี'), h('dd', {}, s?.user?.uid || '-'),
          h('dt', {}, 'สิทธิ์'), h('dd', {}, role),
          h('dt', {}, 'ก๊วนปัจจุบัน'), h('dd', {}, s?.config?.groupName ? groupTitle(s.config) : '(ยังไม่ตั้งชื่อ)'),
          h('dt', {}, 'จำนวนก๊วน'), h('dd', {}, s?.groups ? String(s.groups.length) : 'กำลังโหลด…'),
          h('dt', {}, 'LINE (LIFF)'), h('dd', {},
            USE_EMULATOR ? (liffEnabled() ? 'จำลอง (emulator)' : 'ไม่ใช้ใน emulator — เลือกชื่อแบบเดิม (?liffmock= เพื่อจำลอง)')
              : LIFF_ID ? `เปิดใช้ (${LIFF_ID})` : 'ยังไม่ใช้ — เลือกชื่อแบบเดิม'),
          h('dt', {}, 'สมาชิก'), h('dd', {},
            membersError ? h('span', { class: 'error' }, membersError)
            : members == null ? 'กำลังโหลด…'
            : (() => {
                const mine = members.filter(inGroup(s?.groupId));
                const bound = mine.filter((m) => m.lineKey).length;
                return `${mine.length} คน (active ${mine.filter((m) => m.active).length}`
                  + `${bound ? `, ผูก LINE ${bound}` : ''})`;
              })()),
        ),
      ),
      s?.user && !s.user.isAnonymous && !s.isAdmin
        ? h('div', { class: 'card stack' },
            h('p', { class: 'muted', style: 'margin:0' },
              'บัญชีนี้ยังไม่เป็นแอดมิน — ส่งรหัสบัญชีนี้ให้แอดมินหลักเพิ่มในหน้า "แอดมิน"',
              USE_EMULATOR ? ' (emulator: หรือรัน npm run seed -- <UID>)' : ''),
            h('code', {}, s.user.uid),
            h('button', {
              class: 'btn secondary small',
              onclick: () => navigator.clipboard.writeText(s.user.uid)
                .then(() => toast('คัดลอกรหัสบัญชีแล้ว'), () => toast('คัดลอกไม่สำเร็จ', 'error')),
            }, 'คัดลอกรหัสบัญชี'),
          )
        : null,
      s?.error ? h('p', { class: 'error' }, String(s.error.message || s.error)) : null),
    );
  }

  const stopState = subscribe((s) => {
    appState = s;
    // เริ่มฟัง members เมื่อมี user แล้ว (rules ต้อง signedIn)
    if (s.user && !stopMembers) {
      stopMembers = onSnapshot(
        collection(db, 'members'),
        (snap) => { members = snap.docs.map((d) => ({ id: d.id, ...d.data() })); membersError = null; draw(); },
        (err) => { membersError = errorText(err); draw(); },
      );
    }
    draw();
  });

  return () => { stopState(); stopMembers?.(); };
}
