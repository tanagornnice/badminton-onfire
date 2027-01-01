// หน้าโปรไฟล์สมาชิก (#/p/:mid) — ทุกคนดูได้, แก้ได้เฉพาะเจ้าของชื่อที่ผูก LINE แล้ว
// #/me = โปรไฟล์ของฉัน (แท็บ "โปรไฟล์" ในเมนูล่าง) — หน้าเดียวกันไม่ว่าเปิดจากก๊วนไหน สลับดูผลงานทีละก๊วนได้
// path ไม่มีรหัสรอบ/ก๊วน → แถบเมนูล่างยังชี้รอบล่าสุดที่เปิดดู
import { errorText } from '../error-text.js';
import { afterSignIn, getState, subscribe, setCurrentGroup } from '../state.js';
import { groupIdOf, groupTitle } from '../groups.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { outbox } from '../outbox.js';
import { signInAdmin, signOutAdmin } from '../firebase.js';
import { LEVELS, LEVEL_NAMES } from '../validate.js';
import { getMyMemberId } from '../me.js';
import { liffEnabled, initLiff } from '../liff.js';
import { BIO_MAX, HANDS, SPOTS, profileLine, validateProfile, canEditProfile } from '../profile.js';
import { watchMember, watchLine, loadLargePhoto, saveProfile, saveFigure } from '../profile-data.js';
import { groupsOfPerson, savePlan, savedText, mismatch, isBlankProfile, sameProfile, shortList } from '../person.js';
import { askConfirm } from '../dialogs.js';
import { deviceStep } from '../device.js';
import { claimDevice } from '../device-data.js';
import { readPhoto } from '../photo.js';
import { monthStatsOf, badgesOf } from '../my-stats.js';
import { fmtDiff, recordText } from '../stats.js';
import { seasonsOf, currentSeason } from '../seasons.js';
import { avatar } from './avatar.js';
import { partnerLines } from './stats.js';
import { badgesView } from './badges.js';
import { linkRow } from './page.js';
import { hero } from './hero.js';
import { appVersion } from '../update.js';
import { FIGURES, figureOf, hasFigure, meArt } from '../figure.js';
import { isRemoved } from '../member-remove.js';
import { icon } from '../icons.js';

const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

/** ผลงานเดือนนี้: แต้ม / อันดับ / ผลต่างสกอร์ + คู่หู */
function myStatsView({ row, rank, total, partners }) {
  const num = (label, value, unit = null) => h('div', {}, h('dt', {}, label), h('dd', {}, String(value), unit ? h('small', {}, ` ${unit}`) : null));
  return [h('h2', {}, 'ผลงานเดือนนี้'),
    !row ? h('p', { class: 'muted' }, 'เดือนนี้ยังไม่มีเกมที่จบ')
      : row.points == null ? h('p', { class: 'muted' }, `เล่นแล้ว ${row.games} เกม ยังไม่มีเกมที่บันทึกผลแพ้ชนะ`)
      : [h('dl', { class: 'my-nums' }, num('แต้ม', row.points), num('อันดับ', rank, `จาก ${total}`), num('ผลต่างสกอร์', fmtDiff(row.diff))),
        h('p', { class: 'muted' }, `${recordText(row)} · เล่น ${row.games} เกม`),
        partnerLines(partners)]];
}

const SAVE_WAIT_MS = 8000;   // เน็ตหลุด: Firestore รอจนกว่าจะส่งได้ — ไม่ให้ฟอร์มค้างตาม

const changeGroup = () => ((getState().groups?.length ?? 0) > 1 ? linkRow('users', 'เปลี่ยนก๊วน', '#/groups') : null);

const aboutRows = () => [
  linkRow('list', 'วิธีใช้และแจ้งปัญหา', '#/help'),
  linkRow('lock', 'ข้อมูลของคุณในแอปนี้', '#/privacy', 'แอปเก็บอะไร และขอลบได้อย่างไร')];

