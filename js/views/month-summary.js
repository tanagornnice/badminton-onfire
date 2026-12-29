// แถวพับ "สรุปประจำเดือน" ในหน้าจัดการก๊วน — โหลดเมื่อกดเปิด (getDocs ครั้งเดียว ไม่ฟังสด)
import { errorText } from '../error-text.js';
import { db, collection, getDocs } from '../firebase.js';
import { inGroup } from '../groups.js';
import { h, render, toast, copyText } from '../dom.js';
import { icon } from '../icons.js';
import { monthKey, monthLabel, monthFacts, formatMonthSummary } from '../month-summary.js';
import { drawMonthImage } from '../month-image.js';
import { imageMaker } from './image-maker.js';
import { foldRow } from './page.js';
import { shareLineButton, showTextDialog } from './announce.js';

const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

async function loadMonth(gid, month, groupName) {
  const [sessions, members] = await Promise.all([getDocs(collection(db, 'sessions')), getDocs(collection(db, 'members'))]);
  const closed = docsOf(sessions).filter(inGroup(gid))
    .filter((s) => s.status === 'closed' && String(s.date).startsWith(month));
  const rounds = await Promise.all(closed.map(async (session) => {
    const [entries, games] = await Promise.all(['entries', 'games'].map((c) => getDocs(collection(db, 'sessions', session.id, c))));
    return { session, entries: docsOf(entries), games: docsOf(games) };
  }));
  const byId = new Map(docsOf(members).map((m) => [m.id, m]));
  const names = new Map([...byId].map(([id, m]) => [id, m.name]));
  const opts = { groupName, month, rounds, names };
  return { text: formatMonthSummary(opts), facts: monthFacts(opts), members: byId };
}

/** @param {() => string} groupNameOf ชื่อก๊วนล่าสุด */
export function monthSummaryRow(gid, groupNameOf) {
  const body = h('div', { class: 'stack' });
  let back = 0;
  let turn = 0;   // กดสลับเดือนเร็ว ๆ → แสดงเฉพาะผลของเดือนล่าสุดที่เลือก

  const pick = (value, label) => h('button', {
    class: `seg-item${back === value ? ' on' : ''}`, type: 'button', 'aria-pressed': String(back === value),
    onclick: () => { back = value; load(); },
  }, label);
  const show = (...content) => render(body,
    h('div', { class: 'seg', style: 'margin:0', role: 'group', 'aria-label': 'เดือนของสรุป' }, pick(0, 'เดือนนี้'), pick(-1, 'เดือนก่อน')),
    ...content);

  async function load() {
    const mine = ++turn;
    const month = monthKey(todayBangkok(), back);
    show(h('p', { class: 'muted small' }, 'กำลังโหลด…'));
    let text, facts, members;
    try { ({ text, facts, members } = await loadMonth(gid, month, groupNameOf())); } catch (err) {
      console.error(err);
      if (mine === turn) show(h('p', { class: 'error' }, 'โหลดไม่สำเร็จ: ' + errorText(err)));
      return;
    }
    if (mine !== turn) return;
    if (!text) return show(h('p', { class: 'muted' }, `ยังไม่มีรอบที่ปิดแล้วในเดือน ${monthLabel(month)}`));
    const image = imageMaker({ label: 'ทำเป็นรูป', make: async () => ({ img: await drawMonthImage(facts, members), alt: text }) });
    show(
      h('p', { class: 'summary-text' }, text),
      h('div', { class: 'row' },
        shareLineButton(() => text),
        h('button', {
          class: 'btn small secondary', type: 'button',
          onclick: async () => {
            if (await copyText(text)) toast('คัดลอกสรุปแล้ว วางในกลุ่ม LINE ได้เลย');
            else showTextDialog(text);
          },
        }, [icon('copy'), 'คัดลอก']),
        image.btn),
      image.out);
  }

  const row = foldRow('calendar', 'สรุปประจำเดือน', 'ส่งเข้ากลุ่ม LINE', body);
  row.details.addEventListener('toggle', () => { if (row.details.open) load(); });
  return row;
}
