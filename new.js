// 신작 페이지. 처음 보이는 목록은 scripts/pages.mjs가 미리 만들어 두고, 달을 바꾸면 여기서 다시 그린다
import { decode } from './format.mjs';
import { $, prepare } from './common.js';
import { monthCards } from './chart.js';
import { setupHover } from './hover.js';
import { refresh, setupTabs } from './tabs.js';
import { arrange, setupView } from './view.js';

setupTabs();
const games = new Map();
setupHover((id) => { const g = games.get(id); return g?.lack ? undefined : g; });
const ready = fetch('new/data.json', { cache: 'no-cache' }).then((res) => { if (!res.ok) throw new Error(`신작 자료: ${res.status}`); return res.json(); }).then(({ rows, extra, covers, months }) => {
  for (const [id, name] of Object.entries(extra)) games.set(Number(id), { appid: Number(id), name, lack: '가격 정보 없음', cover: covers[id] });
  for (const row of rows) games.set(row[0], { ...prepare(decode(row)), cover: covers[row[0]] });
  return months;
});
const find = (id) => games.get(id);
const lay = (root) => ready.then(() => arrange(find, root)).catch((err) => console.error(err)); // 줄에 쓸 게임 정보를 받은 뒤에 바꾼다
setupView(() => lay());
lay();

const select = $('month');
select.selectedIndex = 0; // 새로고침하면 브라우저가 전에 고른 달을 기억해서 목록과 어긋날 수 있다
select.addEventListener('change', async () => {
  const { value } = select;
  const months = await ready.catch(() => null);
  if (value !== select.value) return; // 기다리는 사이에 다른 달을 골랐다
  $('month-list').innerHTML = months ? monthCards(months[value], find) : '<p class="empty">목록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p>';
  refresh($('month-list'));
  if (months) arrange(find, $('month-list'));
});
