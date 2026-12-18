// เชื่อมแอปหน้าโฮมกับ LINE: การ์ดในแอปหน้าโฮม + หน้ายืนยันที่เปิดใน LINE (?pair=…)
import { h, render, toast, needNet } from '../dom.js';
import { icon } from '../icons.js';
import { errorText } from '../error-text.js';
import { afterSignIn, getState } from '../state.js';
import { deviceCode } from '../device.js';
import { addPairedDevice } from '../device-data.js';
import { initLiff } from '../liff.js';
import { startPairing, pairPending, confirmPairing } from '../pair.js';

/** การ์ดในหน้าลงชื่อของแอปหน้าโฮม */
export function pairCard() {
  const waiting = Boolean(pairPending());
  const uid = getState().user?.uid;
  const go = () => { if (!needNet()) startPairing(uid); };
  return h('div', { class: 'card stack' },
    h('h2', { style: 'margin:0' }, waiting ? 'รอยืนยันใน LINE' : 'เชื่อมกับ LINE ก่อนใช้งาน'),
    h('p', { class: 'muted', style: 'margin:0' }, waiting
      ? 'กดยืนยันในแอป LINE แล้วกลับมาที่นี่ หน้านี้จะเข้าใช้งานให้เอง'
      : 'ทำครั้งเดียว แอปบนหน้าโฮมจะจำบัญชีไว้'),
    waiting && uid ? h('p', { class: 'device-code' }, h('span', { class: 'muted small' }, 'รหัสเครื่องนี้'), deviceCode(uid)) : null,
    h('button', { class: `btn block${waiting ? ' secondary' : ''}`, type: 'button', onclick: go }, [icon('send'), waiting ? 'เปิด LINE อีกครั้ง' : 'เชื่อมกับ LINE']));
}

/** หน้ายืนยันในแอป LINE — วาดแทน router ทั้งหน้า (ห้ามแตะ location.hash ก่อน liff.init) */
export function pairView(outlet, id, dev = null) {
  document.body.classList.add('pairing');
  const show = (title, ...body) => render(outlet,
    h('div', { class: 'band' }, h('h1', { class: 'band-mid' }, title)),
    h('div', { class: 'sheet' }, h('div', { class: 'stack' }, ...body)));
  const note = (text) => h('p', { style: 'margin:0' }, text);
  const btn = (label, onclick, cls = 'btn block') => h('button', { class: cls, type: 'button', onclick }, label);
  show('เชื่อมกับ LINE', note('กำลังเชื่อมบัญชี LINE…'));

  let myUid = null;
  function ask(lineKey) {
    let busy = false;
    async function confirm(e) {
      if (busy || needNet()) return;
      busy = true;
      e.target.disabled = true;
      try {
        await confirmPairing(id, lineKey);
        // แอปหน้าโฮมเป็นอีกเครื่องของชื่อเรา (ถ้าเครื่องนี้ใช้ชื่อนั้นอยู่) — ไม่ได้ก็ยังเชื่อมแล้ว แค่ต้องขออนุญาตทีหลัง
        if (dev) await addPairedDevice(lineKey, myUid, dev).catch((err) => console.warn('เพิ่มเครื่องไม่สำเร็จ:', err));
        show('เชื่อมแล้ว', note('กลับไปที่ไอคอน ตบกัน บนหน้าโฮมได้เลย แอปจะเข้าใช้งานให้เอง'));
      } catch (err) {
        console.error(err);
        // แก้ doc เดิมไม่ได้ → คำขอนี้ถูกยืนยันไปแล้ว
        if (err?.code === 'permission-denied') return show('ลิงก์นี้ใช้ไม่ได้แล้ว', note('กลับไปที่แอปบนหน้าโฮม ถ้ายังไม่เข้าใช้งาน ให้กดเชื่อมกับ LINE ใหม่'));
        toast('เชื่อมไม่สำเร็จ: ' + errorText(err), 'error');
        busy = false;
        e.target.disabled = false;
      }
    }
    show('เชื่อมแอปหน้าโฮมกับบัญชี LINE นี้?',
      note('แอป ตบกัน บนหน้าโฮมจะใช้ชื่อในก๊วนของบัญชีนี้'),
      dev ? h('p', { class: 'device-code' }, h('span', { class: 'muted small' }, 'รหัสบนแอปหน้าโฮมต้องเป็น'), deviceCode(dev)) : null,
      h('p', { class: 'muted small', style: 'margin:0' }, 'ถ้าคุณไม่ได้กดเชื่อมจากแอปบนหน้าโฮมเอง ให้ปิดหน้านี้'),
      btn('ยืนยัน', confirm));
  }

  function start() {
    show('เชื่อมกับ LINE', note('กำลังเชื่อมบัญชี LINE…'));
    initLiff().then((r) => {
      if (r?.lineKey) return ask(r.lineKey);
      if (!r?.redirecting) show('เชื่อมไม่ได้', note('ให้เปิดลิงก์นี้ในแอป LINE'));
    }, (err) => {
      console.error(err);
      show('เชื่อมไม่สำเร็จ', h('p', { class: 'error', style: 'margin:0' }, errorText(err)), btn('ลองใหม่', start));
    });
  }
  return afterSignIn((user) => { myUid = user.uid; start(); });
}
