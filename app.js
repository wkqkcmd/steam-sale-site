import { SORTS, TOP_PRICE, makeGauge, plain, priceOk, setupFilters } from './filters.js';
import { decode } from './format.mjs';
import { $, NOT_FOUND, cash, date, dday, daysLeft, esc, hour, icon, image, item, korea, link, load, locked, now, num, page, pageButtons, prepare, setupFavs, setupTheme, showFavCount, updatedText, won } from './common.js';
import { showLocked, showTracker } from './detail.js';
import { setupHover } from './hover.js';
import { setupSearch } from './search.js';
import { feel } from './shelves.js';
import { inRows, setupView, showGames } from './view.js';

const pageSize = () => (inRows() ? 20 : 24); // 한 쪽에 보여 줄 게임 수. 옆으로 나열하면 한 줄에 4개씩 여섯 줄
let covers = null; // 세로 그림 주소
let filters = null; // 전체 목록의 고르기
let pageNo = 1; // 전체 목록에서 보고 있는 쪽
let games = [];
let seasons = [];
let ranking = []; // 접속자 순위
let cards = {};   // 인기 게임의 세로 표지와 개발사
let topSort = 'players';
let places = new Map();
let names = {}; // 스팀에 영어 이름만 있는 게임의 한글 이름

const toGame = (row) => {
  const game = prepare(decode(row));
  // 한글 이름과 줄임말로도 찾게 띄어쓰기로 이어 붙인다 (plain은 띄어쓰기를 없애므로 섞이지 않는다)
  return { ...game, key: [game.name, ...(names[game.appid] ?? [])].map(plain).join(' '), ...places.get(game.appid) };
};

/* ---------- 게임 목록 ---------- */

const TOPS = { players: '동시 접속순', discount: '최고 할인율', score: '살 만한 순', rated: '평가순' };
let topPrice = [0, TOP_PRICE];

function drawTop() {
  const all = topPrice[0] === 0 && topPrice[1] === TOP_PRICE;
  const pool = games.filter((g) => priceOk(g.price, topPrice));
  const rule = SORTS[topSort][1];
  $('top-list').innerHTML = pool.sort((a, b) => rule(a, b) || 0).slice(0, 5).map((g, i) => item(g, all && topSort === 'players' && g.place ? g.place : i + 1)).join('') || '<li class="empty">이 가격에 맞는 게임이 없어요.</li>';
  if (all && topSort === 'players' && ranking.length) {
    const known = new Map(games.map((g) => [g.appid, g]));
    $('top-list').innerHTML = ranking.slice(0, 5).map((g, i) => (known.has(g.appid) ? item(known.get(g.appid), i + 1) : locked(g, i, cards[g.appid]?.[0]))).join('');
  }
  for (const b of $('top-sorts').children) b.setAttribute('aria-pressed', b.value === topSort);
}

function drawPages(last) {
  $('pages').hidden = last < 2;
  $('pages').innerHTML = last < 2 ? '' : pageButtons(pageNo, last);
}

function draw() {
  const { state, sort } = filters;
  const shown = filters.run(games);
  $('scope').textContent = state.text ? `"${$('search').value.trim()}" 검색 결과예요. 전체를 보려면 선택 초기화를 누르세요.` : '';
  $('scope').hidden = !$('scope').textContent;
  $('about').textContent = `리뷰가 100개 이상이거나 인기 있는 게임 ${num(games.length)}개에서 찾고 있어요.`;
  $('count').textContent = `게임 ${num(shown.length)}개 (할인 중 ${num(shown.filter((g) => g.sale).length)}개)`;
  // 찜을 풀어 목록이 줄면 마지막 쪽으로 맞춘다
  const last = Math.max(1, Math.ceil(shown.length / pageSize()));
  pageNo = Math.min(pageNo, last);
  const start = (pageNo - 1) * pageSize();
  showGames(shown.slice(start, start + pageSize()).map((g) => ({ ...g, cover: covers?.[g.appid] })), (g, i) => (sort === 'players' && g.place ? g.place : start + i + 1), feel);
  drawPages(last);
  $('empty').hidden = shown.length > 0;
  $('empty').textContent = state.text ? NOT_FOUND : '조건에 맞는 게임이 없어요. 체크를 하나 풀어 보세요.';
}

const pick = (game) => showTracker($('tracker'), game, seasons, cards[game.appid]);

