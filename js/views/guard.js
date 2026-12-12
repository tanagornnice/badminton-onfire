// ครอบ view ให้เปิดได้เฉพาะ admin (UI เท่านั้น — สิทธิ์จริงอยู่ที่ firestore.rules)
import { subscribe } from '../state.js';
import { signInAdmin } from '../firebase.js';
import { h, render, attempt } from '../dom.js';

export function adminOnly(view) {
  return (outlet, params) => {
    let shown = null;
    let innerCleanup = null;

    const stop = subscribe((s) => {
      const key = !s.ready ? 'loading' : s.isAdmin ? 'ok' : 'denied';
      if (key === shown) return;
      shown = key;
      try { innerCleanup?.(); } catch (err) { console.error(err); }
      innerCleanup = null;

      if (key === 'loading') {
        render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
      } else if (key === 'denied') {
        render(outlet,
          h('div', { class: 'card center stack' },
            h('p', {}, 'หน้านี้สำหรับ admin เท่านั้น'),
            s.user?.isAnonymous
              ? h('button', { class: 'btn', onclick: () => attempt(signInAdmin) }, 'เข้าสู่ระบบด้วย Google')
              : h('p', { class: 'muted' }, 'บัญชีนี้ยังไม่เป็น admin — ส่ง UID ให้ owner เพิ่มให้ ',
                  h('a', { href: '#/status' }, 'ดู UID')),
            h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก'),
          ),
        );
      } else {
        const box = h('div');
        render(outlet, box);
        innerCleanup = view(box, params) || null;
      }
    });

    return () => { stop(); innerCleanup?.(); };
  };
}
