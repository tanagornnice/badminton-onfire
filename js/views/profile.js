// หน้าโปรไฟล์สมาชิก (#/p/:mid) — ทุกคนดูได้, แก้ได้เฉพาะเจ้าของชื่อที่ผูก LINE แล้ว
// #/me = โปรไฟล์ของฉันในก๊วนปัจจุบัน (แท็บ "โปรไฟล์" ในเมนูล่าง)
// path ไม่มีรหัสรอบ/ก๊วน → แถบเมนูล่างยังชี้รอบล่าสุดที่เปิดดู
import { afterSignIn, getState, subscribe, setCurrentGroup } from '../state.js';
import { groupIdOf } from '../groups.js';
import { h, render, toast, attempt } from '../dom.js';
import { LEVELS, LEVEL_NAMES } from '../validate.js';
import { getMyMemberId } from '../me.js';
import { liffEnabled, initLiff } from '../liff.js';
import { BIO_MAX, HANDS, SPOTS, profileLine, validateProfile, canEditProfile } from '../profile.js';
import { watchMember, loadLargePhoto, saveProfile } from '../profile-data.js';
import { readPhoto } from '../photo.js';
import { avatar } from './avatar.js';
import { icon } from '../icons.js';

const SAVE_WAIT_MS = 8000;   // เน็ตหลุด: Firestore รอจนกว่าจะส่งได้ — ไม่ให้ฟอร์มค้างตาม

const changeGroupBtn = () => ((getState().groups?.length ?? 0) > 1
  ? h('a', { class: 'btn secondary', href: '#/groups' }, [icon('users'), 'เปลี่ยนก๊วน']) : null);

/** ยังไม่รู้ว่าฉันคือใครในก๊วนนี้ → พาไปเลือกชื่อ */
const unknownMe = () => h('div', { class: 'card center stack' },
  h('p', {}, 'ยังไม่รู้ว่าคุณคือใครในก๊วนนี้ เปิดรอบแล้วเลือกชื่อที่หน้าลงชื่อก่อน'),
  h('div', { class: 'row profile-actions' }, h('a', { class: 'btn', href: '#/' }, 'ไปหน้าลงชื่อ'), changeGroupBtn()));

export function myProfileView(outlet) {
  const mid = getMyMemberId(getState().groupId);
  if (mid) return profileView(outlet, { mid, mine: true });
  return subscribe(() => render(outlet, h('h1', {}, [icon('user'), 'โปรไฟล์']), unknownMe()));
}