function setup() {
  $('top-sorts').innerHTML = Object.entries(TOPS).map(([value, label]) => `<button type="button" value="${value}">${label}</button>`).join('');
  makeGauge($('top-prices'), (range) => { topPrice = range; drawTop(); });
  $('top-sorts').addEventListener('click', ({ target }) => { if (target.value) { topSort = target.value; drawTop(); } });
  const change = (job) => { job(); pageNo = 1; draw(); };
  const clear = () => { filters.set({}); $('search').value = ''; };

  // 세로 그림은 옆으로 나열할 때만 받는다
  const changeView = async () => { pageNo = 1; draw(); if (!inRows() && !covers) { covers = await load('covers').catch(() => ({})); draw(); } };
  setupView(changeView, 'view-home', 'rows');
  if (!inRows()) load('covers').catch(() => ({})).then((list) => { covers = list; if (games.length) draw(); });
  filters = setupFilters(() => change(() => {}));
  $('reset').addEventListener('click', () => change(clear));
  // 이름이 그 글자로 시작하는 게임, 그다음 인기 있는 게임부터
  const match = (text) => {
    const key = plain(text);
    if (!key) return [];
    const starts = (g) => ` ${g.key}`.includes(` ${key}`);
    return games.filter((g) => g.key.includes(key)).sort((a, b) => starts(b) - starts(a) || SORTS.popular[1](a, b) || 0);
  };
  setupSearch(match, (text) => {
    change(() => filters.set({ text: plain(text) }));
    $('board').scrollIntoView();
  });
  $('pages').addEventListener('click', ({ target }) => {
    if (!target.value) return;
    pageNo = Number(target.value);
    draw();
    $('list').querySelector('a')?.focus({ preventScroll: true });
    $('count').scrollIntoView();
  });
  // 다른 메뉴는 저마다 페이지가 있다. 홈은 처음 모습으로 되돌린다
  document.querySelector('nav button').addEventListener('click', () => { change(() => { clear(); filters.sort = 'popular'; }); scrollTo(0, 0); });
  // 위쪽 카드에서 게임을 누르면 가격 추이 카드에 보여 준다
  document.querySelector('.split').addEventListener('click', (e) => {
    const target = e.target.closest?.('a[data-id]');
    if (!target || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const same = (g) => g.appid === Number(target.dataset.id);
    const game = games.find(same);
    const other = game ? null : ranking.find(same); // 순위에는 있지만 살 수 없는 게임
    if (!game && !other) return;
    e.preventDefault();
    if (game) pick(game); else showLocked($('tracker'), other, cards[other.appid]);
    $('panel').scrollIntoView({ block: 'nearest' });
  });
  setupFavs(showFavCount);
}

/* ---------- 위쪽 요약, 신작, 순위, 일정 ---------- */
const open = (game, inner, attrs = '') => (games.some((g) => g.appid === game.appid) ? `<a ${attrs} href="${page(game)}" data-id="${game.appid}" data-tip="${game.appid}">${inner}</a>` : link(game, inner, `${attrs} data-tip="${game.appid}"`));

function drawOnline(online) {
  if (!online) return;
  $('online').innerHTML = `<svg viewBox="0 0 20 14" aria-hidden="true"><path d="M1 8h4l3-6 4 11 3-7 1 2h3"/></svg>스팀 동접: ${num(online.now)}명`;
  $('online').hidden = false;
}

// 할인이 시작하는 달로 계절을 고른다. 그림은 images/ 폴더에 있다
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
const seasonOf = (time) => SEASONS[Math.floor(((korea(time).getUTCMonth() + 1) % 12) / 3)];

function drawSeason() {
  const live = seasons.find((s) => Date.parse(s.start) <= now && now < Date.parse(s.end));
  const next = seasons.filter((s) => Date.parse(s.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const season = live ?? next;
  // 많이 하는 게임 중 할인 중인 것부터. 할인하는 게임이 하나도 없으면 많이 하는 게임을 보여 준다
  const hot = games.filter((g) => !g.bad && !g.few && (g.place || g.popular)).sort((a, b) => (a.place ?? 1e6 + a.popular) - (b.place ?? 1e6 + b.popular));
  const sales = hot.filter((g) => g.sale);
  const picks = (sales.length ? sales : hot).slice(0, 4);
  if (picks.length) pick(picks[0]);
  const name = seasonOf(season ? season.start : now);
  $('scene').src = `images/${name}.webp`;
  $('season-title').innerHTML = season
    ? `스팀 ${esc(season.name)} ${live ? '진행 중!' : '예정'} ${icon(name)} <small>(${live ? '종료' : '시작'}까지 <span id="clock"></span>)</small>`
    : `오늘의 스팀 ${sales.length ? '할인' : '인기 게임'} ${icon(name)}`;
  $('season-games').innerHTML = '<b class="hot">HOT</b>' + picks.map((g) => open(g, `${image(g)}<span class="hide">${esc(g.name)}</span><p>${g.sale ? `<b class="off">-${g.discount}%</b>` : ''}${won(g)}</p>`)).join('');
  $('season').hidden = false;
  if (!season) return;
  const goal = Date.parse(live ? season.end : season.start);
  const two = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const left = Math.max(0, Math.floor((goal - Date.now()) / 1000));
    $('clock').textContent = `${Math.floor(left / 86400)}일 ${two(Math.floor(left / 3600) % 24)}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`;
  };
  tick();
  setInterval(tick, 1000);
}

function drawSeasons(all) {
  const list = all.filter((s) => Date.parse(s.end) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const live = list.find((s) => Date.parse(s.start) <= now);
  const next = list.find((s) => Date.parse(s.start) > now);
  const wait = next && daysLeft(next.start);
  $('next').textContent = (!next ? '다음 일정은 아직 발표되지 않았어요.' : live ? `이번에 놓치면 다음 대형 할인은 ${wait}일 뒤예요.` : `다음 대형 할인까지 ${wait}일 남았어요.`) + ' 날짜는 한국 시간 기준입니다.';
  const thisYear = korea(now).getUTCFullYear();
  $('seasons').innerHTML = list.map((s) => {
    const [start, end] = [Date.parse(s.start), Date.parse(s.end)];
    const year = korea(start).getUTCFullYear();
    const done = Math.round(((now - start) / (end - start)) * 100);
    return `<li${s === live ? ' class="live"' : ''}><div><h3>${esc(s.name)}${s === live ? ' (진행 중)' : ''}</h3><p class="sub">${year === thisYear ? '' : year + '년 '}${date(start)}부터 ${date(end)}까지</p></div>
      <p class="dday">${dday(s === live ? end : start)}</p>${s === live ? `<div class="bar" role="img" aria-label="할인 기간의 ${done}% 지남"><div style="width:${done}%"></div></div>` : ''}</li>`;
  }).join('');
}

function drawNew({ released, coming }) {
  const price = (g) => (g.free ? '무료' : g.price != null ? cash(g.price) : '가격 미정');
  const good = released.filter((g) => g.positive >= 70 && g.reviews >= 50).sort((a, b) => b.reviews - a.reviews).slice(0, 2);
  const soon = coming.filter((g) => Date.parse(g.released) > now).slice(0, 1);
  const card = (g, when, info) => open(g, `${image(g)}<div><h3>${esc(g.name)}</h3><p>${info}</p><p class="dim">${when}</p></div>`);
  $('fresh').innerHTML = good.map((g) => card(g, `${date(g.released)} 출시`, `<strong>${price(g)}</strong> <span class="green">${g.positive}% 긍정</span>`)).join('')
    + soon.map((g) => card(g, `${date(g.released)} 출시 예정`, g.korean ? '한국어 지원' : '한국어 없음')).join('');
}

/* ---------- 시작 ---------- */
async function main() {
  setupTheme();
  setup();
  showFavCount();
  // 게임 목록만 꼭 필요하고, 나머지는 실패해도 화면을 보여 준다
  const quiet = (name, fallback) => load(name).catch((err) => { console.error(err); return fallback; });
  const [data, ranks, sales, latest, extra, korean] = await Promise.all([load('games'), quiet('ranking', { games: [] }), quiet('sales', []), quiet('new', { released: [], coming: [] }), quiet('cards', {}), quiet('names', {})]);
  names = korean;
  seasons = sales;
  ranking = ranks.games;
  cards = extra;
  places = new Map(ranking.map((g, i) => [g.appid, { place: i + 1, peak: g.peak }]));
  games = data.games.map((row) => toGame(row));
  $('updated').textContent = updatedText(data.updated);
  drawOnline(ranks.online);
  if (ranks.updated) $('top-time').textContent = `(${date(ranks.updated)} ${hour(ranks.updated)} 기준)`;
  drawSeason();
  drawTop();
  drawNew(latest);
  drawSeasons(seasons);
  draw();
  // 출시 예정 게임은 전체 목록에 없어서 신작 정보에서 찾는다
  setupHover((id) => games.find((g) => g.appid === id) ?? [...latest.released, ...latest.coming].find((g) => g.appid === id));
}
main().catch((err) => { console.error(err); $('count').textContent = '게임 정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'; });
