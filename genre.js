// 장르별 찾기 페이지. 고르기는 홈과 같은 filters.js를 쓰고, 결과를 큰 그림 카드로 보여 준다
import { decode } from './format.mjs';
import { $, load, num, pageButtons, prepare, setupFavs, setupTheme, showFavCount } from './common.js';
import { SORTS, TOP_PRICE, setupFilters } from './filters.js';
import { setupHover } from './hover.js';
import { SIZE, feel } from './shelves.js';
import { refresh } from './tabs.js';
import { setupView, showGames } from './view.js';

let games = null; // 모두 받기 전에는 미리 만들어 둔 첫 화면을 그대로 둔다
let pageNo = 1;
const LISTS = ['who', 'genre', 'online', 'korean'];

// 고른 것은 주소에 적어 둔다. 새로고침하거나 주소를 보내도 같은 화면이 열린다. 예: genre/#genre=공포
function readHash() {
  const query = new URLSearchParams(location.hash.slice(1));
  const picked = Object.fromEntries(LISTS.map((key) => [key, (query.get(key) ?? '').split(',').filter((name) => [...document.querySelectorAll(`input[data-key=${key}]`)].some((el) => el.value === name))]));
  const price = (query.get('price') ?? '').split('-').map(Number);
  filters.set({ ...picked, ...(price.length === 2 && price[0] <= price[1] && { price }) }, SORTS[query.get('sort')] ? query.get('sort') : 'popular');
  pageNo = Math.max(1, Math.floor(Number(query.get('page'))) || 1);
}
function writeHash() {
  const { state, sort } = filters;
  const query = new URLSearchParams();
  for (const key of LISTS) if (state[key].length) query.set(key, state[key]);
  if (!everyPrice()) query.set('price', state.price.join('-'));
  if (sort !== 'popular') query.set('sort', sort);
  if (pageNo > 1) query.set('page', pageNo);
  history.replaceState(null, '', `${location.pathname}${query.size ? `#${query}` : ''}`);
}
const everyPrice = () => filters.state.price[0] === 0 && filters.state.price[1] === TOP_PRICE;

function draw() {
  if (!games) return;
  const shown = filters.run(games);
  const last = Math.max(1, Math.ceil(shown.length / SIZE));
  pageNo = Math.min(pageNo, last);
  const start = (pageNo - 1) * SIZE;
  $('count').textContent = `게임 ${num(shown.length)}개 (할인 중 ${num(shown.filter((g) => g.sale).length)}개)`;
  showGames(shown.slice(start, start + SIZE), (g, i) => start + i + 1, feel);
  $('empty').hidden = shown.length > 0;
  $('pages').hidden = last < 2;
  $('pages').innerHTML = last < 2 ? '' : pageButtons(pageNo, last);
}
const change = (page = 1) => { pageNo = page; writeHash(); draw(); };

setupTheme();
setupFavs(showFavCount);
showFavCount();
refresh();
const filters = setupFilters(() => change());
filters.run([]); // 숫자는 게임을 받은 뒤에 채운다
setupView(draw);
$('reset').addEventListener('click', () => { filters.set({}, 'popular'); change(); });
$('pages').addEventListener('click', ({ target }) => {
  if (!target.value) return;
  change(Number(target.value));
  $('list').querySelector('a')?.focus({ preventScroll: true });
  $('count').scrollIntoView();
});
addEventListener('hashchange', () => { readHash(); draw(); });
readHash();

const quiet = (name, fallback) => load(name).catch((err) => { console.error(err); return fallback; });
Promise.all([load('games'), quiet('names', {}), quiet('covers', {}), quiet('ranking', { games: [] })]).then(([data, names, covers, ranks]) => {
  const places = new Map(ranks.games.map((g, i) => [g.appid, i + 1]));
  games = data.games.map((row) => ({ ...prepare(decode(row)), name: names[row[0]]?.[0] ?? row[1], cover: covers[row[0]], place: places.get(row[0]) }));
  const byId = new Map(games.map((g) => [g.appid, g]));
  setupHover((id) => byId.get(id));
  draw();
}).catch((err) => { console.error(err); $('count').textContent = '게임 정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'; });
