// ไอคอนเส้น (SVG) แทน emoji — ธีม "คอร์ทแบด" (อนุมัติ 2026-12-13)
// วาดเองบนกริด 24×24, stroke = currentColor (สีตามตัวอักษรรอบ ๆ) — ตกแต่งเท่านั้น (aria-hidden)
// ข้อความ LINE (line-text.js / cost.js) และ toast ยังใช้ emoji ได้ เพราะเป็นข้อความล้วน
//
// ใช้: h('button', {}, icon('check'), 'จบเกม')

const SVG_NS = 'http://www.w3.org/2000/svg';

/** name → รายการ element: ['path', d] | ['circle', cx, cy, r] | ['rect', x, y, w, h, rx] */
export const ICONS = {
  // ลูกขนไก่ตั้งตรง: หัวจุกด้านล่าง + กระโปรงขนแผ่ขึ้น (คิวสด / กำลังเล่น / จัดคิว)
  shuttle: [['circle', 12, 19, 2.5], ['path', 'M10 16.8 6 4M14 16.8 18 4M11.3 16.5 10.2 4.6M12.7 16.5l1.1-11.9M6 4q6 2.2 12 0M7.3 8.2q4.7 1.6 9.4 0']],
  check: [['path', 'm5 12 5 5 9-10']],
  lock: [['rect', 5, 11, 14, 9, 2], ['path', 'M8 11V8a4 4 0 0 1 8 0v3']],
  wallet: [['rect', 3, 6, 18, 13, 2], ['path', 'M3 10h18M16 14.5h2']],
  edit: [['path', 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4']],
  refresh: [['path', 'M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4']],
  pin: [['path', 'M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z'], ['circle', 12, 10, 2]],
  trash: [['path', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6']],
  import: [['path', 'M12 4v11M7 10l5 5 5-5M4 20h16']],
  copy: [['rect', 8, 8, 12, 12, 2], ['path', 'M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3']],
  coffee: [['path', 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2 2 0 0 1 0 4H16M8 3.5v2.5M12 3.5v2.5']],
  home: [['path', 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5']],
  chart: [['path', 'M4 20v-8M10 20V5M16 20v-6M2 20h20']],
  image: [['rect', 3, 5, 18, 14, 2], ['circle', 8.5, 10, 1.5], ['path', 'm4 17 5-4 3 2.5L16 11l5 5']],
  send: [['path', 'M21 3 10 14M21 3l-7 18-4-7-7-4z']],
  clock: [['circle', 12, 12, 9], ['path', 'M12 7v5l3 2']],
  user: [['circle', 12, 8, 4], ['path', 'M4.5 20.5a7.5 7.5 0 0 1 15 0']],
  users: [['circle', 9, 8, 3.5], ['path', 'M2.5 20a6.5 6.5 0 0 1 13 0M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8']],
  list: [['path', 'M9 6h11M9 12h11M9 18h11'], ['circle', 4.5, 6, 1], ['circle', 4.5, 12, 1], ['circle', 4.5, 18, 1]],
  calendar: [['rect', 4, 5, 16, 15, 2], ['path', 'M4 10h16M8 3v4M16 3v4']],
  flag: [['path', 'M6 21V4M6 5h12l-3 4 3 4H6']],
  medal: [['circle', 12, 15, 5], ['path', 'M9.5 10.5 6.5 3h3.5l2 5 2-5h3.5l-3 7.5']],
  swap: [['path', 'M4 9h15l-4-4M20 15H5l4 4']],
  flame: [['path', 'M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.2 1-3.7 2.2-4.8.3 1.6 1 2.5 1.9 2.8C10.2 8.5 10.5 5.5 12 3z']],
  star: [['path', 'M12 3l2.7 5.9 6.3.7-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.3-.7z']],
  chevron: [['path', 'm9 6 6 6-6 6']],
  play: [['path', 'M8 5.5v13l10.5-6.5z']],
  stop: [['path', 'M7 7h10v10H7z']],
  mic: [['path', 'M12 4a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 12 4zM6 11.5a6 6 0 0 0 12 0M12 17.5V21']],
  speaker: [['path', 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10']],
  speakerOff: [['path', 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 10l4.5 4.5M20.5 10 16 14.5']],
};

/**
 * @param {keyof ICONS} name
 * @param {{label?: string}} [opts] label = ใช้เมื่อไอคอนอยู่ลำพังไม่มีข้อความ (อ่านให้ screen reader)
 * @returns {SVGSVGElement}
 */
export function icon(name, { label } = {}) {
  const parts = ICONS[name];
  if (!parts) throw new Error(`ไม่มีไอคอน "${name}"`);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ico');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  for (const [tag, ...a] of parts) {
    const el = document.createElementNS(SVG_NS, tag);
    const attrs = tag === 'path' ? { d: a[0] }
      : tag === 'circle' ? { cx: a[0], cy: a[1], r: a[2] }
      : { x: a[0], y: a[1], width: a[2], height: a[3], rx: a[4] };
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}
