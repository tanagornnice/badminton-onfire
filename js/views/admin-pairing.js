// หน้าจัดคิว: กล่อง "จัดคู่คืนนี้" — เลือกวิธีจัดคู่ + ล็อก 2 คนให้เป็นคู่กันทั้งคืน (โหมดทีมคงที่ไม่ใช้)
// แตะแล้วบันทึกทันที (เขียนลงเครื่องก่อน ใช้ตอนออฟไลน์ได้); กล่องวาดใหม่ตามข้อมูลล่าสุดของรอบ
import { db, doc, updateDoc } from '../firebase.js';
import { h, render, attempt, toast } from '../dom.js';
import { openDialog } from '../dialogs.js';
import { icon } from '../icons.js';
import { LEVELS } from '../validate.js';
import { STYLES, pairingOf, liveLocks, mateOf } from '../pairing.js';

const ABOUT = {
  even: 'สองฝั่งฝีมือรวมใกล้กัน และเจอคนทั่วก๊วน (แบบเดิม)',
  near: 'ทั้ง 4 คนในคอร์ทระดับใกล้กัน แต่จะเจอคนหน้าเดิมบ่อยขึ้น',
};
const STATE = { arrived: 'รอคิว', resting: 'พักอยู่', left: 'กลับแล้ว', signed: 'ยังไม่มา' };
const stateOf = (p) => (p.busy ? 'กำลังเล่น' : STATE[p.status]);
const byName = (a, b) => a.name.localeCompare(b.name, 'th', { numeric: true });
/** ชื่อไม่ถูกตัดกลางคำตอนขึ้นบรรทัดใหม่ */
const whole = (text) => h('span', { class: 'whole' }, text);
const wholePair = (a, b) => [whole(a), ' ', whole(`+ ${b}`)];

