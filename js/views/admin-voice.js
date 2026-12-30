// admin: เสียงเรียกลงคอร์ท (#/admin/g/:gid/voice) — สร้าง อัด และลองฟังเสียงที่เก็บในเครื่องนี้
// กติกาว่าต้องมีเสียงอะไรและพูดอย่างไรอยู่ที่ js/voice.js
import { db, doc, updateDoc, deleteField } from '../firebase.js';
import { watchEntries, watchMembers, watchOpenSessions } from '../data.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { askConfirm } from '../dialogs.js';
import { errorText } from '../error-text.js';
import { icon } from '../icons.js';
import { formatThaiDate } from '../line-text.js';
import { isRemoved } from '../member-remove.js';
import { byThaiName } from '../names.js';
import { pickLive } from '../rounds.js';
import { courtLabel } from '../courts.js';
import { createWake } from '../wake.js';
import {
  VOICES, SAY_MAX, PER_MINUTE, callSteps, clipFor, clipKey, maySend, minutesFor, personOf, progressOf, recKey, roundPeople, sampleCall, sayError, staleKeys, stopNote,
  trialWord, voiceLabel, wordsOf,
} from '../voice.js';
import { makeVoice } from '../voice-ai.js';
import { createMaker } from '../voice-maker.js';
import { createPlayer } from '../voice-player.js';
import { allClips, clearClips, deleteClips, putClip, voiceAgreed, voicePref } from '../voice-store.js';
import { askVoiceConsent, recordVoice } from './voice-dialogs.js';
import { actionRow, foldRow, pageBand } from './page.js';

const solid = (ic) => { ic.classList.add('solid'); return ic; };
const button = (cls, onclick, ...label) => h('button', { class: `btn ${cls}`.trim(), type: 'button', onclick }, label);

/** เรียงแถวให้ตรงลำดับโดยขยับเท่าที่จำเป็น (แถวที่กำลังพิมพ์อยู่ไม่หลุดโฟกัส) */
function place(ul, items) {
  items.forEach((li, i) => { if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] ?? null); });
  while (ul.children.length > items.length) ul.lastChild.remove();
}

