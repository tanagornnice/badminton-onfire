// ปุ่มและสีทองของเสียงเรียก ใช้ร่วมกันในจอข้างสนามและหน้าจัดคิว (กติกาอยู่ใน js/caller.js)
// หน้าที่ใช้ติดป้ายไว้ให้: data-court = กล่องคอร์ท, data-who = ชื่อคน, data-next = แถบคู่ถัดไป, data-next-label = หัวของแถบ
import { createCaller } from '../caller.js';
import { askConfirm, openDialog } from '../dialogs.js';
import { h } from '../dom.js';
import { canAdminGroup } from '../groups.js';
import { icon } from '../icons.js';
import { getState } from '../state.js';
import { createSpeaker } from '../voice-device.js';
import { createPlayer } from '../voice-player.js';
import { allClips, callPref, voicePref } from '../voice-store.js';

const FACE = {
  off: ['speakerOff', 'เปิดเสียงเรียก', null],
  need: ['speaker', 'แตะจอเพื่อเปิดเสียง', null],
  on: ['speaker', 'เสียงเปิดอยู่', 'เสียงเปิดอยู่ แตะเพื่อปิด'],
};
const NO_VOICE = {
  title: 'เครื่องนี้ยังไม่มีเสียงเรียก',
  body: 'เสียงเก็บแยกแต่ละเครื่อง ถ้าสร้างไว้บน iPad ข้างสนามแล้ว ให้เปิดเสียงที่ iPad เครื่องนั้น',
};

/** @param {{root:Element, gid:()=>string, redraw:()=>void}} page root = กล่องของหน้าที่ redraw วาดใหม่ */
export function createCallUi({ root, gid, redraw }) {
  let gone = false;
  const caller = createCaller({
    player: createPlayer(), speaker: createSpeaker(),
    store: { load: allClips, voice: voicePref.get, on: callPref.get, setOn: callPref.set },
    onState: () => queueMicrotask(() => { if (!gone) redraw(); }),
    onStep: () => paint(),
  });
  const voicePage = () => `#/admin/g/${encodeURIComponent(gid())}/voice`;

  async function toggle() {
    if (await caller.toggle() || gone) return;
    if (canAdminGroup(getState(), gid())) {
      if (await askConfirm({ ...NO_VOICE, ok: 'สร้างเสียงบนเครื่องนี้', cancel: 'ยังก่อน' })) location.hash = voicePage();
      return;
    }
    openDialog((done) => h('div', { class: 'stack' },
      h('h2', { class: 'app-dialog-title' }, NO_VOICE.title), h('p', { class: 'app-dialog-body' }, NO_VOICE.body),
      h('button', { class: 'btn', type: 'button', onclick: () => done() }, 'ตกลง')));
  }

  /** ปุ่มของคอร์ท: ลำโพง = เรียกซ้ำ, สี่เหลี่ยม = หยุดหรือเลิกรอ */
  const bell = (game, label, cls, ...inside) => h('button', {
    class: cls, type: 'button', 'data-call': String(game.court), 'data-name': label, onclick: () => caller.tapCourt(game),
  }, inside, h('span', { class: 'call-ic' }));

  /** ใส่สีทองตามที่กำลังพูด โดยไม่วาดหน้าใหม่ (เปลี่ยนทุกคำ) */
  function paint() {
    const now = caller.now();
    for (const el of root.querySelectorAll('[data-call]')) {
      const state = caller.courtState(Number(el.dataset.call)) ?? 'idle';
      if (el.dataset.state === state) continue;
      el.dataset.state = state;
      const pic = icon(state === 'idle' ? 'speaker' : 'stop');
      pic.classList.toggle('solid', state !== 'idle');
      el.querySelector('.call-ic').replaceChildren(pic);
      el.setAttribute('aria-label', { idle: `เรียก${el.dataset.name}อีกครั้ง`, wait: `${el.dataset.name} รอเรียก แตะเพื่อไม่เรียก`, now: `หยุดเรียก${el.dataset.name}` }[state]);
    }
    for (const el of root.querySelectorAll('[data-court]')) el.classList.toggle('calling', now?.court === Number(el.dataset.court));
    for (const el of root.querySelectorAll('[data-who]')) {
      const here = now?.next ? el.closest('[data-next]') : now && el.closest(`[data-court="${now.court}"]`);
      el.classList.toggle('said', Boolean(here) && el.dataset.who === now.id);
    }
    const label = root.querySelector('[data-next-label]');
    if (label) {
      label.textContent = label.dataset.nextLabel + (now?.next ? ' เตรียมตัว' : '');
      label.classList.toggle('said', Boolean(now?.next));
    }
  }

  return {
    look: caller.look,
    paint,
    /** @param {string} quietCls สีของปุ่มตอนปิดเสียง */
    button(quietCls = 'secondary') {
      const state = caller.state();
      const [pic, text, label] = FACE[state];
      return h('button', { class: `btn small ${{ off: quietCls, need: 'call-need', on: 'secondary' }[state]}`, type: 'button', 'aria-label': label, onclick: toggle }, icon(pic), text);
    },
    /** จอข้างสนาม: ชื่อคอร์ททั้งก้อนเป็นปุ่ม (ปิดเสียงอยู่ = ข้อความเฉย ๆ) */
    courtName: (game, label) => (caller.state() === 'off' ? label : bell(game, label, 'bcall', label)),
    /** หน้าจัดคิว: ปุ่มกลมข้างชื่อคอร์ท */
    courtBell: (game, label) => (caller.state() === 'off' ? null : bell(game, label, 'call-btn')),
    /** หน้าจัดคิว: ใครยังไม่มีเสียง */
    note() {
      const text = caller.note();
      return text && h('p', { class: 'muted small call-miss' }, text, ' ', h('a', { href: voicePage() }, 'สร้างหรืออัดเสียง ›'));
    },
    close() { gone = true; caller.close(); },
  };
}
