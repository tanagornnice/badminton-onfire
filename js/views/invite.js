// การ์ดแทนรายชื่อให้เลือก เมื่อก๊วนใช้ลิงก์เชิญและเครื่องนี้ยังไม่ผ่าน (inviteGate ใน js/invite.js)
import { h } from '../dom.js';

const TEXT = {
  none: ['เลือกชื่อต้องเปิดจากลิงก์เชิญ', 'กดลิงก์เชิญในกลุ่ม LINE ของก๊วน แล้วเลือกชื่อในหน้าที่เปิดขึ้นมา ถ้าไม่เจอลิงก์ ให้ขอจากแอดมิน'],
  old: ['ลิงก์เชิญนี้ใช้ไม่ได้แล้ว', 'ก๊วนเปลี่ยนเป็นลิงก์ใหม่ กดลิงก์ล่าสุดในกลุ่ม LINE หรือขอจากแอดมิน'],
};

/** @param {{ gate: string, name?: string, error?: string, onRetry: () => void, onChangeLine?: () => void }} p name = ชื่อที่ผูกกับ LINE นี้แล้ว รอจำเครื่อง */
export function inviteCard({ gate, name, error, onRetry, onChangeLine }) {
  if (gate === 'error') {
    return h('div', { class: 'card stack' },
      h('p', { class: 'error', style: 'margin:0' }, `ตรวจลิงก์เชิญไม่สำเร็จ: ${error}`),
      h('button', { class: 'btn', type: 'button', onclick: onRetry }, 'ลองใหม่'));
  }
  if (!TEXT[gate]) return h('p', { class: 'muted' }, 'กำลังโหลด…');
  const [title, detail] = TEXT[gate];
  return h('div', { class: 'card stack' },
    h('h2', { style: 'margin:0' }, gate === 'none' && name ? `ใช้ชื่อ “${name}” ในเครื่องนี้ ต้องเปิดจากลิงก์เชิญ` : title),
    h('p', { style: 'margin:0' }, gate === 'none' && name ? 'กดลิงก์เชิญในกลุ่ม LINE ของก๊วนอีกครั้ง ถ้าไม่เจอลิงก์ ให้ขอจากแอดมิน' : detail),
    h('p', { class: 'muted small', style: 'margin:8px 0 0' }, 'ระหว่างนี้ยังดูรายชื่อและคิวสดได้'),
    onChangeLine ? h('button', { class: 'btn small secondary', type: 'button', onclick: onChangeLine }, 'ใช้บัญชี LINE อื่น') : null);
}
