// แถวพับ "ลิงก์เชิญ" ในหน้าจัดการก๊วน — เปิดใช้ ส่งลิงก์ เปลี่ยนลิงก์
import { h, render, toast, attempt, needNet, copyText } from '../dom.js';
import { icon } from '../icons.js';
import { askConfirm } from '../dialogs.js';
import { inviteText } from '../invite.js';
import { appLink, savedCode, turnOnInvite, turnOffInvite, changeInvite } from '../invite-data.js';
import { shareLineButton, showTextDialog } from './announce.js';
import { foldRow } from './page.js';

/** @returns li ที่มี .sync(group) — เรียกเมื่อค่าตั้งก๊วนเปลี่ยน */
export function inviteRow(gid, ref) {
  let group = null;
  let busy = false;
  const box = h('input', { type: 'checkbox', onchange: () => toggle(box.checked) });
  const actions = h('div', { class: 'stack' });

  const link = () => {
    if (savedCode(gid)) return appLink(`/g/${gid}`, gid);
    toast('ยังโหลดลิงก์ไม่เสร็จ ลองอีกครั้ง หรือกด “เปลี่ยนลิงก์”', 'error');
    return null;
  };
  const message = () => { const url = link(); return url && inviteText(group.groupName, url); };
  async function copy() {
    const url = link();
    if (!url) return;
    if (await copyText(url)) toast('คัดลอกลิงก์เชิญแล้ว'); else showTextDialog(url);
  }

  async function run(action, okMsg) {
    if (busy || needNet()) return draw();
    busy = true; draw();
    await attempt(action, okMsg);
    busy = false; draw();
  }
  const toggle = (on) => run(() => (on ? turnOnInvite(gid, ref()) : turnOffInvite(ref())),
    on ? 'เปิดใช้แล้ว ส่งลิงก์เชิญเข้ากลุ่มได้เลย' : 'ปิดแล้ว เลือกชื่อได้จากทุกลิงก์ แต่เข้าร่วมเองไม่ได้');
  async function change() {
    if (needNet() || !await askConfirm({
      title: 'เปลี่ยนลิงก์เชิญ?',
      body: 'ลิงก์เก่าจะใช้เลือกชื่อหรือเข้าร่วมไม่ได้อีก รวมลิงก์ในประกาศที่ส่งไปแล้ว · คนที่ผูกชื่อแล้วใช้ได้เหมือนเดิม',
      ok: 'เปลี่ยนลิงก์', danger: true,
    })) return;
    run(() => changeInvite(gid), 'เปลี่ยนแล้ว ส่งลิงก์ใหม่เข้ากลุ่มได้เลย');
  }

  function draw() {
    const on = Boolean(group?.inviteOnly);
    row.setText('ลิงก์เชิญ', on ? 'เปิดใช้อยู่' : 'ปิดอยู่');
    box.checked = on;
    box.disabled = busy;
    render(actions, on ? [
      h('div', { class: 'grid-2' },
        shareLineButton(message, { disabled: busy }),
        h('button', { class: 'btn small secondary', type: 'button', disabled: busy, onclick: copy }, [icon('copy'), 'คัดลอกลิงก์'])),
      h('p', { class: 'muted small', style: 'margin:10px 0 0' }, 'ประกาศรอบที่แอดมินส่งเข้า LINE มีลิงก์เชิญให้อยู่แล้ว'),
      h('p', { class: 'muted small', style: 'margin:16px 0 0' }, 'ลิงก์หลุดไปนอกกลุ่ม? เปลี่ยนลิงก์แล้วส่งอันใหม่เข้ากลุ่ม'),
      h('button', { class: 'btn small secondary', type: 'button', disabled: busy, onclick: change }, [icon('refresh'), 'เปลี่ยนลิงก์']),
    ] : null);
  }

  const row = foldRow('lock', 'ลิงก์เชิญ', null, h('div', { class: 'stack' },
    h('label', { class: 'awake', style: 'margin:0' }, box, 'ต้องมีลิงก์เชิญถึงจะเลือกชื่อได้'),
    h('p', { class: 'muted small', style: 'margin:0' }, 'กันคนนอกก๊วนมาเลือกชื่อของสมาชิก · คนที่ผูกชื่อแล้วใช้ได้เหมือนเดิม'),
    h('p', { class: 'muted small', style: 'margin:0' }, 'คนที่มีโปรไฟล์ในก๊วนอื่นแล้ว เปิดลิงก์นี้แล้วเข้าร่วมเองได้ หน้าสมาชิกจะมีป้าย “เข้าร่วมเอง” ให้ตรวจระดับ'),
    actions));
  row.sync = (g) => { group = g; draw(); };
  return row;
}
