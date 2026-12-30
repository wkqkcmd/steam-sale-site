// 인기 순위 페이지. 처음 보이는 순위는 scripts/pages.mjs가 미리 만들어 두고, 지역이나 기간을 바꾸면 여기서 다시 그린다
import { decode } from './format.mjs';
import { $, prepare } from './common.js';
import { salesCards } from './chart.js';
import { setupHover } from './hover.js';
import { refresh, setupTabs } from './tabs.js';
import { arrange, setupView } from './view.js';

setupTabs();
const games = new Map();
setupHover((id) => { const g = games.get(id); return g?.lack ? undefined : g; });
const ready = fetch('rank/data.json', { cache: 'no-cache' }).then((res) => { if (!res.ok) throw new Error(`순위 자료: ${res.status}`); return res.json(); }).then(({ rows, extra, covers, weeks }) => {
  for (const [id, name] of Object.entries(extra)) games.set(Number(id), { appid: Number(id), name, lack: '가격 정보 없음', cover: covers[id] });
  for (const row of rows) games.set(row[0], { ...prepare(decode(row)), cover: covers[row[0]] });
  return weeks;
});
const find = (id) => games.get(id);
const lay = (root) => ready.then(() => arrange(find, root)).catch((err) => console.error(err)); // 줄에 쓸 게임 정보를 받은 뒤에 바꾼다

for (const tab of document.querySelectorAll('[data-pick]')) {
  const list = tab.querySelector('.picks');
  let turn = 0;
  const draw = async () => {
    const mine = ++turn;
    const weeks = await ready.catch(() => null);
    if (mine !== turn) return; // 기다리는 사이에 다른 것을 골랐다
    list.innerHTML = weeks ? salesCards(weeks, tab.querySelector('select').value, tab.querySelector('[aria-pressed=true]').value, find) : '<li class="empty">순위를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</li>';
    list.className = 'picks';
    refresh(list);
    if (weeks) arrange(find, tab);
  };
  tab.querySelector('select').addEventListener('change', draw);
  tab.querySelector('.chips').addEventListener('click', ({ target }) => {
    if (!target.value) return;
    for (const b of tab.querySelectorAll('.chips button')) b.setAttribute('aria-pressed', b === target);
    draw();
  });
  // 새로고침하면 브라우저가 전에 고른 기간을 기억해서 목록과 어긋날 수 있다
  tab.querySelector('select').selectedIndex = 0;
}
setupView(() => lay());
lay();
// 연간 판매는 해마다 만들어 둔 것을 바꿔 보여 준다
$('years')?.addEventListener('click', ({ target }) => {
  if (!target.value) return;
  for (const b of $('years').children) b.setAttribute('aria-pressed', b === target);
  for (const s of document.querySelectorAll('[data-year]')) s.hidden = s.dataset.year !== target.value;
});
