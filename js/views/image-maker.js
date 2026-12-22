// ปุ่มทำรูป + ที่แสดงรูปพร้อมแชร์/บันทึก (สรุปประจำเดือน, ไฮไลต์ของคืน)
import { errorText } from '../error-text.js';
import { h, render, toast } from '../dom.js';
import { icon } from '../icons.js';
import { calm } from '../motion.js';
import { canShareImage, shareImage, saveImage } from '../save-image.js';

/**
 * @param {{label:string, btnClass?:string, make:() => Promise<{img, alt:string}>}} opts
 * @returns {{btn:HTMLElement, out:HTMLElement, reset:()=>void}} reset = ข้อมูลเปลี่ยน รูปเดิมใช้ไม่ได้แล้ว
 */
export function imageMaker({ label, btnClass = 'btn small secondary', make }) {
  const out = h('div', { class: 'stack made-image', tabindex: '-1', role: 'group', 'aria-label': 'รูปพร้อมแล้ว' });
  const btn = h('button', { class: btnClass, type: 'button', onclick: start }, [icon('image'), label]);
  let turn = 0;
  async function start() {
    const mine = ++turn;
    btn.disabled = true;
    try {
      const { img, alt } = await make();
      if (mine !== turn) return;
      const save = () => saveImage(img, { alt, savedMsg: 'บันทึกรูปแล้ว' });
      const share = async () => { if (!await shareImage(img)) save(); };
      render(out,
        h('img', { class: 'month-img', src: img.url, alt, width: 1080, height: 1350 }),
        h('div', { class: 'row' },
          canShareImage(img) ? h('button', { class: 'btn small', type: 'button', onclick: share }, [icon('send'), 'แชร์รูป']) : null,
          h('button', { class: 'btn small secondary', type: 'button', onclick: save }, 'บันทึกรูป')),
        h('p', { class: 'muted small', style: 'margin:0' }, 'กดแชร์แล้วเลือก LINE หรือบันทึกรูปไปส่งในกลุ่ม · ในรูปไม่มีค่าใช้จ่าย'));
      btn.hidden = true;
      // รูปขึ้นใต้ปุ่มซึ่งมักอยู่ขอบจอล่าง → พาไปดู
      out.focus({ preventScroll: true });
      out.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    } catch (err) {
      console.error(err);
      if (mine === turn) toast('ทำรูปไม่สำเร็จ: ' + errorText(err), 'error');
    }
    if (mine === turn) btn.disabled = false;
  }
  return { btn, out, reset() { turn += 1; btn.disabled = false; btn.hidden = false; render(out); } };
}
