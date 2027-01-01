// หน้ารอบสำหรับสมาชิก (#/s/:sid): เลือกชื่อ → ลงชื่อ + หมายเหตุ / ยกเลิก, เห็น confirmed vs waitlist แบบ realtime
// Week 2: มาถึงแล้ว / พัก / กลับมาเล่น / กลับแล้ว + จำนวนเกม/ลำดับคิวของฉัน
// Phase 2 ข้อ 1 (LIFF แบบ A): ถ้าใช้ LIFF → รู้ตัวตนจาก LINE, เลือกชื่อครั้งเดียวแล้วผูก (members.lineKey),
//   ชื่อที่ผูกแล้วไม่แสดงให้เลือก, เปลี่ยนชื่อเองไม่ได้ (admin ยกเลิกการผูกได้)
import { errorText } from '../error-text.js';
import {
  db, collection, doc, setDoc, updateDoc, onSnapshot, serverTimestamp,
} from '../firebase.js';
import { afterSignIn, getState, setCurrentGroup, subscribe } from '../state.js';
import { canAdminGroup, groupIdOf, groupTitle, inGroup } from '../groups.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { checkIn, rest, resume, leave } from '../onsite.js';
import { rosterLead, promoted } from '../roster.js';
import { courtLabel } from '../courts.js';
import { noteWait } from '../waited.js';
import { tellPromoted } from './promoted.js';
import { outbox } from '../outbox.js';
import { signBar } from '../my-bar.js';
import { validateNote } from '../validate.js';
import { getMyMemberId, setMyMemberId } from '../me.js';
import { askConfirm, askText } from '../dialogs.js';
import { liffEnabled, checkLine, initLiff, resetLine } from '../liff.js';
import { onPairChange, pairedKey, unpair } from '../pair.js';
import { pairCard } from './pair.js';
import { deviceStep, myMemberIds, membersToApprove, requestFresh } from '../device.js';
import { claimDevice, askDevice, watchMyRequest, watchRequests, approveDevice, dropRequest, shareDevices } from '../device-data.js';
import { knownHere, joinStep, isBlankProfile } from '../person.js';
import { saveProfile, saveFigure } from '../profile-data.js';
import { joinGroup } from '../join-data.js';
import { deniedCard, fromList, joinCard, knownCard, JOIN_HINT } from './join.js';
import { deviceCard, requestCard } from './device.js';
import { inviteGate } from '../invite.js';
import { savedCode, checkInvite, recheckInvite } from '../invite-data.js';
import { inviteCard } from './invite.js';
import { resolveMe, lineStep } from '../line-key.js';
import { courtCount } from '../line-text.js';
import { signupList } from './roster.js';
import { mebar, askRest, createCall } from './mebar.js';
import { actionRow, foldRow } from './page.js';
import { byThaiName } from '../names.js';
import { icon } from '../icons.js';
import { createBarMotion, createNumberMotion, createRowMotion, calm } from '../motion.js';
import { welcomeView } from './welcome.js';
import { copyAnnouncementButton, shareAnnouncementButton } from './announce.js';
import { hero } from './hero.js';

