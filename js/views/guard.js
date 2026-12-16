// ครอบ view ให้เปิดได้เฉพาะ admin (UI เท่านั้น — สิทธิ์จริงอยู่ที่ firestore.rules)
import { subscribe, setCurrentGroup } from '../state.js';
import { canAdminGroup } from '../groups.js';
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
            h('h1', { class: 'center-title' }, 'หน้านี้สำหรับแอดมินเท่านั้น'),
            s.user?.isAnonymous
              ? h('button', { class: 'btn', onclick: () => attempt(signInAdmin) }, 'เข้าสู่ระบบด้วย Google')
              : h('p', { class: 'muted' }, 'บัญชีนี้ยังไม่เป็นแอดมิน — ส่งรหัสบัญชีให้แอดมินหลักเพิ่มให้ ',
                  h('a', { href: '#/status' }, 'ดูรหัสบัญชี')),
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

/**
 * ครอบ view ของหน้า #/admin/g/:gid/… — รอรายชื่อก๊วน, เช็คว่าเป็น admin ของก๊วนนี้, ตั้งเป็นก๊วนปัจจุบัน
 * แล้วค่อยเปิด view (ครั้งเดียว) — ใช้ภายใน adminOnly อีกชั้น
 */
export function groupAdminOnly(view) {
  return (outlet, params) => {
    let inner = null;
    const stop = subscribe((s) => {
      if (!s.groups) return render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
      const group = s.groups.find((g) => g.id === params.gid);
      if (!group || !canAdminGroup(s, params.gid)) {
        try { inner?.(); } catch (err) { console.error(err); }
        inner = null;
        return render(outlet, h('div', { class: 'card center stack' },
          h('h1', { class: 'center-title' }, group ? 'คุณไม่ได้เป็นแอดมินก๊วนนี้' : 'ไม่พบก๊วนนี้'),
          h('a', { href: '#/admin', class: 'btn secondary' }, 'กลับหน้าจัดการ')));
      }
      setCurrentGroup(params.gid);
      if (!inner) {
        const box = h('div');
        render(outlet, box);
        inner = view(box, params) || (() => {});
      }
    });
    return () => { stop(); inner?.(); };
  };
}
