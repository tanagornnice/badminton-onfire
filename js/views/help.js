// หน้าวิธีใช้ (#/help) + แจ้งปัญหา (#/help/report) + ข้อมูลของคุณในแอปนี้ (#/privacy) — เปิดได้โดยไม่ต้องเลือกชื่อ
// ลิงก์เปิดได้สาธารณะ → ห้ามใส่ชื่อ/ช่องทางติดต่อของแอดมิน
import { h, render, toast, copyText } from '../dom.js';
import { icon } from '../icons.js';
import { HELP } from '../help.js';
import { lastPage, removeRequest, reportText } from '../report.js';
import { afterSignIn, getState } from '../state.js';
import { getMyMemberId } from '../me.js';
import { watchMember } from '../profile-data.js';
import { isRemoved } from '../member-remove.js';
import { appVersion } from '../update.js';
import { foldRow, pageBand } from './page.js';
import { shareLineButton, showTextDialog } from './announce.js';

const bullets = (list) => h('ul', { class: 'plain' }, list.map((t) => h('li', {}, t)));

export function helpView(outlet) {
  const rows = HELP.map((t) => foldRow(t.icon, t.title, null, bullets(t.steps)));
  rows[0].details.open = true;
  render(outlet, pageBand(['#/me', 'โปรไฟล์'], 'วิธีใช้'), h('div', { class: 'sheet' },
    h('ul', { class: 'list link-list', style: 'margin-top:0' }, rows),
    h('h2', {}, 'ใช้แล้วติดปัญหา'),
    h('p', {}, 'ส่งข้อมูลที่ช่วยหาสาเหตุให้แอดมินทาง LINE'),
    h('a', { class: 'btn secondary block', href: '#/help/report' }, [icon('send'), 'แจ้งปัญหา'])));
}

export function reportView(outlet) {
  const at = Date.now();
  const what = h('textarea', { rows: 3, maxlength: 300, placeholder: 'เช่น กดจบเกมแล้วคอร์ทไม่ว่าง', oninput: () => draw() });
  const preview = h('p', { class: 'sent-text' });
  const text = (symptom) => reportText({
    what: symptom, page: lastPage(), at,
    app: window.appErrors?.info() ?? `เวอร์ชัน ${appVersion()}`, error: window.appErrors?.list().at(-1),
  });
  const draw = () => { preview.textContent = text(what.value.trim() || '(พิมพ์อาการที่เจอในช่องด้านบน)'); };
  /** ข้อความที่ส่งได้ — ยังไม่พิมพ์อาการ = ยังส่งไม่ได้ */
  const ready = () => {
    if (what.value.trim()) return text(what.value);
    toast('พิมพ์ก่อนว่าเกิดอะไรขึ้น', 'error');
    what.focus();
    return null;
  };
  async function copy() {
    const t = ready();
    if (!t) return;
    if (await copyText(t)) toast('คัดลอกแล้ว วางส่งให้แอดมินได้เลย');
    else showTextDialog(t);
  }
  draw();
  render(outlet, pageBand(['#/help', 'วิธีใช้'], 'แจ้งปัญหา'), h('div', { class: 'sheet stack' },
    h('label', { class: 'field' }, h('span', {}, 'เกิดอะไรขึ้น'), what),
    h('div', {}, h('p', { class: 'sent-title' }, 'ข้อความที่จะส่ง'), preview),
    shareLineButton(ready, { class: 'btn block' }),
    h('button', { class: 'btn secondary block', type: 'button', onclick: copy }, [icon('copy'), 'คัดลอกข้อความ']),
    h('p', { class: 'muted small' }, 'เลือกส่งให้แอดมินหรือกลุ่มก๊วนได้ ในข้อความไม่มีชื่อหรือรหัสของคุณ')));
}

const out = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, label);