export function adminVoiceView(outlet, { gid }) {
  let members = null;
  let session = null;       // รอบปัจจุบัน (null = ไม่มีรอบเปิดอยู่)
  let entries = null;
  let roundsReady = false;
  let clips = null;
  let voice = voicePref.get();
  let job = null;           // กำลังสร้าง: { one: id ของชิ้นเดียว | null, step, stopping }
  let note = null;          // เหตุที่หยุดครั้งล่าสุด
  let playing = null;       // { key, steps, step }
  let gone = false;
  let stopEntries = () => {};
  const rows = new Map();   // id → แถว (สร้างครั้งเดียว ข้อความที่พิมพ์ค้างไว้ไม่หาย)
  const player = createPlayer();
  const wake = createWake();
  const maker = createMaker({
    make: makeVoice,
    save: (item, by, sound) => keep({ key: clipKey(by, item.id), id: item.id, name: item.name, text: item.say, ...sound }),
    want: (item) => maySend(item, members),
    onStep: (step) => { job.step = step; draw(); },
  });

  async function keep(clip) {
    const full = { ...clip, at: Date.now() };
    await putClip(full);
    clips.set(full.key, full);
  }
  async function drop(keys) {
    if (!keys.length) return;
    await deleteClips(keys);
    for (const k of keys) clips.delete(k);
  }

  // ---------- ของที่ต้องมีเสียง ----------
  const words = () => wordsOf(session);
  const people = () => (session && entries ? roundPeople(session, entries, members) : []);
  const others = (here) => {
    const inRound = new Set(here.map((p) => p.id));
    return members.filter((m) => m.active && !isRemoved(m) && !inRound.has(m.id)).sort(byThaiName).map(personOf);
  };
  const find = (item) => clipFor(item, clips, voice);

  // ---------- เล่น ----------
  async function play(key, steps) {
    if (playing?.key === key) return player.stop();
    try {
      await player.play(steps, (step) => {
        playing = step && { key, steps, step };
        if (!gone) draw();
      });
    } catch (err) {
      toast(errorText(err), 'error');
    }
  }
  const playOne = (item) => { const clip = find(item); return clip && play(item.id, [{ id: item.id, clip, gap: 0 }]); };

  // ---------- สร้าง ----------
  /** @returns {Promise<boolean>} สร้างครบไหม */
  async function make(items, one = null) {
    if (job || needNet()) return false;
    player.wake();
    note = null;
    job = { one, step: null, stopping: false };
    wake.want(true);
    navigator.storage?.persist?.().catch(() => {});   // ขอไม่ให้เบราว์เซอร์ล้างเสียงเองเมื่อที่เก็บใกล้เต็ม
    draw();
    const out = await maker.run(items, voice);
    job = null;
    wake.want(false);
    if (gone) return false;
    note = stopNote(out, Date.now());
    if (note && one) toast(note, 'error');
    draw();
    return out.made === items.length;
  }
  async function agreed(items) {
    const names = items.filter((i) => !i.id.startsWith('w:')).length;
    if (!names || voiceAgreed.get(gid)) return true;
    if (!(await askVoiceConsent(names, items.length - names))) return false;
    voiceAgreed.set(gid);
    return true;
  }
  async function makeAll() {
    const { todo } = progressOf([...words(), ...people()], clips, voice);
    if (needNet() || !(await agreed(todo))) return;
    if (await make(todo)) toast('สร้างเสียงเสร็จแล้ว');
  }
  async function makeWord(item) { if (await make([item], item.id)) playOne(item); }

  /** สร้างเสียงของชื่อเดียว ตามคำอ่านที่พิมพ์ไว้ */
  async function makeName(item, say) {
    const wrong = sayError(say);
    if (wrong) return toast(wrong, 'error');
    if (job || needNet()) return;
    const next = { ...item, say: say.trim() };
    const recorded = clips.get(recKey(item.id));
    if (recorded && !(await askConfirm({ title: `แทนเสียงที่อัดไว้ของ "${item.name}"?`, body: 'เสียงที่อัดไว้จะถูกลบ กู้คืนไม่ได้', ok: 'แทนด้วยเสียง AI', danger: true }))) return;
    if (item.guest) {
      if (!(await askConfirm({
        title: `ส่งชื่อ "${next.say}" ให้ Google?`,
        body: 'แขกไม่ได้เห็นข้อความที่บอกในกลุ่ม ถามเจ้าตัวก่อน และต้องอายุ 18 ปีขึ้นไป หรืออัดเสียงเองแทนก็ได้', ok: 'ส่งและสร้างเสียง',
      }))) return;
    } else {
      if (!(await agreed([next]))) return;
      if (next.say !== item.say
        && !(await attempt(() => updateDoc(doc(db, 'members', item.id), { voiceSay: next.say === item.name ? deleteField() : next.say })))) return;
    }
    if (!(await make([next], item.id))) return;
    if (recorded) await drop([recorded.key]);
    draw();
    playOne(next);
  }

  async function record(item) {
    player.stop();
    const sound = await recordVoice(item.name);
    if (!sound) return;
    try { await keep({ key: recKey(item.id), id: item.id, name: item.name, rec: true, ...sound }); } catch (err) {
      console.error(err);
      return toast(stopNote({ stop: 'store', failed: [] }), 'error');
    }
    draw();
    playOne(item);
  }

  async function remove(item) {
    const clip = find(item);
    if (!clip) return;
    if (clip.rec && !(await askConfirm({ title: `ลบเสียงที่อัดไว้ของ "${item.name}"?`, body: 'กู้คืนไม่ได้ ต้องอัดใหม่', ok: 'ลบเสียง', danger: true }))) return;
    player.stop();
    if (await attempt(() => drop([clip.key]), 'ลบเสียงแล้ว', { queue: true })) draw();
  }

  /** ปิด = เลิกส่ง และลบเสียง AI ของชื่อนี้ในเครื่องนี้ (เครื่องอื่นลบเองเมื่อเปิดหน้านี้) */
  async function setSkip(item, on, box) {
    const ok = await attempt(() => updateDoc(doc(db, 'members', item.id), { voiceSkip: on ? true : deleteField() }),
      on ? `จะไม่ส่งชื่อ ${item.name} อีก` : `ส่งชื่อ ${item.name} ได้แล้ว`);
    if (!ok) box.checked = !on;
  }

  async function removeAll() {
    const all = [...clips.values()];
    const own = all.filter((c) => c.rec).length;
    if (!all.length) return toast('ยังไม่มีเสียงในเครื่องนี้');
    if (job) return toast('หยุดสร้างก่อน แล้วค่อยลบ', 'error');
    if (!(await askConfirm({
      title: 'ลบเสียงทั้งหมดในเครื่องนี้?',
      body: `${all.length} ชิ้น ทุกก๊วน${own ? ` รวมที่อัดเอง ${own} ชิ้น` : ''}\nกู้คืนไม่ได้ ต้องสร้างหรืออัดใหม่`, ok: 'ลบทั้งหมด', danger: true,
    }))) return;
    player.stop();
    if (await attempt(clearClips, 'ลบเสียงทั้งหมดแล้ว', { queue: true })) { clips.clear(); draw(); }
  }

  // ---------- แถว ----------
  const busyText = () => (job.step?.waiting ? 'รอคิวไม่เกิน 1 นาที…' : 'กำลังสร้าง…');

  function playButton() {
    let item = null;
    const btn = h('button', { class: 'vc-play', type: 'button', onclick: () => playOne(item) });
    btn.sync = (next) => {
      item = next;
      const on = playing?.key === item.id;
      btn.disabled = !find(item);
      btn.setAttribute('aria-label', `${on ? 'หยุด' : 'ฟัง'} ${item.name}`);
      if (btn.dataset.on !== String(on)) { btn.dataset.on = on; render(btn, solid(icon(on ? 'stop' : 'play'))); }
    };
    return btn;
  }

  function wordRow() {
    let item = null;
    const listen = playButton();
    const text = h('span', { class: 'grow' });
    const again = button('small secondary', () => makeWord(item));
    const li = h('li', { class: 'vc-row' }, listen, h('div', { class: 'link-row' }, text, again));
    li.sync = (next) => {
      item = next;
      listen.sync(item);
      text.textContent = item.name;
      again.disabled = Boolean(job);
      again.textContent = job?.one === item.id ? busyText() : find(item) ? 'สร้างใหม่' : 'สร้าง';
      again.setAttribute('aria-label', `${again.textContent} ${item.name}`);
    };
    return li;
  }

  function personRow() {
    let item = null;
    let shown = null;   // คำอ่านที่ใส่ในช่องให้ล่าสุด — พิมพ์ค้างอยู่ไม่ทับ
    const listen = playButton();
    const name = h('span', { class: 'name' });
    const read = h('span', { class: 'muted small' });
    const meta = h('span', { class: 'muted small q-meta' });
    const say = h('input', { type: 'text', maxlength: SAY_MAX, autocomplete: 'off' });
    const again = button('small secondary', () => makeName(item, say.value));
    const own = button('small secondary', () => record(item), icon('mic'), 'อัดเสียงเอง');
    const del = button('small danger', () => remove(item), 'ลบเสียงนี้');
    const skip = h('input', { type: 'checkbox', onchange: () => setSkip(item, skip.checked, skip) });
    const skipRow = h('label', { class: 'vc-check' }, skip, h('span', {}, 'ไม่ส่งชื่อนี้ให้ Google',
      h('span', { class: 'muted small' }, 'ใช้เสียงที่อัดเอง หรือเสียงของเครื่องแทน')));
    const li = h('li', { class: 'vc-row' }, listen, h('details', { class: 'fold-row' },
      h('summary', { class: 'link-row' }, h('span', { class: 'grow' }, name, read), meta, icon('chevron')),
      h('div', { class: 'fold-body stack' },
        h('label', { class: 'field' }, h('span', {}, 'อ่านว่า (พิมพ์ตามเสียงอ่าน ถ้า AI อ่านเพี้ยน)'), say),
        h('div', { class: 'row' }, again, own, del),
        skipRow)));
    li.sync = (next) => {
      item = next;
      const clip = find(item);
      const reading = item.guest ? clip?.text ?? item.say : item.say;
      listen.sync(item);
      name.textContent = item.name;
      read.textContent = reading === item.name ? '' : `อ่านว่า ${reading}`;
      read.hidden = reading === item.name;
      meta.textContent = job?.one === item.id ? busyText() : [
        item.guest ? 'แขก' : null,
        clip?.rec ? 'อัดเอง' : item.skip ? 'ไม่ส่งให้ Google' : clip ? null : item.guest ? 'แตะเพื่อสร้าง' : 'ยังไม่มีเสียง',
      ].filter(Boolean).join(' · ');
      if (shown === null || say.value === shown) say.value = reading;
      shown = reading;
      again.disabled = Boolean(job) || item.skip;
      render(again, icon('refresh'), clip && !clip.rec ? 'สร้างใหม่' : 'สร้างเสียง');
      del.hidden = !clip;
      skipRow.hidden = item.guest;
      skip.checked = item.skip;
    };
    return li;
  }

  function sync(ul, items, build) {
    place(ul, items.map((item) => {
      if (!rows.has(item.id)) rows.set(item.id, build());
      const li = rows.get(item.id);
      li.sync(item);
      return li;
    }));
  }

  // ---------- ส่วนบน ----------
  const courtBox = h('div');
  function drawCourt(here, w) {
    const call = session && sampleCall({ session, words: w, people: here, clips, voice });
    if (!call) return render(courtBox);
    const byId = new Map([...w, ...here].map((i) => [i.id, i]));
    const live = playing?.key === 'call' ? playing : null;
    const tile = (id) => h('div', { class: `court-pick${live?.step.id === id ? ' lit' : ''}` }, h('strong', {}, byId.get(id).name));
    const side = (ids) => h('div', { class: 'half' }, ids.map(tile));
    const line = live
      ? live.steps.filter((s) => s.part === live.step.part).map((s) => [h(s === live.step ? 'b' : 'span', {}, byId.get(s.id).name), ' '])
      : `เรียก 2 ครั้ง${call.next ? ` แล้วเตือน${session.queueMode === 'teams' ? 'ทีม' : 'คู่'}ถัดไป` : ''}`;
    const start = () => play('call', callSteps(call).map((s) => ({ ...s, clip: find(byId.get(s.id)) })));
    render(courtBox,
      h('p', { class: 'vc-court' }, courtLabel(session, call.court)),
      h('div', { class: 'court-wide' }, side(call.teamA), side(call.teamB)),
      h('p', { class: 'vc-words' }, line),
      button('vc-call', live ? () => player.stop() : start, solid(icon(live ? 'stop' : 'play')), live ? 'หยุด' : 'ฟังทั้งชุด'));
  }

  // ---------- เสียงที่ใช้ ----------
  const pick = h('select', { 'aria-label': 'เสียงที่ใช้', onchange: () => { voice = pick.value; voicePref.set(voice); player.stop(); note = null; draw(); } },
    [['ผู้หญิง', VOICES.f], ['ผู้ชาย', VOICES.m]].map(([label, list]) => h('optgroup', { label },
      list.map((v) => h('option', { value: v, selected: v === voice }, voiceLabel(v))))));
  const tryBtn = button('secondary', () => { const w = trialWord(session); return find(w) ? playOne(w) : makeWord(w); });
  const voiceHint = h('p', { class: 'muted small vc-tight' });
  function drawVoice() {
    const w = trialWord(session);
    const on = playing?.key === w.id;
    pick.disabled = Boolean(job);
    tryBtn.disabled = Boolean(job);
    render(tryBtn, job?.one === w.id ? busyText() : [solid(icon(on ? 'stop' : 'play')), on ? 'หยุด' : 'ลองเสียงนี้']);
    voiceHint.textContent = clips.size ? 'เปลี่ยนเสียงแล้วต้องสร้างใหม่ทุกชื่อ เสียงเดิมยังเก็บไว้ในเครื่อง' : 'มีให้เลือก 30 เสียง ลองได้ก่อนสร้างทั้งชุด';
  }

  // ---------- สร้างทั้งชุด ----------
  const createBox = h('div', { class: 'vc-part stack' });
  function drawCreate(here, w) {
    if (!roundsReady || (session && !entries)) return render(createBox, h('p', { class: 'muted' }, 'กำลังโหลดรอบ…'));
    if (!session) {
      return render(createBox, h('h2', {}, 'ยังไม่มีรอบที่เปิดอยู่'),
        h('p', { class: 'muted vc-tight' }, 'เสียงสร้างตามคนที่ลงชื่อ เปิดรอบให้ลงชื่อก่อน แล้วกลับมาหน้านี้'),
        h('div', {}, h('a', { class: 'btn', href: `#/admin/g/${gid}/session/new` }, 'เปิดรอบใหม่')));
    }
    const p = progressOf([...w, ...here], clips, voice);
    const busy = job && !job.one;
    const left = p.todo.length;
    const names = p.total - w.length;
    const guests = here.filter((i) => i.guest && !find(i)).length;
    const say = (text) => h('p', { class: 'muted vc-tight' }, text);
    render(createBox,
      h('h2', { 'aria-live': 'polite' }, busy ? `กำลังสร้าง ${Math.min(p.ready + 1, p.total)} จาก ${p.total}`
        : !p.ready ? (clips.size ? 'ยังไม่ได้สร้างด้วยเสียงนี้' : 'ยังไม่มีเสียงในเครื่องนี้')
          : p.ready === p.total ? `พร้อมใช้ครบ ${p.total} ชิ้น` : `พร้อมใช้ ${p.ready} จาก ${p.total}`),
      busy || (p.ready && left) ? h('div', { class: 'vc-bar', role: 'progressbar', 'aria-valuenow': p.ready, 'aria-valuemin': 0, 'aria-valuemax': p.total, 'aria-label': 'เสียงที่พร้อมใช้' },
        h('i', { style: `width:${(p.ready / p.total) * 100}%` })) : null,
      busy ? say([job.step?.waiting ? `รอคิว Google ให้ฟรีนาทีละ ${PER_MINUTE} ชิ้น` : job.step?.item.name, `อีกราว ${minutesFor(left)} นาที เปิดหน้านี้ค้างไว้`].filter(Boolean).join(' · ')) : null,
      note && !job ? h('p', { class: 'vc-note', role: 'status' }, note) : null,
      left && !busy && !note ? say(`${p.ready ? '' : `รอบนี้มี ${names} ชื่อ กับคำในสนาม ${w.length} คำ `}ใช้เวลาราว ${minutesFor(left)} นาที`) : null,
      p.blocked.length ? say(`${p.blocked.map((i) => i.name).join(', ')} ไม่ส่งให้ Google เกมที่มีชื่อนี้จะใช้เสียงของเครื่องแทน อัดเสียงเองได้ที่ชื่อ`) : null,
      guests ? say(`แขก ${guests} คนไม่ถูกส่งรวม แตะชื่อเพื่อสร้างหรืออัดทีละคน`) : null,
      busy ? h('div', {}, h('button', { class: 'btn secondary', type: 'button', disabled: job.stopping, onclick: () => { job.stopping = true; maker.stop(); draw(); } },
        job.stopping ? 'กำลังหยุด…' : 'หยุดก่อน'))
        : left ? h('div', {}, h('button', { class: 'btn', type: 'button', disabled: Boolean(job), onclick: makeAll }, `สร้าง${p.ready ? 'ที่เหลือ' : 'เสียง'} ${left} ชิ้น`)) : null);
  }

  // ---------- รายชื่อ ----------
  const roundTitle = h('h2');
  const roundHint = h('p', { class: 'muted small vc-tight' });
  const roundList = h('ul', { class: 'list link-list' });
  const otherList = h('ul', { class: 'list' });
  const wordList = h('ul', { class: 'list' });
  const otherFold = foldRow('users', 'สมาชิกคนอื่น', null, otherList);
  const wordFold = foldRow('list', 'คำในสนาม', null, wordList);

  function draw() {
    if (gone || !members || !clips) return;
    const w = words();
    const here = people();
    const rest = others(here);
    drawCourt(here, w);
    drawVoice();
    drawCreate(here, w);
    roundTitle.textContent = session ? `คนในรอบ ${formatThaiDate(session.date)}` : 'รายชื่อ';
    roundHint.textContent = !session || here.length ? 'แตะชื่อเพื่อแก้คำอ่าน อัดเสียงเอง หรือไม่ส่งชื่อนั้น' : entries ? 'ยังไม่มีคนลงชื่อในรอบนี้' : 'กำลังโหลด…';
    sync(roundList, here, personRow);
    otherFold.hidden = !rest.length;
    otherFold.setText(session ? `สมาชิกคนอื่น ${rest.length} คน` : `สมาชิก ${rest.length} คน`, session ? 'ลงชื่อในรอบแล้วจะรวมในปุ่มสร้าง' : null);
    sync(otherList, rest, personRow);
    wordFold.hidden = !w.length;
    wordFold.setText(`คำในสนาม ${w.length} คำ`, 'ชื่อคอร์ท พบ ถัดไป');
    sync(wordList, w, wordRow);
  }

  // ---------- ข้อมูล ----------
  let cleaned = '';
  async function clean() {
    if (!members || !clips) return;
    const keys = staleKeys(clips, members, Date.now());
    if (!keys.length || cleaned === keys.join()) return;
    cleaned = keys.join();
    try { await drop(keys); draw(); } catch (err) { console.error(err); }
  }
  const fail = (err) => { console.error(err); if (!gone) render(outlet, h('p', { class: 'error' }, 'โหลดไม่สำเร็จ: ' + errorText(err))); };
  const stops = [
    watchMembers(gid, (list) => { members = list; clean(); draw(); }, fail),
    watchOpenSessions(gid, (list) => {
      const live = pickLive(list);
      const next = live ? list.find((s) => s.id === live.id) : null;
      if (next?.id !== session?.id) {
        stopEntries();
        stopEntries = () => {};
        entries = null;
        if (next) stopEntries = watchEntries(next.id, (e) => { entries = e; draw(); }, fail);
      }
      session = next;
      roundsReady = true;
      draw();
    }, fail),
  ];
  allClips().then((map) => { clips = map; clean(); draw(); }, (err) => {
    console.error(err);
    if (!gone) render(outlet, h('div', { class: 'card center stack' },
      h('h1', { class: 'center-title' }, 'เครื่องนี้เก็บเสียงไม่ได้'),
      h('p', { class: 'muted' }, 'อาจเปิดแอปในโหมดส่วนตัวอยู่ หรือที่ว่างในเครื่องเต็ม'),
      h('a', { class: 'btn secondary', href: `#/admin/g/${gid}` }, 'กลับหน้าจัดการก๊วน')));
  });

  render(outlet, h('div', { class: 'desk' },
    pageBand([`#/admin/g/${gid}`, 'จัดการก๊วน'], 'เสียงเรียก', 'เสียงเก็บในเครื่องนี้เครื่องเดียว ทำบน iPad ที่วางข้างสนาม', courtBox),
    h('div', { class: 'sheet' },
      h('div', { class: 'desk-courts' },
        h('div', { class: 'vc-part' }, h('h2', {}, 'เสียงที่ใช้'), h('div', { class: 'vc-voice' }, pick, tryBtn), voiceHint),
        createBox),
      h('div', { class: 'desk-people' },
        roundTitle, roundHint, roundList,
        h('ul', { class: 'list link-list' }, otherFold, wordFold, actionRow('trash', 'ลบเสียงทั้งหมดในเครื่องนี้', removeAll))))));

  return () => {
    gone = true;
    maker.stop();
    player.close();
    wake.stop();
    stopEntries();
    stops.forEach((stop) => stop());
  };
}