/** mine = เปิดจากเมนูล่าง (ไม่มีปุ่มกลับ) */
export function profileView(outlet, { mid, mine = false }) {
  let member;            // undefined = กำลังโหลด, null = ไม่พบ
  let large = null;      // รูปใหญ่ของ largeFor
  let largeFor = null;   // รูปเล็กที่รูปใหญ่ชุดนี้คู่กัน (เปลี่ยนรูป → โหลดใหม่)
  let editing = false;   // เปิดฟอร์มอยู่ → ห้ามวาดทับ (ข้อความที่พิมพ์จะหาย)
  let opening = false;
  let gone = false;
  const el = h('div');
  render(outlet, el);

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
    loadLargePhoto(mid).then((data) => {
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
    if (member === null && mine) return render(el, unknownMe());
    if (member === null) return render(el, back(), h('div', { class: 'card center' }, h('p', {}, 'ไม่พบสมาชิกคนนี้')));
    const p = member.profile;
    const gid = groupIdOf(member);
    const line = profileLine(p);
    const canEdit = canEditProfile({ usesLine: liffEnabled(), myId: getMyMemberId(gid), member });
    render(el, back(),
      h('div', { class: 'card profile-card' },
        avatar({ name: member.name, photo: large || p?.photo }, { size: 'lg' }),
        h('h1', {}, member.name),
        h('span', { class: 'pill' }, `${LEVELS[member.level] || '-'} · ${LEVEL_NAMES[member.level] || '-'}`),
        p?.bio ? h('p', { class: 'profile-bio' }, p.bio) : null,
        line ? h('p', { class: 'muted' }, line) : null,
        !p?.bio && !line ? h('p', { class: 'muted' }, canEdit ? 'ใส่รูปและแนะนำตัวให้เพื่อนในก๊วนรู้จัก' : 'ยังไม่ได้แนะนำตัว') : null,
        h('div', { class: 'row profile-actions' },
          canEdit ? h('button', { class: 'btn', type: 'button', disabled: opening, onclick: openForm }, [icon('edit'), 'แก้โปรไฟล์']) : null,
          h('a', { class: 'btn secondary', href: `#/g/${encodeURIComponent(gid)}/stats` }, [icon('chart'), 'ดูสถิติ']),
          getMyMemberId(gid) === mid ? changeGroupBtn() : null)));
  }

  /** ชื่อที่เครื่องจำไว้อาจไม่ใช่บัญชี LINE ที่เข้าอยู่ → เช็คกับ lineKey ก่อนเปิดฟอร์ม */
  async function openForm() {
    if (opening) return;
    opening = true; draw();
    let line = null;
    const ok = await attempt(async () => { line = await initLiff(); });
    opening = false;
    if (gone) return;
    draw();
    if (!ok) return;
    if (line?.redirecting) return toast('กำลังไปหน้าเข้าสู่ระบบ LINE…');
    if (!line || !member?.lineKey || line.lineKey !== member.lineKey) return toast('บัญชี LINE นี้ไม่ได้ผูกกับชื่อนี้', 'error');
    editing = true;
    drawForm();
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
      const change = photo ?? { keep: member?.profile?.photo ?? null };
      const write = attempt(() => saveProfile(mid, info, change), 'บันทึกโปรไฟล์แล้ว');
      const ok = await Promise.race([write, new Promise((r) => setTimeout(r, SAVE_WAIT_MS, 'queued'))]);
      busy = saving = false;
      if (gone) return;
      if (!ok) return sync();   // ฟอร์มและรูปที่เลือกยังอยู่ กดใหม่ได้
      if (ok === 'queued') toast('เน็ตช้าหรือหลุด จะบันทึกให้เมื่อต่อเน็ตได้');
      if (photo?.set) { large = photo.set.large; largeFor = photo.set.thumb; }
      close();
    }

    function close() {
      editing = false; loadLarge(); draw();
      el.querySelector('.profile-actions .btn')?.focus({ preventScroll: true });
    }

    sync();
    const title = h('h1', { tabindex: '-1', style: 'outline:none' }, [icon('edit'), 'แก้โปรไฟล์']);
    render(el,
      title,
      h('form', { class: 'card stack profile-form', onsubmit: save },
        preview,
        h('div', { class: 'row profile-actions' }, pickBtn, removeBtn, file),
        h('label', { class: 'field' }, h('span', {}, `แนะนำตัว (ไม่เกิน ${BIO_MAX} ตัวอักษร)`), bio),
        h('label', { class: 'field' }, h('span', {}, 'มือที่ถนัด'), hand),
        h('label', { class: 'field' }, h('span', {}, 'ตำแหน่งที่ชอบ'), spot),
        h('p', { class: 'muted small' }, 'คนที่เปิดเว็บนี้ได้ อาจเห็นรูปและข้อมูลนี้ อย่าใส่เบอร์โทรหรือที่อยู่'),
        h('div', { class: 'row' }, saveBtn, cancelBtn)));
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
  }

  draw();
  const stopState = subscribe(() => draw());   // จำนวนก๊วนมาทีหลังได้
  const stop = afterSignIn(() => watchMember(mid, (m) => {
    const first = member === undefined;
    member = m;
    if (first && m) setCurrentGroup(groupIdOf(m));
    if (!editing) loadLarge();
    draw();
  }, (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error')));
  return () => { gone = true; stopState(); stop(); };
}