/** เลือก 2 คน → [id, id] หรือ null ถ้ายกเลิก */
async function askPair(people) {
  const picked = new Set();
  const list = h('div', { class: 'pick-list' });
  const ok = h('button', { class: 'btn', type: 'button' }, 'ล็อกคู่นี้');
  function draw() {
    ok.disabled = picked.size !== 2;
    render(list, people.map((p) => {
      const on = picked.has(p.id);
      return h('button', {
        class: 'pick-row', type: 'button', 'aria-pressed': String(on), disabled: !on && picked.size === 2, 'aria-label': `${p.name} ${stateOf(p)}`,
        onclick: () => { if (on) picked.delete(p.id); else picked.add(p.id); draw(); },
      },
        h('span', {}, h('span', { class: 'name' }, p.name), h('span', { class: 'muted small' }, ` · ${LEVELS[p.level] || '-'} · ${stateOf(p)}`)),
        on ? h('span', { class: 'pill small ok' }, 'เลือกแล้ว') : null);
    }));
  }
  draw();
  const result = await openDialog((done, close) => {
    ok.addEventListener('click', () => done([...picked]));
    return h('div', { class: 'stack' },
      h('h2', { class: 'app-dialog-title' }, 'ล็อกใครคู่กับใคร?'),
      h('p', { class: 'app-dialog-body' }, 'แตะ 2 คน จะได้ลงคอร์ทพร้อมกันและอยู่ฝั่งเดียวกัน'),
      list,
      h('div', { class: 'row app-dialog-actions' }, ok,
        h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ยกเลิก')));
  });
  return result ?? null;
}

export function createPairing(sid) {
  let now = { style: 'even', locks: [] };
  let people = new Map();
  const body = h('div', { class: 'stack' });

  const nameOf = (id) => people.get(id)?.name ?? '?';
  const pairName = ({ a, b }) => `${nameOf(a)} + ${nameOf(b)}`;
  const save = (data, message) => attempt(() => updateDoc(doc(db, 'sessions', sid), data), message, { queue: true });

  async function setStyle(pairStyle) {
    // เขียนไม่สำเร็จ → วาดใหม่ให้กลับไปแบบเดิม
    if (!(await save({ pairStyle }, `จัดคู่แบบ${STYLES[pairStyle].name}`))) draw();
  }

  async function addLock() {
    const pair = await askPair([...people.values()].filter((p) => p.status !== 'left' && !mateOf(now.locks, p.id)).sort(byName));
    if (!pair) return;
    const [a, b] = pair;
    // แอดมินอีกคนล็อก หรือคนนั้นยกเลิก ระหว่างเปิดกล่องอยู่
    const taken = pair.find((id) => !people.has(id) || mateOf(now.locks, id));
    if (taken) return toast(`${nameOf(taken)} ล็อกคู่ไม่ได้แล้ว ลองเลือกใหม่`, 'error');
    save({ pairLocks: [...now.locks, { a, b }] }, `ล็อกคู่ ${pairName({ a, b })} แล้ว`);
  }

  const unlock = (lock) => save({ pairLocks: now.locks.filter((l) => l !== lock) }, `ปลดล็อก ${pairName(lock)} แล้ว`);

  const styleRow = (value) => h('label', { class: 'style-opt' },
    h('input', { type: 'radio', name: 'pairStyle', value, checked: value === now.style, onchange: () => setStyle(value) }),
    h('strong', {}, STYLES[value].name),
    h('small', {}, ABOUT[value]));

  const lockRow = (lock) => h('li', { class: 'lock-row' },
    h('span', { class: 'name' }, wholePair(nameOf(lock.a), nameOf(lock.b))),
    h('button', { class: 'btn small secondary', type: 'button', 'aria-label': `ปลดล็อก ${pairName(lock)}`, onclick: () => unlock(lock) }, 'ปลดล็อก'));

  function draw() {
    const free = [...people.values()].filter((p) => p.status !== 'left' && !mateOf(now.locks, p.id)).length;
    render(body,
      h('div', { class: 'stack', role: 'radiogroup', 'aria-label': 'วิธีจัดคู่' }, Object.keys(STYLES).map(styleRow)),
      h('p', { class: 'muted small' }, 'ทั้งสองแบบ คนที่เล่นน้อยและรอนานได้ลงก่อน'),
      h('h3', { class: 'lock-title' }, 'คู่ที่ล็อก'),
      now.locks.length ? h('ul', { class: 'list' }, now.locks.map(lockRow)) : h('p', { class: 'muted small' }, 'ยังไม่ได้ล็อกใคร ทุกคนถูกจัดตามปกติ'),
      free >= 2 ? h('button', { class: 'btn secondary block', type: 'button', onclick: addLock }, [icon('lock'), now.locks.length ? 'ล็อกคู่เพิ่ม' : 'ล็อกคู่']) : null);
  }

  const open = () => { draw(); return openDialog((done, close) => h('div', { class: 'stack' },
    h('h2', { class: 'app-dialog-title' }, 'จัดคู่คืนนี้'),
    body,
    h('button', { class: 'btn block', type: 'button', onclick: close }, 'เสร็จแล้ว'))); };

  return {
    /** ข้อมูลล่าสุดของรอบ → { style, locks } ที่ใช้จัดคู่ (เฉพาะคู่ที่ยังอยู่ในรอบทั้งสองคน) */
    look(session, latest) {
      people = latest;
      const { style, locks } = pairingOf(session);
      now = { style, locks: liveLocks(locks, people) };
      if (body.isConnected) draw();
      return now;
    },
    button: () => h('button', { class: 'btn small secondary wide', type: 'button', onclick: open },
      [icon('swap'), `จัดคู่: ${STYLES[now.style].name}${now.locks.length ? ` · ล็อก ${now.locks.length} คู่` : ''}`]),
    tag: () => h('span', { class: 'lock-tag' }, [icon('lock'), 'ล็อกคู่']),
    /** ต่อท้ายแถวรายชื่อ: คู่กับใคร (คู่ไม่ได้รอคิวอยู่ = บอกว่าอยู่ไหน) */
    mateText(id) {
      const mate = people.get(mateOf(now.locks, id));
      if (!mate) return '';
      return ` · คู่กับ ${mate.name}${stateOf(mate) === STATE.arrived ? '' : ` (${stateOf(mate)})`}`;
    },
    /** เกมที่ไม่ได้ใช้คู่ล็อก: เพราะอะไร */
    releasedLine: ({ a, b, more }) => h('p', { class: 'band-sub' },
      'เกมนี้ยังไม่ใช้คู่ล็อก ', wholePair(nameOf(a), nameOf(b)), ' เพราะ ', more.length > 1 ? 'ทั้งคู่' : [whole(nameOf(more[0])), ' '], 'เล่นไปแล้วมากกว่าคนอื่น'),
  };
}
