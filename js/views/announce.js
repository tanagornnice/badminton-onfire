// ปุ่ม "คัดลอกประกาศ" + "ส่งเข้า LINE" (ใช้ทั้งหน้า admin และหน้ารอบ — ใครก็กดได้)
import { h, toast, copyText } from '../dom.js';
import { shareToLine } from '../line-share.js';
import { formatAnnouncement } from '../line-text.js';
import { icon } from '../icons.js';
import { openModal, closeModal } from '../motion.js';
import { appLink } from '../invite-data.js';
import { groupIdOf } from '../groups.js';

/** คัดลอกอัตโนมัติไม่ได้ → แสดงข้อความในกล่องให้กดค้างคัดลอกเอง (ขึ้นบรรทัดใหม่ครบ) */
export function showTextDialog(text) {
  const ta = h('textarea', { readonly: true, rows: 14 });
  ta.value = text;
  const dialog = h('dialog', { class: 'text-dialog', 'aria-label': 'คัดลอกข้อความ' },
    h('p', { style: 'margin-top:0' }, 'คัดลอกอัตโนมัติไม่ได้ — กดค้างที่ข้อความแล้วเลือก "คัดลอก"'),
    ta,
    h('button', { class: 'btn', type: 'button', onclick: () => closeModal(dialog) }, 'ปิด'),
  );
  openModal(dialog);
  ta.select();
}

/** ข้อความประกาศของรอบ (ใช้ร่วมกันระหว่างคัดลอก / ส่งเข้า LINE) */
export function announcementText(session, entries) {
  return formatAnnouncement(session, entries, appLink(`/s/${session.id}`, groupIdOf(session)));
}

/**
 * ปุ่ม "ส่งเข้า LINE" — ในแอป LINE เลือกแชทส่งได้เลย, นอกนั้นเปิดหน้าแชร์ของ LINE
 * @param {() => string|null} getText ข้อความล่าสุดตอนกด (null = ไม่ทำอะไร)
 * @param {string} label ข้อความบนปุ่ม
 * @param {() => void} [onSent] หลังส่งหรือเปิดหน้าแชร์แล้ว (กดยกเลิกตอนเลือกแชท = ไม่เรียก)
 */
// กำลังส่งอยู่ (ระดับโมดูล) — หน้าวาดปุ่มใหม่ทุก snapshot ถ้าเก็บไว้ที่ปุ่ม การกันกดซ้ำจะหายไป
let sharing = false;
const shareButtons = new Set();
function setSharing(v) {
  sharing = v;
  for (const b of shareButtons) {
    if (b.isConnected) b.disabled = v;
    else shareButtons.delete(b);
  }
}

export function shareLineButton(getText, props = {}, label = 'ส่งเข้า LINE', onSent = null) {
  const btn = h('button', {
    class: 'btn small secondary',
    type: 'button',
    ...props,
    disabled: sharing || !!props.disabled,
    onclick: async () => {
      const text = getText();
      if (!text || sharing) return;
      setSharing(true);
      try {
        const r = await shareToLine(text);
        if (r === 'sent') toast('ส่งเข้า LINE แล้ว');
        else if (r === 'fallback') toast('เปิดหน้าเลือกแชทไม่ได้ — ใช้หน้าแชร์ของ LINE แทน', 'error');
        if (r !== 'cancelled') onSent?.();
      } finally {
        setSharing(false);
      }
    },
  }, [icon('send'), label]);
  shareButtons.add(btn);
  return btn;
}

/** ปุ่ม "ส่งเข้า LINE" สำหรับประกาศรอบ */
export function shareAnnouncementButton(getData, props = {}) {
  return shareLineButton(() => {
    const { session, entries } = getData();
    return session ? announcementText(session, entries) : null;
  }, props);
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
      const text = announcementText(session, entries);
      if (await copyText(text)) {
        toast('คัดลอกประกาศแล้ว — วางในกลุ่ม LINE ได้เลย');
      } else {
        showTextDialog(text);
      }
    },
  }, [icon('copy'), 'คัดลอกประกาศ']);
}
