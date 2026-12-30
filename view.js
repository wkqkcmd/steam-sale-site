// 게임 목록을 옆으로(큰 그림 카드) 또는 아래로(홈과 같은 줄) 늘어놓는다. 고른 모양은 이 기기에 기억한다 (2026-12-30 사용자 요청)
import { $, item, store } from './common.js';
import { shelfCard } from './shelves.js';
import { refresh } from './tabs.js';

let rows = false;
export const inRows = () => rows;
// 홈은 아래로, 다른 페이지는 옆으로가 기본이라 따로 기억한다
export function setupView(changed, key = 'view', first = 'cards') {
  rows = (store.get(key) ?? first) === 'rows';
  const mark = () => { for (const b of $('view').children) b.setAttribute('aria-pressed', (b.value === 'rows') === rows); };
  $('view').addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    if (!button) return;
    rows = button.value === 'rows';
    store.set(key, button.value);
    mark();
    changed();
  });
  mark();
}
// place(몇 번째): 줄에 쓸 순서 번호, info: shelves.js의 shelfCard에 넘긴다
export function showGames(games, place, info) {
  const list = $('list');
  list.className = rows ? 'list full' : 'picks';
  list.innerHTML = games.map((g, i) => (rows ? item(g, place(g, i), true) : shelfCard(g, info))).join('');
  refresh(list);
}

// 인기 순위, 신작, 어워드는 카드가 미리 만들어져 있다. 아래로 나열할 때 카드를 줄로 바꾸고, 되돌릴 때 쓸 카드를 기억해 둔다
const cards = new WeakMap();
function toRow(li, find) {
  const link = li.querySelector('a');
  if (!link) return li.outerHTML;
  const n = li.querySelector('.n')?.textContent;
  // 접속자 수, 순위 변화, 출시일, 수상. 긍정 비율은 줄에 이미 있어서 뺀다
  const note = [...li.querySelectorAll('.info-line > *, .badge')].filter((el) => !el.textContent.startsWith('긍정')).map((el) => `<span class="left">${el.outerHTML.replace(/ class="badge[^"]*"/, '')}</span>`).join('');
  const game = find(Number(link.dataset.tip));
  if (game && !game.lack) return item(game, n, true, false, note);
  const row = link.cloneNode();
  row.className = 'game';
  const art = li.querySelector('img').cloneNode();
  art.className = 'tall';
  row.innerHTML = `<span class="pic">${art.outerHTML}${n ? `<span class="n">#${n}</span>` : ''}</span><div class="name"><h3>${li.querySelector('h4').innerHTML}</h3></div><div class="cost">${li.querySelector('.cost').innerHTML}</div><div class="side">${note}</div>`;
  return `<li>${row.outerHTML}</li>`;
}
export function arrange(find, root = document) {
  for (const list of root.querySelectorAll('.picks, .list')) {
    if (rows !== list.classList.contains('picks')) continue; // 이미 고른 모양이다
    if (rows) cards.set(list, list.innerHTML);
    list.innerHTML = rows ? [...list.children].map((li) => toRow(li, find)).join('') : cards.get(list);
    list.className = rows ? 'list full' : 'picks';
    refresh(list);
  }
}