export function sessionView(outlet, { sid }) {
  let session;           // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let entriesReady = false;
  let games = [];
  let gamesReady = false;
  let members = null;    // null = กำลังโหลด (สมาชิกทุกก๊วน — ใช้ผ่าน groupMembers())
  let gid = null;        // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;       // "ฉันคือใคร" ของก๊วนนี้ (จำแยกต่อก๊วน)
  let picking = false;   // แสดงหน้าเลือกชื่อ
  const groupMembers = () => members?.filter(inGroup(gid)) ?? null;
  let busy = false;
  // LIFF: 'off' = ไม่ใช้ (เลือกชื่อแบบเดิม) / 'pending' = กำลังเช็ค / 'welcome' = การ์ดต้อนรับ รอกดปุ่ม /
  //   'pair' = แอปหน้าโฮมที่ยังไม่ได้เชื่อมกับ LINE (js/pair.js) /
  //   'cached' = ออฟไลน์ ใช้ชื่อที่เครื่องจำไว้ไปก่อน / 'login' = กำลังเข้าสู่ระบบ / 'redirect' / 'error' / 'ready'
  let line = liffEnabled() ? 'pending' : 'off';
  let loggedIn = null;   // null = ยังไม่รู้
  let lineKey = null;
  let lineError = null;
  let binding = false;   // กำลังเขียน lineKey
  let notKnown = false;  // กด "ไม่ใช่ เลือกชื่ออื่น" / "เลือกจากรายชื่อ" → รายชื่อแบบเดิม
  let joining = false;   // กำลังเข้าร่วมเอง — จนกว่าชื่อใหม่จะมากับรายชื่อ
  let joinDenied = null; // 'join' | 'claim' — ฐานข้อมูลไม่ให้เข้า ติดตรงไหน
  let joinAsk = null;    // ชื่อในก๊วนอื่นที่เครื่องนี้ต้องขออนุญาตก่อนเข้าร่วม
  // ผูกเครื่องกับชื่อ (2026-12-18): ชื่อหนึ่งใช้ได้เฉพาะเครื่องใน members.uids
  let uid = null;
  let deviceBlocked = null;   // ชื่อของฉันที่เครื่องนี้ยังใช้ไม่ได้ (ต้องขออนุญาต)
  let claiming = false;
  let myRequest = null;       // คำขอของเครื่องนี้
  let stopMyRequest = null;
  let requests = [];          // คำขอเครื่องใหม่ของชื่อที่เครื่องนี้ใช้ได้
  let stopRequests = null;
  let requestKey = '';
  let deviceBusy = false;
  // ลิงก์เชิญ: ก๊วนที่เปิดใช้ → ผูกชื่อ/จำเครื่องแรกได้เมื่อ gate = 'open' (js/invite.js)
  let gate = 'open';
  let gateName = null;        // ชื่อที่ผูกกับ LINE นี้แล้ว แต่ยังจำเครื่องไม่ได้เพราะลิงก์เชิญ
  let invite = null;          // ผลตรวจลิงก์เชิญของเครื่องนี้
  let inviteError = null;
  let claimFailed = false;
  let gone = false;           // ออกจากหน้านี้แล้ว
  // ผูกอัตโนมัติจากชื่อที่เครื่องนี้เคยเลือก ทำได้ครั้งเดียวต่อก๊วน (Q2) — หลังจากนั้นไม่ผูกเองอีก
  const autoBindKey = () => `badminton.lineChecked.${gid}`;
  const autoBindAllowed = () => { try { return !localStorage.getItem(autoBindKey()); } catch { return false; } };
  const autoBindDone = () => { try { localStorage.setItem(autoBindKey(), '1'); } catch { /* ไม่เป็นไร */ } };

  const headerEl = h('div');
  const meEl = h('div', { class: 'me-zone' });
  // งานที่นาน ๆ ใช้ที พับไว้ → หน้าลงชื่อเหลือแค่สถานะของฉันกับรายชื่อ
  let editNote = null, rename = null;   // ใส่ตอนวาด (ต้องรู้ว่าฉันคือใคร)
  const noteRow = actionRow('edit', 'แก้หมายเหตุ', () => editNote?.());
  const renameRow = actionRow('user', '', () => rename?.());
  const moreFold = foldRow('send', 'ส่งรายชื่อเข้า LINE', null,
    h('div', { class: 'grid-2 sheet-actions' },
      shareAnnouncementButton(() => ({ session, entries })), copyAnnouncementButton(() => ({ session, entries }))));
  const shareEl = h('ul', { class: 'list link-list' }, noteRow, moreFold);
  const tailEl = h('ul', { class: 'list link-list' });   // รอบที่ปิดแล้ว: เปลี่ยนชื่ออยู่ท้ายหน้า
  const call = createCall();
  const rosterEl = h('div');
  const sheetEl = h('div', { class: 'sheet' }, meEl, shareEl, rosterEl, tailEl);
  const barEl = h('div');
  render(outlet, headerEl, sheetEl, barEl);
  const barMotion = createBarMotion();
  const countMotion = createNumberMotion();
  let signedHere = false;   // ฉันกดลงชื่อจากเครื่องนี้ → พาไปดูแถวของตัวเอง
  const rowMotion = createRowMotion((row) => {
    if (signedHere) row.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
    signedHere = false;
  });

  // ---------- เลือกชื่อ ----------
  const search = h('input', {
    type: 'search', placeholder: 'พิมพ์ค้นหาชื่อ…', autocomplete: 'off',
    oninput: () => drawMe(),
  });

  async function choose(m) {
    if (line === 'ready') return bindLine(m, true);
    if (!(await askConfirm({ title: `คุณคือ "${m.name}" ใช่ไหม?`, ok: 'ใช่ ฉันเอง' }))) return;
    myId = m.id;
    setMyMemberId(m.id, gid);
    picking = false;
    search.value = '';
    noteInput.value = '';   // ไม่ให้หมายเหตุของคนก่อนหน้าติดไปกับคนใหม่
    drawAll();
  }

  // ---------- LIFF: ผูกชื่อกับ LINE ----------
  /** @param {boolean} [same] ยืนยันแล้วว่าเป็นคนเดียวกับชื่อในก๊วนอื่น → ใช้โปรไฟล์เดิมแทนของที่ค้างอยู่ในชื่อนี้ */
  async function bindLine(m, ask, same = false) {
    if (binding) return;
    if (ask && !(await askConfirm({
      title: `คุณคือ "${m.name}" ใช่ไหม?`,
      body: 'ชื่อนี้จะผูกกับบัญชี LINE ของคุณ — เปลี่ยนเองไม่ได้ (ถ้าผิด ให้แอดมินยกเลิกการผูก)',
      ok: 'ใช่ ผูกชื่อนี้',
    }))) return;
    binding = true; drawMe();
    const known = knownHere(members, gid, lineKey, uid);
    let ok = false;
    try {
      await updateDoc(doc(db, 'members', m.id), { lineKey, uids: [uid] });
      ok = true;
      toast(`ผูก "${m.name}" กับ LINE แล้ว`);
      bringProfile(m, known, same);
    } catch (err) {
      if (err.code === 'permission-denied') redoInvite();
      toast(err.code === 'permission-denied'
        ? `ผูก "${m.name}" ไม่ได้ — ชื่อนี้ถูกผูกไปแล้ว${inviteOn() ? ' ถูกปิดใช้งาน หรือลิงก์เชิญเพิ่งเปลี่ยน' : 'หรือถูกปิดใช้งาน'} (ถ้าเป็นชื่อคุณ ให้แจ้งแอดมิน)`
        : 'ผูกไม่สำเร็จ: ' + errorText(err), 'error');
    }
    binding = false;
    if (ok) { search.value = ''; noteInput.value = ''; }
    reconcile();   // snapshot ของ members จะตามมาอีกที
  }

  /** มีโปรไฟล์ในก๊วนอื่นแล้ว → ใช้ต่อที่นี่ รวมเครื่องที่อนุญาตไว้ (ไม่สำเร็จ = ใช้ชื่อต่อได้ หน้าโปรไฟล์จะชวนทำให้ตรงกันเอง) */
  async function bringProfile(m, { source, figure, devices }, same) {
    if (!source) return;
    try {
      if (!isBlankProfile(source) && (same || isBlankProfile(m))) await saveProfile([m], source, source.profile, { keep: true });
      if (figure && m.figure !== figure) await saveFigure([m.id], figure);
      await shareDevices(m.id, devices);
    } catch (err) { console.warn('ใช้โปรไฟล์เดิมไม่สำเร็จ:', err); }
  }

  const myGroup = () => getState().groups?.find((g) => g.id === gid);
  const stepHere = () => joinStep(members, gid, lineKey, uid, Boolean(myGroup()?.inviteOnly));
  /** เข้าร่วมก๊วนเองด้วยชื่อจากก๊วนอื่น (ฐานข้อมูลตัดสินอีกชั้น: joinByLink) */
  async function joinHere(source) {
    if (joining || needNet()) return;
    joining = true; joinDenied = null; drawMe();
    try {
      await joinGroup(source.id, gid, uid);
      toast(`เข้าร่วม${groupTitle(myGroup())} แล้ว ลงชื่อได้เลย`);
    } catch (err) {
      joining = false;
      if (err.code === 'permission-denied') { joinDenied = err.why ?? 'join'; redoInvite(); } else toast('เข้าร่วมไม่สำเร็จ: ' + errorText(err), 'error');
    }
    if (!gone) reconcile();
  }

  /** ก๊วนนี้ต้องใช้ลิงก์เชิญไหม (แอดมินไม่ต้อง); undefined = ยังไม่รู้ */
  function inviteOn() {
    const s = getState();
    if (!s.ready || !s.groups) return undefined;
    return Boolean(s.groups.find((g) => g.id === gid)?.inviteOnly) && !canAdminGroup(s, gid);
  }
  function verifyInvite() {
    invite = 'checking';
    checkInvite(gid, uid)
      .then((r) => { invite = r; }, (err) => { invite = 'error'; inviteError = errorText(err); })
      .finally(() => { if (!gone) reconcile(); });
  }
  /** ฐานข้อมูลไม่ให้ผูก → อาจเพราะก๊วนเพิ่งเปลี่ยนลิงก์ ตรวจใหม่ */
  function redoInvite() { recheckInvite(gid); invite = null; }

  /** ใช้ LIFF: ตัดสินว่าเป็นใครจาก lineKey (เรียกทุกครั้งที่ members / ก๊วน / lineKey เปลี่ยน) */
  function reconcile() {
    if (line !== 'ready' || members == null || !gid) return;
    const mine = myMemberIds(members, lineKey, uid);   // จำชื่อของฉันในก๊วนอื่นด้วย → หน้าโปรไฟล์เปิดได้จากทุกก๊วน
    for (const m of members) if (m.active && mine.includes(m.id) && groupIdOf(m) !== gid) setMyMemberId(m.id, groupIdOf(m));
    const r = resolveMe(groupMembers(), lineKey, getMyMemberId(gid), autoBindAllowed() && !binding);
    if ((binding || joining) && r.kind !== 'bound') return drawMe();   // รอผลการผูก
    joining = false;
    const step = r.kind === 'bound' ? deviceStep(r.member, uid) : null;
    gate = r.kind !== 'bound' || step === 'claim' ? inviteGate({ on: inviteOn(), code: savedCode(gid), result: invite }) : 'open';
    gateName = r.kind === 'bound' ? r.member.name : null;
    if (gate === 'check') verifyInvite();
    if (gate !== 'open') {
      deviceBlocked = joinAsk = null; myId = null; picking = false;
      if (r.kind !== 'autobind') setMyMemberId(null, gid);   // autobind: ยังต้องใช้ชื่อที่เครื่องจำไว้ ผูกให้หลังผ่านลิงก์
      watchMine(); watchOthers();
      drawMe(); return drawRoster();
    }
    autoBindDone();
    if (r.kind === 'autobind') return bindLine(r.member, false);
    if (step === 'claim' && !claiming && !claimFailed) {   // ชื่อผูก LINE แล้วแต่ยังไม่จำเครื่อง → จำเครื่องนี้ (ไม่ได้ = มีเครื่องอื่นได้ไปก่อน → ขออนุญาต)
      claiming = true;
      claimDevice(r.member.id, uid)
        .catch((err) => {
          console.warn('จำเครื่องนี้ไม่สำเร็จ:', err);
          if (err.code !== 'permission-denied') return;
          claimFailed = true;   // ไม่ลองวนซ้ำ
          redoInvite();
        })
        .finally(() => { claiming = false; if (claimFailed && !gone) reconcile(); });
    }
    deviceBlocked = step === 'ask' ? r.member : null;
    const way = r.kind === 'bound' ? null : stepHere();
    joinAsk = way?.kind === 'device' ? way.source : null;
    watchMine();
    watchOthers();
    if (deviceBlocked) {
      myId = null;
      setMyMemberId(null, gid);
      picking = false;
    } else if (r.kind === 'bound') {
      if (myId !== r.member.id) noteInput.value = '';
      myId = r.member.id;
      setMyMemberId(myId, gid);   // หน้าอื่น (คิวสด / จ่ายเงิน / สถิติ) ใช้ค่านี้ไฮไลต์ "ฉัน"
      picking = false;
    } else {
      myId = null;
      setMyMemberId(null, gid);   // ยังไม่ผูก → ล้างชื่อเดิมในเครื่อง (หน้าอื่นจะได้ไม่ไฮไลต์ผิดคน)
      picking = true;
    }
    drawMe(); drawRoster();
  }

  function startLine() {
    if (outbox.offline()) return useCached();
    line = 'pending'; lineError = null; loggedIn = null; drawAll();
    checkLine().then((r) => {
      if (!r) { line = 'off'; return drawAll(); }
      if (r.pair) { line = 'pair'; return drawAll(); }
      loggedIn = r.loggedIn;
      decideLine();
    }, lineFailed);
  }

  /** เข้าสู่ระบบเลย หรือแสดงการ์ดต้อนรับก่อน — ยังไม่ได้เข้าสู่ระบบต้องรู้ก๊วนก่อน (ชื่อที่จำไว้แยกต่อก๊วน) */
  function decideLine() {
    if (line !== 'pending' || loggedIn === null || (!loggedIn && !gid)) return;
    if (lineStep({ loggedIn, storedId: gid && getMyMemberId(gid) }) === 'login') return loginLine();
    line = 'welcome';
    drawAll();
  }

  function loginLine() {
    line = 'login'; drawAll();
    initLiff().then((r) => {
      if (!r) line = 'off';
      else if (r.redirecting) line = 'redirect';
      else if (r.pair) line = 'pair';
      else { line = 'ready'; lineKey = r.lineKey; }
      drawMe();
      reconcile();
    }, lineFailed);
  }

  /** ไม่มีเน็ต = เช็ค LINE ไม่ได้ → ดูข้อมูลด้วยชื่อที่เครื่องจำไว้ กลับมามีเน็ตค่อยเช็ค (onOnline) */
  function useCached() {
    line = 'cached'; picking = false;
    myId = gid ? getMyMemberId(gid) : null;
    drawAll();
  }
  function onOnline() { if (line === 'cached') startLine(); }

  function lineFailed(err) { if (outbox.offline()) return useCached(); line = 'error'; lineError = errorText(err); drawAll(); }

  /** เชื่อมกับ LINE สำเร็จ → เข้าใช้งานต่อ, คำขอหมดอายุ → กลับเป็นปุ่มเริ่มใหม่ */
  function onPaired() {
    if (line !== 'pair') return;
    if (pairedKey()) { toast('เชื่อมกับ LINE แล้ว'); startLine(); } else drawMe();
  }
  function changeLine() { unpair(); resetLine(); lineKey = null; picking = false; startLine(); }

  // ---------- ผูกเครื่องกับชื่อ ----------
  /** เครื่องนี้ยังใช้ชื่อไม่ได้ → ดูคำขอของตัวเอง (หายไป = ถูกอนุญาต/ไม่อนุญาต) */
  function watchMine() {
    const waiting = deviceBlocked ?? joinAsk;
    if (waiting && !stopMyRequest) stopMyRequest = watchMyRequest(uid, (r) => { myRequest = r; drawMe(); });
    if (!waiting && stopMyRequest) { stopMyRequest(); stopMyRequest = null; myRequest = null; }
  }
  /** เครื่องที่ใช้ชื่อได้ → ดูคำขอเครื่องใหม่ของชื่อของ LINE นี้ทุกก๊วน */
  function watchOthers() {
    const mids = line === 'ready' && members ? myMemberIds(members, lineKey, uid) : [];
    const key = mids.join(',');
    if (key === requestKey) return;
    requestKey = key;
    stopRequests?.();
    stopRequests = watchRequests(mids, (list) => { requests = list; drawMe(); });
  }
  async function askHere() {
    const member = deviceBlocked ?? joinAsk;
    if (deviceBusy || !member) return;
    deviceBusy = true; drawMe();
    await attempt(() => askDevice(uid, member.id), 'ส่งคำขอแล้ว');
    deviceBusy = false; drawMe();
  }
  async function decide(req, allow) {
    if (deviceBusy) return;
    deviceBusy = true; drawMe();
    const mids = membersToApprove(members, req.mid, req.uid, uid);
    await (allow && mids.length
      ? attempt(() => approveDevice(mids, req.uid), 'อนุญาตแล้ว เครื่องนั้นใช้ชื่อคุณได้แล้ว')
      : attempt(() => dropRequest(req.uid), 'ไม่อนุญาตแล้ว'));
    deviceBusy = false; drawMe();
  }
  const askCard = (member, more) => deviceCard({
    member, uid, more, busy: deviceBusy, onAsk: askHere,
    asked: Boolean(myRequest && myRequest.mid === member.id && requestFresh(myRequest.at, Date.now())),
  });
  function requestCards() {
    if (line !== 'ready' || deviceBlocked || !members) return null;
    const now = Date.now();
    return requests.filter((q) => q.uid !== uid && requestFresh(q.at, now)).map((req) => {
      const member = members.find((m) => m.id === req.mid);
      return member ? requestCard({ req, member, busy: deviceBusy, onAllow: () => decide(req, true), onDeny: () => decide(req, false) }) : null;
    });
  }

  // กดย้อนกลับจากหน้าเข้าสู่ระบบ LINE แล้วเบราว์เซอร์คืนหน้าเดิมทั้งหน้า → ไม่ค้างที่ "กำลังไป…"
  function onPageShow(event) {
    if (!event.persisted || line !== 'redirect') return;
    line = 'welcome';
    drawAll();
  }

  function lineStatusView() {
    if (line === 'error') {
      return h('div', { class: 'card stack' },
        h('p', { class: 'error', style: 'margin:0' }, `เชื่อมบัญชี LINE ไม่สำเร็จ: ${lineError}`),
        h('button', { class: 'btn', type: 'button', onclick: startLine }, 'ลองใหม่'));
    }
    return h('p', { class: 'muted' }, line === 'redirect' ? 'กำลังไปหน้าเข้าสู่ระบบ LINE…' : 'กำลังเชื่อมบัญชี LINE…');
  }

  function pickerView() {
    if (members == null) return h('p', { class: 'muted' }, 'กำลังโหลดรายชื่อ…');
    if (binding) return h('p', { class: 'muted' }, 'กำลังผูกชื่อกับ LINE…');
    if (joining) return h('p', { class: 'muted' }, 'กำลังเข้าร่วมก๊วน…');
    const q = search.value.trim();
    const viaLine = line === 'ready';
    const choices = groupMembers().filter((m) => m.active && (!viaLine || !m.lineKey));
    const step = viaLine ? stepHere() : { kind: 'new' };
    const toList = (on) => () => { notKnown = on; drawMe(); };
    const byProfile = ['known', 'join', 'device'].includes(step.kind);
    if (byProfile && !notKnown) {
      const person = { name: step.source.name, photo: step.source.profile?.photo, group: groupTitle(myGroup()) };
      const onOther = choices.length ? toList(true) : null;
      if (step.kind === 'known') return knownCard({ ...person, name: step.here.name, onYes: () => bindLine(step.here, false, true), onOther: toList(true) });
      if (step.kind === 'device') return askCard(step.source, fromList(onOther));
      return joinDenied ? deniedCard({ ...person, why: joinDenied, onRetry: () => joinHere(step.source), onOther })
        : joinCard({ ...person, onJoin: () => joinHere(step.source), onOther });
    }
    const list = choices.filter((m) => !q || m.name.includes(q)).sort(byThaiName);
    const hint = JOIN_HINT[step.kind]?.(step.source.name);
    return h('div', { class: 'card stack' },
      h('h2', {}, 'คุณคือใคร?'),
      h('p', { class: 'muted small', style: 'margin:0' }, viaLine
        ? 'เลือกชื่อตัวเองครั้งเดียว ระบบจะผูกกับบัญชี LINE นี้ (ชื่อที่มีคนผูกแล้วจะไม่แสดง)'
        : 'เลือกชื่อตัวเองครั้งเดียว เครื่องนี้จะจำไว้'),
      hint ? h('p', { class: 'same-note soft join-hint' }, hint) : null,
      search,
      list.length
        ? h('div', { class: 'name-grid' },
            list.map((m) => h('button', { class: 'btn secondary', type: 'button', onclick: () => choose(m) }, m.name)))
        : h('p', { class: 'muted' }, viaLine
          ? 'ไม่พบชื่อ — ถ้ายังไม่มีชื่อในก๊วน หรือชื่อตัวเองถูกคนอื่นผูกไปแล้ว ให้แจ้งแอดมิน'
          : 'ไม่พบชื่อ — ถ้ายังไม่มีชื่อในก๊วน ให้แจ้งแอดมิน'),
      byProfile ? h('button', { class: 'btn-text', type: 'button', onclick: toList(false) }, 'กลับไปใช้โปรไฟล์เดิม') : null,
      viaLine && pairedKey() ? h('button', { class: 'btn small secondary', type: 'button', onclick: changeLine }, 'ใช้บัญชี LINE อื่น') : null,
      myId && !viaLine ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => { picking = false; drawAll(); } }, 'ยกเลิก') : null,
    );
  }

  // ---------- สถานะของฉัน ----------
  const noteInput = h('input', { type: 'text', maxlength: 30, placeholder: 'เช่น มา 17.30' });

  async function run(fn, okMsg) {
    if (busy) return;
    busy = true;
    drawMe();
    const ok = await attempt(fn, okMsg);
    busy = false;
    drawMe();
    return ok;
  }

  function signUp(me, entry) {
    const error = validateNote(noteInput.value);
    if (error) return toast(error, 'error');
    const note = noteInput.value.trim();
    const ref = doc(db, 'sessions', sid, 'entries', me.id);
    signedHere = true;
    run(() => (entry
      // เคยลงแล้วยกเลิก → ลงใหม่ต่อท้าย (rules บังคับ signedAt = เวลา server)
      ? updateDoc(ref, { status: 'signed', signedAt: serverTimestamp(), note })
      : setDoc(ref, {
          name: me.name, level: me.level, isGuest: false, status: 'signed', note,
          signedAt: serverTimestamp(), arrivedAt: null, gameOffset: 0, waitSince: null, paid: false,
        })), 'ลงชื่อแล้ว')
      .then((ok) => { if (ok) noteInput.value = ''; else signedHere = false; });
  }

  async function cancel(me) {
    if (!(await askConfirm({ title: 'ยกเลิกการลงชื่อ?', body: 'ถ้าลงใหม่จะไปต่อท้ายคิว', ok: 'ยกเลิกการลงชื่อ', cancel: 'ไม่ยกเลิก' }))) return;
    const before = { entries, capacity: session.capacity };
    const ok = await run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { status: 'cancelled' }), 'ยกเลิกแล้ว');
    if (!ok || gone || session?.status !== 'open') return;
    const after = { ...before, entries: before.entries.map((e) => (e.id === me.id ? { ...e, status: 'cancelled' } : e)) };
    tellPromoted(promoted(before, after, { entries, capacity: session.capacity }), session, 'เลื่อนจากสำรองมาแทนคุณ');
  }

  async function saveNote(me, entry) {
    const next = await askText({ title: 'หมายเหตุ', label: 'ไม่เกิน 30 ตัวอักษร เช่น มาสาย 20 นาที', value: entry.note || '', maxLength: 30 });
    if (next == null) return;
    const error = validateNote(next);
    if (error) return toast(error, 'error');
    run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { note: next.trim() }), 'บันทึกหมายเหตุแล้ว');
  }

  // ---------- หน้างาน (Week 2) ----------
  const askLeave = () => askConfirm({ title: 'กลับบ้านแล้ว?', body: 'ยังนับว่ามาเล่นรอบนี้ (หารค่าใช้จ่ายด้วย)', ok: 'กลับบ้านแล้ว' });

  // ปุ่มหลักในแถบส้ม
  async function act(action, me, entry) {
    if (busy) return;
    if (action === 'signup') return signUp(me, entry);
    if (action === 'queue') { location.hash = `#/s/${sid}/queue`; return; }
    if (action === 'bill') { location.hash = `#/s/${sid}/bill`; return; }
    if (action === 'checkin') return run(() => checkIn(sid, entry, entries, games), 'เข้าคิวแล้ว');
    if (action === 'resume') return run(() => resume(sid, entry), 'เข้าคิวแล้ว');
    if (action === 'rest' && (await askRest())) run(() => rest(sid, entry), 'พักแล้ว ไม่ถูกจัดลงเกม');
  }

  /** ส่วนของฉันในแผ่นขาว: หมายเหตุ + ปุ่มรอง (ปุ่มหลักอยู่ในแถบส้ม) */
  function myStatusView() {
    if (members == null || !entriesReady) return h('p', { class: 'muted' }, 'กำลังโหลด…');
    const me = groupMembers().find((m) => m.id === myId);
    // ใช้ LIFF: เปลี่ยนชื่อเองไม่ได้ (ผูกกับ LINE แล้ว)
    const pick = (label, cls) => (line === 'ready' || line === 'cached' ? null
      : h('button', { class: cls, type: 'button', onclick: () => { picking = true; drawAll(); } }, label));

    if (me && !me.active) {
      return h('div', { class: 'card stack' },
        h('p', { class: 'error', style: 'margin:0' }, `"${me.name}" ถูกปิดใช้งาน — ติดต่อแอดมิน`),
        pick('ไม่ใช่ฉัน / เปลี่ยนชื่อ', 'btn secondary'));
    }
    // ชื่อที่จำไว้ไม่อยู่ในก๊วนนี้ (ถูกลบ / เปลี่ยนก๊วน) — ไม่ใช่ error ของผู้ใช้: ชวนเลือกชื่อใหม่
    if (!me) {
      return h('div', { class: 'card stack' },
        h('p', { style: 'margin:0' }, line === 'ready'
          ? 'ชื่อที่ผูกกับ LINE ไม่อยู่ในรายชื่อก๊วนนี้ — ติดต่อแอดมินให้เพิ่มชื่อ'
          : line === 'cached' ? 'ออฟไลน์อยู่ — ต่อเน็ตก่อนถึงจะลงชื่อได้'
          : 'ยังไม่รู้ว่าคุณคือใครในก๊วนนี้ — เลือกชื่อของคุณก่อนลงชื่อ'),
        pick('เลือกชื่อของคุณ', 'btn'));
    }

    const entry = entries.find((e) => e.id === me.id);
    const signed = entry && entry.status !== 'cancelled';
    const canNote = session.status === 'open' && signed;
    const open = session.status === 'open';
    noteRow.hidden = !canNote;
    editNote = () => { if (!busy) saveNote(me, entry); };
    renameRow.hidden = line === 'ready' || line === 'cached';   // ชื่อผูกกับ LINE แล้ว เปลี่ยนเองไม่ได้
    renameRow.setText(`ไม่ใช่ ${me.name}? เปลี่ยนชื่อ`);
    rename = () => { picking = true; drawAll(); };
    const home = open ? shareEl : tailEl;
    if (renameRow.parentNode !== home) home.append(renameRow);
    if (!open) return null;
    if (!entry || entry.status === 'cancelled') {
      return h('div', { class: 'card stack' },
        h('label', { class: 'field' }, h('span', {}, 'หมายเหตุ (ไม่บังคับ)'), noteInput));
    }
    const playing = games.some((g) => g.status === 'playing' && [...g.teamA, ...g.teamB].includes(me.id));
    // กำลังเล่น: แถบส้มบอกคอร์ทและคู่อยู่แล้ว ยังกลับบ้านไม่ได้ → ไม่แสดงปุ่มที่กดไม่ได้
    if (!entry.note && (playing || entry.status === 'left')) return null;
    return h('div', { class: 'card stack' },
      entry.note ? h('p', { style: 'margin:0' }, h('span', { class: 'muted' }, 'หมายเหตุของฉัน: '), entry.note) : null,
      h('div', {},
        // ยกเลิกได้เฉพาะก่อนมาถึงสนาม (rules: arrived → cancelled ไม่ได้)
        entry.status === 'signed'
          ? h('button', { class: 'btn small danger', type: 'button', disabled: busy, onclick: () => cancel(me) }, 'ยกเลิกลงชื่อ')
          : entry.status === 'left' || playing ? null
          : h('button', {
              class: 'btn small secondary', type: 'button', disabled: busy,
              onclick: async () => (await askLeave()) && run(() => leave(sid, entry), 'บันทึกแล้ว'),
            }, 'กลับบ้านแล้ว')));
  }

  // ---------- วาด ----------
  function drawHeader() {
    if (session === undefined) return render(headerEl, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(headerEl, h('div', { class: 'card center' }, h('p', {}, 'ไม่พบรอบนี้'), h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก')));
    const { big, text } = rosterLead(session, entriesReady ? entries : null);
    const [count, seats] = big.split('/');
    const countEl = h('span', {}, count);
    render(headerEl, hero('sign', h('div', { class: 'band' },
      h('h1', { class: 'sr-only' }, 'ลงชื่อ'),
      h('div', { class: 'band-big' }, countEl, `/${seats}`),
      h('p', {}, text),
      h('p', { class: 'band-sub' }, `${session.venue} · ${courtCount(session).text}`))));
    countMotion(countEl, entriesReady ? Number(count) : null);
  }
  function drawBar() {
    const me = !picking && !binding && (line === 'off' || line === 'ready' || line === 'cached') && entriesReady
      ? groupMembers()?.find((m) => m.id === myId && m.active) : null;
    const bar = session && me ? signBar({
      me, entries, games, session, waited: noteWait({ sid, id: me.id, entries, capacity: session.capacity }),
    }) : null;
    render(barEl, bar ? mebar(bar, {
      disabled: busy, onAct: (action) => act(action, me, entries.find((e) => e.id === me.id)),
    }) : null);
    barMotion(barEl, bar, entriesReady && gamesReady && members != null);
    call(games, myId, (id) => entries.find((e) => e.id === id)?.name, (id) => courtLabel(session, id), entriesReady && gamesReady);
  }
  function drawMe() {
    sheetEl.hidden = !session;
    shareEl.hidden = line === 'welcome' || line === 'pair' || picking;   // ตอนนั้นเหลืองานหลักอย่างเดียว
    drawBar();
    if (!session) return render(meEl);
    noteRow.hidden = renameRow.hidden = true;   // myStatusView เปิดเองเมื่อมีชื่อให้แก้
    // วาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน → คืน focus/cursor ให้ช่องที่กำลังพิมพ์อยู่ (ช่องค้นหา/หมายเหตุ)
    const focused = document.activeElement;
    const keep = (focused === search || focused === noteInput) ? focused : null;
    const sel = keep ? [keep.selectionStart, keep.selectionEnd] : null;
    const lineBusy = line === 'pending' || line === 'login' || line === 'redirect' || line === 'error';
    render(meEl, lineBusy ? lineStatusView()
      : line === 'pair' ? pairCard()
      : deviceBlocked ? askCard(deviceBlocked)
      : line === 'ready' && gate !== 'open' ? inviteCard({
        gate, name: gateName, error: inviteError, onRetry: () => { invite = null; reconcile(); }, onChangeLine: pairedKey() ? changeLine : null,
      })
      : line === 'welcome' ? welcomeView({ session, onLogin: loginLine })
      : binding && !myId ? h('p', { class: 'muted' }, 'กำลังผูกชื่อกับ LINE…')
      : [requestCards(), picking ? pickerView() : myStatusView()]);
    if (keep?.isConnected) {
      keep.focus();
      try { keep.setSelectionRange(...sel); } catch { /* type=search บาง browser ไม่รองรับ */ }
    }
  }
  function drawRoster() {
    if (!session || !entriesReady) return render(rosterEl);
    render(rosterEl, signupList(entries, session.capacity, { myId, members: new Map((members ?? []).map((m) => [m.id, m])) }));
    rowMotion(rosterEl, { id: myId, listed: Boolean(rosterEl.querySelector('.roster-row.me')) });
  }
  function drawAll() { drawHeader(); drawMe(); drawRoster(); }
  drawAll();

  return afterSignIn((user) => {
    uid = user.uid;
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        if (s) {
          const g = groupIdOf(s);
          setCurrentGroup(g);
          if (g !== gid) {
            gid = g;
            myId = line === 'off' || line === 'cached' ? getMyMemberId(g) : null;   // ใช้ LIFF → รอ reconcile ตัดสินจาก LINE
            picking = line === 'off' ? !myId : false;
          }
        }
        drawAll();
        decideLine();
        reconcile();
      }, onError),
      watchEntries(sid, (list) => { entries = list; entriesReady = true; drawAll(); }, onError),
      watchGames(sid, (list) => { games = list; gamesReady = true; drawMe(); }, onError),
      onSnapshot(collection(db, 'members'),
        (snap) => { members = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawMe(); drawRoster(); reconcile(); }, onError),
    ];
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    stops.push(onPairChange(onPaired));
    stops.push(() => { stopRequests?.(); stopMyRequest?.(); });
    stops.push(() => window.removeEventListener('online', onOnline));
    stops.push(() => window.removeEventListener('pageshow', onPageShow));
    const onShow = () => { if (!document.hidden) drawAll(); };   // กลับมาเปิดจอ → เล่นสิ่งที่เปลี่ยนไประหว่างนั้น
    document.addEventListener('visibilitychange', onShow);
    stops.push(() => document.removeEventListener('visibilitychange', onShow));
    let wasOn = inviteOn();
    stops.push(subscribe(() => {   // แอดมินเปิด/ปิดลิงก์เชิญ หรือเพิ่งรู้สิทธิ์แอดมิน
      const on = inviteOn();
      if (on === wasOn) return;
      wasOn = on;
      reconcile();
    }));
    stops.push(() => { gone = true; });
    if (line === 'pending') startLine();
    return () => stops.forEach((stop) => stop());
  });
}
