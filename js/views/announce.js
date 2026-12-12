// ปุ่ม "คัดลอกประกาศ" (ใช้ทั้งหน้า admin และหน้ารอบ — ใครก็กดได้)
import { h, toast, copyText } from '../dom.js';
import { formatAnnouncement } from '../line-text.js';
import { icon } from '../icons.js';

/** คัดลอกอัตโนมัติไม่ได้ → แสดงข้อความในกล่องให้กดค้างคัดลอกเอง (ขึ้นบรรทัดใหม่ครบ) */
export function showTextDialog(text) {
  const ta = h('textarea', { readonly: true, rows: 14 });
  ta.value = text;
  const dialog = h('dialog', { class: 'text-dialog' },
    h('p', { style: 'margin-top:0' }, 'คัดลอกอัตโนมัติไม่ได้ — กดค้างที่ข้อความแล้วเลือก "คัดลอก"'),
    ta,
    h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'ปิด'),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  ta.select();
}

/** ลิงก์ลงชื่อของรอบ (ตัด query string เช่น ?prod ออก) */
export function sessionUrl(sid) {
  return `${location.origin}${location.pathname}#/s/${sid}`;
}

/**
 * @param {() => {session: object|null|undefined, entries: Array}} getData อ่านข้อมูลล่าสุดตอนกด
 */
export function copyAnnouncementButton(getData, props = {}) {
  return h('button', {
    class: 'btn small secondary',
    type: 'button',
    ...props,
    onclick: async () => {
      const { session, entries } = getData();
      if (!session) return;
      const text = formatAnnouncement(session, entries, sessionUrl(session.id));
      if (await copyText(text)) {
        toast('คัดลอกประกาศแล้ว — วางในกลุ่ม LINE ได้เลย');
      } else {
        showTextDialog(text);
      }
    },
  }, [icon('copy'), 'คัดลอกประกาศ']);
}