/** ยังไม่รู้ว่าฉันคือใครในก๊วนนี้ → พาไปเลือกชื่อ */
const unknownMe = (account) => [
  h('div', { class: 'band' },
    h('h1', { class: 'band-mid' }, 'โปรไฟล์'),
    h('p', {}, 'ยังไม่รู้ว่าคุณคือใครในก๊วนนี้')),
  h('div', { class: 'sheet' },
    h('p', { style: 'margin-top:0' }, 'เปิดรอบแล้วเลือกชื่อที่หน้าลงชื่อก่อน'),
    h('a', { class: 'btn block', href: '#/' }, 'ไปหน้าลงชื่อ'),
    h('ul', { class: 'list link-list' }, changeGroup(), aboutRows()),
    account)];

/** เข้า/ออกระบบแอดมิน (Google) — ปิดหน้าต่าง Google เอง ไม่ต้องแจ้ง */
async function adminAuth(action) {
  // ออกจากระบบทั้งที่มีรายการค้าง = รายการนั้นไม่ถูกส่งจนกว่าจะเข้าบัญชีเดิม
  if (needNet()) return;
  if (outbox.count()) return toast('รอส่งรายการที่ค้างให้ครบก่อน', 'error');
  try { await action(); } catch (err) {
    if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
      toast('ทำรายการไม่สำเร็จ: ' + errorText(err), 'error');
    }
  }
}
const adminAccount = (s) => (!s.user ? null : h('p', { class: 'center admin-account' },
  s.user.isAnonymous
    ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => adminAuth(signInAdmin) }, 'เข้าสู่ระบบสำหรับแอดมิน')
    : h('button', { class: 'btn small secondary', type: 'button', onclick: () => adminAuth(signOutAdmin) }, 'ออกจากระบบแอดมิน'),
  h('br'), h('a', { class: 'tap-link muted small', href: '#/status' }, `เวอร์ชัน ${appVersion()} · สถานะระบบ`)));

export function myProfileView(outlet) {
  const account = h('div');
  const stopAccount = subscribe((s) => render(account, adminAccount(s)));
  let stopBody = null;
  // ยังไม่มีชื่อในก๊วนนี้ → ใช้ชื่อของฉันในก๊วนอื่น (โปรไฟล์เดียวกัน)
  const stopFind = subscribe((s) => {
    if (stopBody) return;
    const mid = getMyMemberId(s.groupId) ?? s.groups?.map((g) => getMyMemberId(g.id)).find(Boolean);
    if (mid) stopBody = profileView(outlet, { mid, mine: true, account });
    else render(outlet, s.groups ? unknownMe(account) : h('p', { class: 'muted center' }, 'กำลังโหลด…'));
  });
  return () => { stopAccount(); stopFind(); stopBody?.(); };
}

const titleOf = (gid) => groupTitle(getState().groups?.find((g) => g.id === gid));

