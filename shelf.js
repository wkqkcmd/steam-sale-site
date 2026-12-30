// 세일 특가, 찜 목록 페이지. 첫 화면은 scripts/pages.mjs가 미리 만들어 두고, 고르는 대로 여기서 다시 그린다
import { decode } from './format.mjs';
import { $, favs, load, num, pageButtons, prepare, setupFavs, setupTheme, showFavCount } from './common.js';
import { setupHover } from './hover.js';
import { SHELVES, SIZE } from './shelves.js';
import { refresh } from './tabs.js';
import { setupView, showGames } from './view.js';

const kind = document.querySelector('[data-shelf]').dataset.shelf;
const tabs = SHELVES[kind];
const buttons = [...$('tabs').children];
let games = null; // 모두 받기 전에는 미리 만들어 둔 첫 화면을 그대로 둔다
let lists = {};
let failed = false;
let state = {};

// 고른 것은 주소에 적어 둔다. 새로고침하거나 주소를 보내도 같은 화면이 열린다
function readHash() {
  const query = new URLSearchParams(location.hash.slice(1));
  const tab = buttons.some((b) => b.value === query.get('tab')) ? query.get('tab') : buttons[0].value;
  const { options } = tabs[tab];
  state = { tab, option: options?.find(([v]) => v === Number(query.get('option')))?.[0] ?? options?.[0][0], genre: query.get('genre') ?? '', page: Math.max(1, Number(query.get('page')) || 1) };
}
function writeHash() {
  const { options } = tabs[state.tab];
  const query = new URLSearchParams();
  if (state.tab !== buttons[0].value) query.set('tab', state.tab);
  if (options && state.option !== options[0][0]) query.set('option', state.option);
  if (state.genre) query.set('genre', state.genre);
  if (state.page > 1) query.set('page', state.page);
  history.replaceState(null, '', `${location.pathname}${query.size ? `#${query}` : ''}`);
}
const fits = (g) => !state.genre || g.genres.includes(state.genre);

function draw() {
  const { note, pick, info, options } = tabs[state.tab];
  for (const b of buttons) b.setAttribute('aria-pressed', b.value === state.tab);
  $('note').textContent = note;
  $('options').hidden = !options;
  $('options').innerHTML = (options ?? []).map(([value, name]) => `<button type="button" value="${value}" aria-pressed="${value === state.option}">${name}</button>`).join('');
  if ($('genre')) $('genre').value = state.genre;
  if (!games) {
    $('count').textContent = failed ? '게임 정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.' : '불러오는 중이에요';
    return;
  }
  const pool = kind === 'fav' ? games.filter((g) => favs.has(g.appid)) : games;
  const found = pick(pool.filter(fits), state.option, lists);
  const last = Math.max(1, Math.ceil(found.length / SIZE));
  state.page = Math.min(state.page, last);
  const start = (state.page - 1) * SIZE;
  $('count').textContent = `게임 ${num(found.length)}개`;
  showGames(found.slice(start, start + SIZE), (g, i) => start + i + 1, info);
  $('empty').hidden = found.length > 0;
  $('empty').textContent = kind === 'fav' && !pool.length ? '아직 찜한 게임이 없어요. 게임 그림의 ♡를 눌러 보세요.' : kind === 'fav' ? '찜한 게임 중에 지금 할인하는 게임이 없어요.' : '조건에 맞는 게임이 없어요.';
  $('pages').hidden = last < 2;
  $('pages').innerHTML = last < 2 ? '' : pageButtons(state.page, last);
}
const change = (next) => { state = { ...state, page: 1, ...next }; writeHash(); draw(); };

setupTheme();
setupFavs(() => { showFavCount(); if (kind === 'fav') draw(); });
showFavCount();
refresh();
setupView(draw);
$('tabs').addEventListener('click', ({ target }) => target.value && change({ tab: target.value, option: tabs[target.value].options?.[0][0] }));
$('options').addEventListener('click', ({ target }) => target.value && change({ option: Number(target.value) }));
$('genre')?.addEventListener('change', ({ target }) => change({ genre: target.value }));
$('pages').addEventListener('click', ({ target }) => {
  if (!target.value) return;
  change({ page: Number(target.value) });
  $('list').querySelector('a')?.focus({ preventScroll: true });
  $('count').scrollIntoView();
});
addEventListener('hashchange', () => { readHash(); draw(); });
readHash();
if (location.hash || kind === 'fav') draw(); // 미리 만든 화면과 다르면 바로 바꿔 둔다

const quiet = (name, fallback) => load(name).catch((err) => { console.error(err); return fallback; });
Promise.all([load('games'), quiet('names', {}), quiet('covers', {}), quiet('lists', {})]).then(([data, names, covers, more]) => {
  lists = more;
  games = data.games.map((row) => ({ ...prepare(decode(row)), name: names[row[0]]?.[0] ?? row[1], cover: covers[row[0]] }));
  const byId = new Map(games.map((g) => [g.appid, g]));
  setupHover((id) => byId.get(id));
}).catch((err) => { console.error(err); failed = true; }).then(draw);