export function privacyView(outlet) {
  // ชื่อต้องพร้อมก่อนกด: นอกแอป LINE ต้องเปิดหน้าแชร์ทันทีที่แตะ ไม่งั้นเบราว์เซอร์บล็อก
  let name = null;
  const stop = afterSignIn(() => {
    const mid = getMyMemberId(getState().groupId);
    return mid ? watchMember(mid, (m) => { name = m && !isRemoved(m) ? m.name : null; }, (err) => console.warn('โหลดชื่อไม่สำเร็จ:', err)) : null;
  });
  const request = () => {
    const { groups, groupId } = getState();
    return removeRequest(name, groups?.find((g) => g.id === groupId)?.groupName);
  };
  render(outlet, pageBand(['#/me', 'โปรไฟล์'], 'ข้อมูลของคุณในแอปนี้'), h('div', { class: 'sheet talk' },
    h('h2', {}, 'แอปเก็บอะไร'),
    bullets([
      'ชื่อในก๊วน ระดับมือ และตัวในสนาม',
      'รูปและข้อความแนะนำตัว ถ้าคุณใส่เอง',
      'รอบที่ลงชื่อ หมายเหตุ เวลามาถึง เกม สกอร์ และคำทายผล',
      'ยอดที่ต้องจ่าย และจ่ายแล้วหรือยัง',
      'รหัสที่แปลงจากบัญชี LINE และรหัสเครื่อง ใช้จำว่าเป็นคุณ แอปไม่เก็บชื่อ รูป หรือเพื่อนใน LINE',
    ]),
    h('h2', {}, 'เสียงเรียกลงคอร์ท'),
    h('p', {}, 'ถ้าแอดมินใช้เสียงเรียก แอปจะส่งชื่อเล่นของคุณให้ AI ของ Google สร้างเป็นเสียง ส่งเฉพาะชื่อหรือคำอ่านของชื่อ ทีมงาน Google อาจอ่านเจอได้ เสียงที่ได้เก็บในเครื่องของแอดมิน'),
    h('p', {}, 'ไม่อยากให้ส่ง บอกแอดมินได้ แอดมินจะปิดชื่อคุณแล้วอัดเสียงเองแทน'),
    h('h2', {}, 'ใครเห็น'),
    h('p', {}, 'คนที่มีลิงก์แอปเปิดดูชื่อ รูป สถิติ และสถานะจ่ายเงินได้ จึงไม่ควรใส่เบอร์โทรหรือที่อยู่ในคำแนะนำตัว'),
    h('p', {}, 'อยู่หลายก๊วน รูปและคำแนะนำตัวใช้ร่วมกันทุกก๊วน แอดมินที่ดูแลหลายก๊วนเพิ่มคุณเข้าก๊วนอื่นของเขาได้โดยใช้โปรไฟล์เดิม'),
    h('p', {}, 'คุณเข้าร่วมก๊วนใหม่เองได้ผ่านลิงก์เชิญ คนในก๊วนนั้นจะเห็นชื่อ รูป และคำแนะนำตัวของคุณ'),
    h('h2', {}, 'เก็บที่ไหน นานแค่ไหน'),
    h('p', {}, 'อยู่ในฐานข้อมูล Google Firebase ที่กรุงเทพฯ จนกว่าคุณจะขอลบ แอดมินอาจมีไฟล์สำรองเก็บไว้ในเครื่องด้วย'),
    h('p', {}, 'แอปใช้ reCAPTCHA ของ Google กันโปรแกรมอัตโนมัติ ตาม',
      out('https://policies.google.com/privacy', 'นโยบายความเป็นส่วนตัว'), ' และ', out('https://policies.google.com/terms', 'ข้อกำหนด'), 'ของ Google'),
    h('h2', {}, 'ขอลบข้อมูล'),
    h('p', {}, 'แอดมินจะลบชื่อ รูป และการผูก LINE ให้ ผลเกมเก่ายังอยู่ในชื่อ “อดีตสมาชิก” เพื่อไม่ให้สถิติของเพื่อนเสีย'),
    h('p', {}, 'อยู่หลายก๊วน ขอลบได้ทุกก๊วน แต่ต้องขอทีละก๊วน'),
    h('p', {}, 'หลังลบ แอปเก็บไว้แค่รหัสที่แปลงจากบัญชี LINE คู่กับก๊วนนั้น ไม่มีชื่อหรือรูป ใช้กันไม่ให้เข้าร่วมเองซ้ำ อยากกลับมาให้แอดมินเพิ่มให้'),
    shareLineButton(request, { class: 'btn secondary block' }, 'ขอลบข้อมูลของฉัน'),
    h('p', { class: 'muted small' }, 'เปิด LINE ให้ส่งข้อความถึงแอดมิน')));
  return stop;
}