/** mine = เปิดจากเมนูล่าง (ไม่มีปุ่มกลับ), account = ปุ่มเข้า/ออกระบบแอดมินท้ายหน้า */
export function profileView(outlet, { mid, mine = false, account = null }) {
  let member;            // undefined = กำลังโหลด, null = ไม่พบ
  let large = null;      // รูปใหญ่ของ largeFor
  let largeFor = null;   // รูปเล็กที่รูปใหญ่ชุดนี้คู่กัน (เปลี่ยนรูป → โหลดใหม่)
  let editing = false;   // เปิดฟอร์มอยู่ → ห้ามวาดทับ (ข้อความที่พิมพ์จะหาย)
  let opening = false;
  let picking = false;   // กำลังบันทึกตัวในสนาม
  let syncing = false;   // กำลังทำให้ทุกก๊วนตรงกัน
  let gone = false;
  let twins = null;      // ชื่อของฉันทุกก๊วน (LINE เดียวกัน) — เฉพาะโปรไฟล์ของตัวเอง, null = ยังไม่โหลด
  let twinsOf = null;    // lineKey ที่ฟังอยู่
  let stopTwins = null;
  let picked = null;     // ก๊วนที่เลือกดูผลงาน
  const statsEl = h('section', { class: 'my-stats', hidden: true });
  const badgesEl = h('section', { class: 'my-stats', hidden: true });
  let statsKey = null;   // ก๊วน + ซีซันที่โหลดไปแล้ว
  const el = h('div');
  render(outlet, el);

  const isOwn = () => getMyMemberId(groupIdOf(member)) === mid;
  const myDocs = () => [member, ...(twins ?? []).filter((d) => d.id !== mid)];
  /** ก๊วนที่ฉันอยู่ (คนอื่นเห็นแค่ก๊วนที่เปิดดู) + ก๊วนที่กำลังดูผลงาน */
  function places() {
    const all = isOwn() ? groupsOfPerson(myDocs(), getState().groups ?? [], mid) : [];
    const at = (gid) => all.find((g) => g.gid === gid);
    return { all, now: at(picked) ?? (mine ? at(getState().groupId) : null) ?? { gid: groupIdOf(member), member } };
  }
  function watchTwins() {
    const key = member && !isRemoved(member) && isOwn() ? member.lineKey ?? null : null;
    if (key === twinsOf) return;
    stopTwins?.();
    twinsOf = key; twins = null; stopTwins = null;
    if (key) stopTwins = watchLine(key, (list) => { twins = list; loadStats(); draw(); }, (err) => console.warn('อ่านชื่อในก๊วนอื่นไม่สำเร็จ:', err));
  }

  function loadStats() {
    const groups = getState().groups;
    if (!member || !groups || gone) return;
    const { gid, member: { id: who } } = places().now;
    const today = todayBangkok();
    const seasons = seasonsOf(groups.find((g) => g.id === gid));
    const from = currentSeason(seasons, today)?.from ?? null;
    const key = JSON.stringify([gid, who, today, seasons]);
    if (key === statsKey) return;
    statsKey = key;
    if (!statsEl.hidden) {   // สลับก๊วน: ตัวเลขของก๊วนเดิมต้องไม่ค้างใต้ชื่อก๊วนใหม่
      render(statsEl, h('p', { class: 'muted' }, 'กำลังโหลดผลงาน…'));
      badgesEl.hidden = true;
    }
    const fill = (target, load, view) => load.then((data) => {
      if (gone || key !== statsKey) return;
      render(target, view(data));
      target.hidden = false;
    }, (err) => {
      console.warn('โหลดผลงานไม่สำเร็จ:', err);
      if (key !== statsKey) return;
      statsKey = null;   // ลองใหม่เมื่อข้อมูลอัปเดตครั้งหน้า หรือกดชื่อก๊วนอีกครั้ง
      if (target === statsEl && !statsEl.hidden) render(statsEl, h('p', { class: 'muted' }, 'โหลดผลงานไม่สำเร็จ กดชื่อก๊วนเพื่อลองใหม่'));
    });
    fill(statsEl, monthStatsOf(gid, who, today, from), myStatsView);
    fill(badgesEl, badgesOf(gid, who, today, seasons), badgesView);
  }

  const back = () => (mine ? null : h('p', {}, h('a', {
    href: '#/', class: 'back',
    onclick: (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } },
  }, '‹ กลับ')));

  function loadLarge() {
    const thumb = member?.profile?.photo ?? null;
    if (thumb === largeFor) return;
    largeFor = thumb;
    large = null;
    if (!thumb) return;
    loadLargePhoto(member).then((data) => {
      if (gone || largeFor !== thumb) return;
      large = data;
      draw();
    }, (err) => {
      console.warn('โหลดรูปใหญ่ไม่สำเร็จ (ใช้รูปเล็กแทน):', err);
      if (largeFor === thumb) largeFor = null;   // ลองใหม่เมื่อข้อมูลอัปเดตครั้งหน้า
    });
  }

  function draw() {
    if (editing || gone) return;
    if (member === undefined) return render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (mine && (member === null || isRemoved(member))) return render(el, unknownMe(account));
    if (member === null) return render(el, back(), h('div', { class: 'card center' }, h('p', {}, 'ไม่พบสมาชิกคนนี้')));
    const p = member.profile;
    const gid = groupIdOf(member);
    const line = profileLine(p);
    const own = isOwn();
    const { all, now } = places();
    const many = all.length > 1;
    const canEdit = canEditProfile({ usesLine: liffEnabled(), myId: getMyMemberId(gid), member });
    const locked = own && !canEdit && liffEnabled() && member.active;   // ชื่อนี้ยังไม่ผูกกับ LINE
    render(el,
      hero('me', h('div', { class: 'band' }, back(),
        h('div', { class: 'profile-head' },
          avatar({ name: member.name, photo: large || p?.photo }, { size: 'lg' }),
          h('div', { class: 'grow' },
            h('h1', { class: 'band-mid' }, member.name),
            h('p', {}, many ? `อยู่ ${all.length} ก๊วน` : `ระดับ ${LEVELS[member.level] || '-'} · ${LEVEL_NAMES[member.level] || '-'}`)))), [{ art: meArt(figureOf(member), own) }]),
      h('div', { class: 'sheet' },
        notHere(),
        p?.bio ? h('p', { class: 'profile-bio' }, p.bio) : null,
        line ? h('p', { class: 'muted', style: 'margin:0' }, line) : null,
        locked ? h('p', { class: 'muted', style: 'margin:0' }, 'อยากใส่รูปและแนะนำตัว? เข้าสู่ระบบ LINE ที่หน้าลงชื่อก่อน')
          : !p?.bio && !line ? h('p', { class: 'muted', style: 'margin:0' }, canEdit ? 'ใส่รูปและแนะนำตัวให้เพื่อนในก๊วนรู้จัก' : 'ยังไม่ได้แนะนำตัว') : null,
        canEdit ? sameNote() : null,
        canEdit ? h('button', { class: 'btn block profile-edit', type: 'button', disabled: opening, onclick: openForm }, [icon('edit'), 'แก้โปรไฟล์']) : null,
        own ? figurePick(canEdit) : null,
        many ? groupPick(all, now) : null,
        statsEl,
        badgesEl,
        h('ul', { class: 'list link-list' },
          linkRow('chart', 'อันดับทั้งก๊วน', `#/g/${encodeURIComponent(now.gid)}/stats`),
          own ? changeGroup() : null,
          mine ? aboutRows() : null),
        account));
    const on = el.querySelector('.per-group .on');   // ก๊วนเยอะ: แถวเลื่อนได้ ก๊วนที่เลือกต้องไม่หลุดจอ
    if (on) on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.offsetLeft - 24;
  }

  /** ก๊วนที่เปิดอยู่ยังไม่มีชื่อฉัน (หน้านี้แสดงโปรไฟล์จากก๊วนอื่น) */
  function notHere() {
    const { groupId, groups } = getState();
    if (!mine || !groups?.some((g) => g.id === groupId) || (member.lineKey && !twins) || myDocs().some((d) => groupIdOf(d) === groupId)) return null;
    return h('div', { class: 'same-note soft' },
      h('span', { class: 'grow' }, `คุณยังไม่ได้เลือกชื่อใน${titleOf(groupId)}`),
      h('a', { class: 'btn small', href: '#/' }, 'ไปหน้าลงชื่อ'));
  }

  /** ตั้งโปรไฟล์ไว้คนละแบบในแต่ละก๊วน → ให้เลือกเองว่าจะใช้อันไหน */
  function sameNote() {
    const uid = getState().user?.uid;
    if (deviceStep(member, uid) !== 'ok') return null;
    const diff = mismatch(savePlan(myDocs(), member, uid).targets, mid);
    if (!diff) return null;
    const what = diff.figureOnly ? 'ตัวในสนาม' : 'รูปและข้อมูล';
    const from = diff.source.id === mid;
    const others = shortList(diff.targets.filter((d) => d.id !== mid).map((d) => titleOf(groupIdOf(d))));
    return h('div', { class: 'same-note' },
      h('span', { class: 'grow' }, from ? `${what}ใน${others} ยังไม่ตรงกับหน้านี้` : `คุณตั้ง${what}ไว้ใน${titleOf(groupIdOf(diff.source))} แล้ว`),
      h('button', { class: 'btn small', type: 'button', disabled: syncing, onclick: () => useEverywhere(diff) }, from ? 'ใช้อันนี้ทุกก๊วน' : 'ใช้ที่นี่ด้วย'));
  }

  async function useEverywhere({ source, figure, targets, figureOnly }) {
    if (syncing) return;
    const lost = targets.filter((d) => !isBlankProfile(d) && !sameProfile(d, source)).map((d) => titleOf(groupIdOf(d)));
    if (lost.length && !(await askConfirm({
      title: 'ใช้โปรไฟล์นี้ทุกก๊วน?', body: `รูปและข้อมูลเดิมใน${lost.join(', ')} จะถูกแทนที่ เอากลับมาไม่ได้`, ok: 'ใช้ทุกก๊วน',
    }))) return;
    syncing = true; draw();
    if (await provenOwner()) {
      await waitSave(attempt(async () => {
        if (!figureOnly) await saveProfile(targets, source, source.profile, { keep: true });
        const ids = figure ? targets.filter((d) => d.figure !== figure).map((d) => d.id) : [];
        if (ids.length) await saveFigure(ids, figure);
      }, 'โปรไฟล์ตรงกันทุกก๊วนแล้ว'));
    }
    syncing = false; draw();
  }

  /** ผลงานแยกตามก๊วน: กดสลับได้ */
  function groupPick(all, now) {
    const pick = (gid) => {
      picked = gid;
      loadStats(); draw();
      el.querySelector('.per-group .on')?.focus({ preventScroll: true });
    };
    return h('section', { class: 'per-group' },
      h('h2', { id: 'per-group-title' }, 'ผลงานแยกตามก๊วน'),
      h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'per-group-title' }, all.map((g) => h('button', {
        class: `seg-item${g.gid === now.gid ? ' on' : ''}`, type: 'button', 'aria-pressed': String(g.gid === now.gid), onclick: () => pick(g.gid),
      }, g.name))),
      h('p', { class: 'per-group-level' }, 'ระดับในก๊วนนี้ ', h('strong', {}, LEVEL_NAMES[now.member.level] || '-')));
  }

  /** เน็ตหลุดกลางทาง: ไม่ค้างรอ Firestore จะส่งให้เองทีหลัง → true / false / 'queued' */
  async function waitSave(write) {
    const ok = await Promise.race([write, new Promise((r) => setTimeout(r, SAVE_WAIT_MS, 'queued'))]);
    if (ok === 'queued' && !gone) toast('เน็ตช้าหรือหลุด จะบันทึกให้เมื่อต่อเน็ตได้');
    return ok;
  }
  /** เขียนทุกก๊วนที่เครื่องนี้ใช้ชื่อได้ */
  const everywhere = () => savePlan(myDocs(), member, getState().user?.uid);

  /** เลือกตัวหญิง/ชายของฉัน — คนที่ยังไม่ผูก LINE ให้แอดมินตั้งแทน */
  function figurePick(canEdit) {
    const now = hasFigure(member) ? member.figure : null;
    return h('section', { class: 'my-stats figure-pick' },
      h('h2', { id: 'figure-title' }, 'ตัวของฉันในสนาม'),
      canEdit ? h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'figure-title', 'aria-busy': picking ? 'true' : null },
        Object.entries(FIGURES).map(([v, label]) => h('button', {
          class: `seg-item${v === now ? ' on' : ''}`, type: 'button', 'aria-pressed': String(v === now), onclick: () => pickFigure(v),
        }, label))) : null,
      h('p', { class: 'muted small' }, !canEdit ? `${now ? `ตอนนี้ใช้ตัว${FIGURES[now]}` : 'ยังไม่ได้เลือก ตอนนี้ใช้ตัวมาตรฐาน'} · อยากเปลี่ยน บอกแอดมินให้ตั้งให้ได้`
        : now ? 'เพื่อนในก๊วนเห็นตัวนี้ เปลี่ยนเมื่อไรก็ได้' : 'ยังไม่ได้เลือก ตอนนี้ใช้ตัวมาตรฐาน'));
  }

  async function pickFigure(v) {
    if (picking || member?.figure === v) return;
    picking = true; draw();
    if (deviceStep(member, getState().user?.uid) === 'ok' || await provenOwner()) {
      const plan = everywhere();
      await waitSave(attempt(() => saveFigure(plan.targets.map((d) => d.id), v), savedText('เปลี่ยนตัวในสนามแล้ว', plan, titleOf)));
    }
    picking = false; draw();
  }

  async function openForm() {
    if (opening) return;
    opening = true; draw();
    const ok = await provenOwner();
    opening = false;
    if (gone) return;
    draw();
    if (!ok) return;
    editing = true;
    drawForm();
  }

  /** ชื่อที่เครื่องจำไว้อาจไม่ใช่บัญชี LINE ที่เข้าอยู่ → เช็คกับ lineKey ก่อนแก้; ไม่ผ่าน = บอกเหตุผลแล้วคืนค่าว่าง */
  async function provenOwner() {
    let line = null;
    const ok = await attempt(async () => { line = await initLiff(); });
    if (gone || !ok) return false;
    if (line?.pair) return toast('เชื่อมกับ LINE ที่หน้าลงชื่อก่อน', 'error');
    if (line?.redirecting) return toast('กำลังไปหน้าเข้าสู่ระบบ LINE…');
    if (!line || !member?.lineKey || line.lineKey !== member.lineKey) return toast('บัญชี LINE นี้ไม่ได้ผูกกับชื่อนี้', 'error');
    const uid = getState().user?.uid;
    const step = deviceStep(member, uid);
    if (step === 'ask') return toast('เครื่องนี้ยังไม่ได้รับอนุญาตให้ใช้ชื่อนี้ — ขออนุญาตที่หน้าลงชื่อก่อน', 'error');
    return step === 'ok' || attempt(() => claimDevice(member.id, uid));
  }

  function drawForm() {
    const p = member.profile;
    let photo = null;      // null = ไม่เปลี่ยน, { set } หรือ { remove: true }
    let busy = false;
    let saving = false;
    const preview = h('div', { class: 'profile-preview' });
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: pickPhoto });
    const pickBtn = h('button', { class: 'btn small secondary', type: 'button', onclick: () => file.click() });
    const removeBtn = h('button', { class: 'btn small danger', type: 'button', onclick: () => { photo = { remove: true }; sync(); } }, 'ลบรูป');
    const bio = h('textarea', { rows: 2, maxlength: String(BIO_MAX), placeholder: 'เช่น ตบหนัก รับไม่ค่อยทัน' });
    bio.value = p?.bio ?? '';
    const choice = (options, value) => h('select', {},
      h('option', { value: '' }, 'ไม่ระบุ'),
      Object.entries(options).map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
    const hand = choice(HANDS, p?.hand);
    const spot = choice(SPOTS, p?.spot);
    const saveBtn = h('button', { class: 'btn', type: 'submit' });
    const cancelBtn = h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ยกเลิก');

    function sync() {
      const src = photo?.set ? photo.set.large : photo?.remove ? null : large || p?.photo;
      render(preview, avatar({ name: member?.name ?? '', photo: src }, { size: 'lg' }));
      pickBtn.textContent = src ? 'เปลี่ยนรูป' : 'เลือกรูป';
      removeBtn.hidden = !src;
      saveBtn.textContent = busy ? 'รอสักครู่…' : 'บันทึก';
      for (const b of [pickBtn, removeBtn, saveBtn, cancelBtn]) b.disabled = busy;
      for (const f of [bio, hand, spot]) f.disabled = saving;   // พิมพ์ระหว่างบันทึก = หาย
    }

    async function pickPhoto() {
      const chosen = file.files[0];
      file.value = '';   // เลือกไฟล์เดิมซ้ำได้
      if (!chosen || busy) return;
      busy = true; sync();
      try { photo = { set: await readPhoto(chosen) }; } catch (err) { toast(err.message, 'error'); }
      busy = false; sync();
    }

    async function save(e) {
      e.preventDefault();
      if (busy) return;
      const info = { bio: bio.value.replace(/\s+/g, ' ').trim(), hand: hand.value, spot: spot.value };
      const error = validateProfile(info);
      if (error) return toast(error, 'error');
      busy = saving = true; sync();
      const plan = everywhere();
      const ok = await waitSave(attempt(() => saveProfile(plan.targets, member, info, photo ?? { keep: true }), savedText('บันทึกโปรไฟล์แล้ว', plan, titleOf)));
      busy = saving = false;
      if (gone) return;
      if (!ok) return sync();   // ฟอร์มและรูปที่เลือกยังอยู่ กดใหม่ได้
      if (photo?.set) { large = photo.set.large; largeFor = photo.set.thumb; }
      close();
    }

    function close() {
      editing = false; loadLarge(); draw();
      el.querySelector('.profile-edit')?.focus({ preventScroll: true });
    }

    sync();
    const title = h('h1', { class: 'band-mid', tabindex: '-1', style: 'outline:none' }, 'แก้โปรไฟล์');
    const { targets, skipped } = everywhere();
    const scope = targets.length > 1 ? h('p', { class: 'band-sub' }, `แก้ครั้งเดียว เปลี่ยน${skipped.length ? ' ' : 'ทั้ง '}${targets.length} ก๊วน`) : null;
    render(el,
      h('div', { class: 'band' }, title, scope),
      h('div', { class: 'sheet' }, h('form', { class: 'card stack profile-form', onsubmit: save },
        preview,
        h('div', { class: 'row profile-actions' }, pickBtn, removeBtn, file),
        h('label', { class: 'field' }, h('span', {}, `แนะนำตัว (ไม่เกิน ${BIO_MAX} ตัวอักษร)`), bio),
        h('label', { class: 'field' }, h('span', {}, 'มือที่ถนัด'), hand),
        h('label', { class: 'field' }, h('span', {}, 'ตำแหน่งที่ชอบ'), spot),
        h('p', { class: 'muted small' }, 'คนที่เปิดเว็บนี้ได้ อาจเห็นรูปและข้อมูลนี้ อย่าใส่เบอร์โทรหรือที่อยู่'),
        h('div', { class: 'grid-2' }, cancelBtn, saveBtn))));
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
  }

  draw();
  const stopState = subscribe(() => { loadStats(); draw(); });   // จำนวนก๊วนมาทีหลังได้
  const stop = afterSignIn(() => watchMember(mid, (m) => {
    const first = member === undefined;
    member = m;
    if (first && m && !mine) setCurrentGroup(groupIdOf(m));   // #/me อาจแสดงชื่อจากก๊วนอื่น ก๊วนที่เปิดอยู่ต้องไม่เปลี่ยนตาม
    watchTwins();
    if (!editing) loadLarge();
    loadStats();
    draw();
  }, (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error')));
  return () => { gone = true; stopState(); stop(); stopTwins?.(); };
}
