// กล่องของหน้า "เสียงเรียก": ยืนยันก่อนส่งชื่อให้ Google และอัดเสียงเอง
import { h, render } from '../dom.js';
import { icon } from '../icons.js';
import { openDialog } from '../dialogs.js';
import { errorText } from '../error-text.js';
import { shareLineButton } from './announce.js';
import { voiceNote } from '../voice.js';
import { tidy } from '../voice-audio.js';
import { startRecording } from '../voice-record.js';

const BARS = 22;

/** ก่อนส่งชื่อครั้งแรก: ต้องติ๊กครบทั้ง 2 ข้อถึงเริ่มได้ → true / false */
export async function askVoiceConsent(names, words) {
  const okBtn = h('button', { class: 'btn', type: 'submit', disabled: true }, 'เริ่มสร้าง');
  const boxes = ['บอกสมาชิกในกลุ่มแล้ว', 'ก๊วนนี้ไม่มีคนอายุต่ำกว่า 18 ปี'].map((text) => {
    const box = h('input', { type: 'checkbox', onchange: () => { okBtn.disabled = !boxes.every((b) => b.box.checked); } });
    return { box, row: h('label', { class: 'vc-check' }, box, h('span', {}, text)) };
  });
  const sent = [`ชื่อเล่น ${names} ชื่อ ทีละชื่อ`, words ? `คำในสนาม ${words} คำ` : null].filter(Boolean).join(' กับ');
  return (await openDialog((done, close) => h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); if (!okBtn.disabled) done(true); } },
    h('h2', { class: 'app-dialog-title' }, 'ส่งชื่อเล่นให้ Google สร้างเสียง?'),
    h('p', { class: 'app-dialog-body' }, `ส่ง: ${sent}\nไม่ส่ง: ชื่อก๊วน วันเวลา ชื่อแขก\nทีมงาน Google อาจอ่านชื่อที่ส่งได้`),
    h('div', {}, shareLineButton(() => voiceNote, { class: 'btn small secondary' }, 'ส่งข้อความบอกกลุ่ม')),
    h('div', {}, boxes.map((b) => b.row)),
    h('div', { class: 'row app-dialog-actions' }, okBtn, h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ยังก่อน'))))) === true;
}

/** อัดเสียงชื่อเดียว → { rate, pcm } หรือ null ถ้ายกเลิก */
export async function recordVoice(name) {
  let rec = null;
  let closed = false;
  let finish = () => {};
  const bars = Array.from({ length: BARS }, () => h('i', { style: 'height:6%' }));
  const levels = Array(BARS).fill(0);
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const main = h('button', { class: 'btn', type: 'button', autofocus: true, onclick: () => (rec ? finish() : begin()) });
  const label = (disabled, ...text) => { main.disabled = disabled; render(main, text); };
  const fail = (err) => { console.error(err); error.textContent = errorText(err); error.hidden = false; label(false, icon('mic'), 'อัดใหม่'); };

  function level(v) {
    levels.shift();
    levels.push(v);
    bars.forEach((b, i) => { b.style.height = `${Math.max(6, Math.round(levels[i] * 100))}%`; });
  }
  async function begin() {
    error.hidden = true;
    label(true, 'กำลังเปิดไมค์…');
    try {
      const started = await startRecording({ onLevel: level, onLimit: () => finish() });
      if (closed) return started.cancel();   // ปิดกล่องไปแล้วระหว่างรออนุญาต
      rec = started;
      const dot = icon('stop');
      dot.classList.add('solid');
      label(false, dot, 'หยุดอัด');
    } catch (err) { if (!closed) fail(err); }
  }

  const sound = await openDialog((done, close) => {
    finish = async () => {
      if (!rec) return;
      const mine = rec;
      rec = null;
      label(true, 'กำลังเก็บเสียง…');
      try { done(tidy(await mine.stop())); } catch (err) { fail(err); }
    };
    begin();
    return h('div', { class: 'stack' },
      h('h2', { class: 'app-dialog-title' }, `อัดเสียง "${name}"`),
      h('p', { class: 'app-dialog-body' }, 'พูดชื่อครั้งเดียว ชัด ๆ ใกล้เครื่อง\nเสียงเก็บในเครื่องนี้ ไม่ส่งออกไปไหน'),
      h('div', { class: 'vc-level', 'aria-hidden': 'true' }, bars),
      error,
      h('div', { class: 'row app-dialog-actions' }, main, h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ยกเลิก')));
  });
  closed = true;
  rec?.cancel();
  return sound ?? null;
}
