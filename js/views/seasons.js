// แถวพับ "ซีซัน" ในหน้าจัดการก๊วน — เริ่มซีซันใหม่ = สถิติเริ่มนับใหม่ (ไม่ลบเกม/รอบ)
import { setDoc } from '../firebase.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { askConfirm, askText } from '../dialogs.js';
import { thaiDateYear } from '../line-text.js';
import {
  seasonsOf, currentSeason, nextSeasonName, validateSeason, validateSeasonName,
  addSeason, renameSeason, removeSeason, seasonFields, periodText, SEASON_NAME_MAX,
} from '../seasons.js';
import { foldRow } from './page.js';

const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

/**
 * @param {() => object} ref คืน doc ref ของค่าตั้งก๊วน
 * @returns li ที่มี .sync(group) — เรียกเมื่อค่าตั้งก๊วนเปลี่ยน
 */
export function seasonsRow(ref) {
  let seasons = [];
  let busy = false;
  let suggested = '';   // ชื่อที่เติมให้ — ยังไม่ถูกแก้ = เปลี่ยนตามจำนวนซีซันได้
  const name = h('input', { type: 'text', maxlength: SEASON_NAME_MAX, required: true });
  const date = h('input', { type: 'date', required: true, value: todayBangkok() });
  const startBtn = h('button', { class: 'btn', type: 'submit' }, 'เริ่มซีซันใหม่');
  const listEl = h('div');

  async function save(change, okMsg) {
    if (busy || needNet()) return false;
    busy = true; draw();
    const ok = await attempt(() => setDoc(ref(), seasonFields(change(seasons), todayBangkok()), { merge: true }), okMsg);
    busy = false; draw();
    return ok;
  }

  async function start(e) {
    e.preventDefault();
    const [n, from] = [name.value, date.value];
    const error = validateSeason(seasons, n, from);
    if (error) return toast(error, 'error');
    if (needNet()) return;
    const yes = await askConfirm({
      title: `เริ่ม "${n.trim()}" วันที่ ${thaiDateYear(from)}?`,
      body: 'สถิติเริ่มนับใหม่ทั้งก๊วน รวมรอบของวันนั้น · ซีซันเก่ายังเปิดดูได้', ok: 'เริ่มซีซัน',
    });
    if (yes && await save((list) => addSeason(removeSeason(list, from), n, from), 'ตั้งซีซันแล้ว')) name.value = suggested;
  }

  async function rename(s) {
    const n = await askText({ title: 'แก้ชื่อซีซัน', label: 'ชื่อซีซัน', value: s.name, maxLength: SEASON_NAME_MAX });
    if (n == null || n.trim() === s.name) return;
    const error = validateSeasonName(n);
    if (error) return toast(error, 'error');
    save((list) => renameSeason(list, s.from, n), 'แก้ชื่อซีซันแล้ว');
  }

  async function remove(s) {
    const i = seasons.findIndex((x) => x.from === s.from);
    const into = i > 0 ? `รวมกับ "${seasons[i - 1].name}"` : 'กลับไปอยู่ก่อนเริ่มซีซัน';
    const yes = await askConfirm({ title: `ลบ "${s.name}"?`, body: `เกมไม่หาย ช่วงนี้จะ${into}`, ok: 'ลบซีซัน', danger: true });
    if (yes) save((list) => removeSeason(list, s.from), 'ลบซีซันแล้ว');
  }

  const row = foldRow('refresh', 'ซีซัน', 'เริ่มนับสถิติใหม่', h('div', { class: 'stack' },
    listEl,
    h('form', { class: 'stack', onsubmit: start },
      h('label', { class: 'field' }, h('span', {}, 'ชื่อซีซันใหม่'), name),
      h('label', { class: 'field' }, h('span', {}, 'เริ่มวันที่ (รวมรอบของวันนั้น)'), date),
      h('p', { class: 'muted small', style: 'margin:0' }, 'สถิติเริ่มนับใหม่ ไม่ลบเกมเก่า · ไม่กระทบคิว ยอดเงิน และสรุปประจำเดือน'),
      startBtn)));

  function draw() {
    const today = todayBangkok();
    const now = currentSeason(seasons, today);
    row.setText('ซีซัน', now ? `ตอนนี้: ${now.name}` : 'เริ่มนับสถิติใหม่');
    startBtn.disabled = busy;
    const next = nextSeasonName(seasons);
    if (name.value === suggested) name.value = next;
    suggested = next;
    render(listEl, seasons.length ? h('ul', { class: 'list' }, seasons.map((s, i) => {
      const state = s.from > today ? 'ยังไม่เริ่ม' : s === now ? 'ตอนนี้' : null;
      return h('li', { class: 'season-row' },
        h('div', { class: 'grow' },
          h('strong', {}, s.name), state ? h('span', { class: 'pill small info', style: 'margin-left:6px' }, state) : null,
          h('span', { class: 'muted small pair-sub' }, periodText({ from: s.from, to: seasons[i + 1]?.from ?? null }))),
        h('button', { class: 'btn small secondary', type: 'button', disabled: busy, 'aria-label': `แก้ชื่อ ${s.name}`, onclick: () => rename(s) }, 'แก้ชื่อ'),
        h('button', { class: 'btn small danger', type: 'button', disabled: busy, 'aria-label': `ลบ ${s.name}`, onclick: () => remove(s) }, 'ลบ'));
    }).reverse()) : null);
  }

  row.sync = (group) => { seasons = seasonsOf(group); draw(); };
  return row;
}
