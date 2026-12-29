import { GENRE_NAMES, decode } from './format.mjs';
import { $, cash, date, dday, daysLeft, esc, favs, heart, hour, image, korea, link, load, mood, now, num, page, prepare, setupFavs, setupTheme, won } from './common.js';
import { showLocked, showTracker } from './detail.js';
import { setupHover } from './hover.js';
import { setupSearch } from './search.js';

const PAGE = 20; // 한 쪽에 보여 줄 게임 수
/* ---------- 정렬과 필터 ---------- */
const PRICES = { all: ['전체', Infinity], free: ['무료', 0], w1: ['1만원 이하', 10000], w2: ['2만원 이하', 20000] };
// 할인 중인 게임이 항상 먼저
const byScore = (a, b) => b.sale - a.sale || b.score - a.score || b.reviews - a.reviews;
const endTime = (game) => (game.ends ? Date.parse(game.ends) : Infinity);
const SORTS = {
  popular: ['인기순', (a, b) => (a.popular || Infinity) - (b.popular || Infinity) || b.reviews - a.reviews],
  discount: ['할인율순', (a, b) => b.discount - a.discount || byScore(a, b)],
  players: ['접속자순', (a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || (a.popular || Infinity) - (b.popular || Infinity) || b.reviews - a.reviews],
  rated: ['평점순', (a, b) => b.rated - a.rated],
  score: ['살 만한 순', byScore],
  ends: ['마감 임박순', (a, b) => (endTime(a) === endTime(b) ? byScore(a, b) : endTime(a) - endTime(b))],
};
// Infinity - Infinity는 NaN이라 비교가 깨지므로 0으로 바꾼다
const compare = (a, b) => SORTS[sort][1](a, b) || 0;
const BOXES = [
  ['who', 'box-who', ['혼자', '협동', '대전']],
  ['genre', 'box-genre', GENRE_NAMES],
  ['online', 'box-etc', ['온라인']],
  ['korean', 'box-etc', ['한국어 지원']],
];
const fresh = () => ({ price: 'all', who: [], genre: [], online: [], korean: [], fav: false, text: '' });
const plain = (text) => text.toLowerCase().replace(/[\s:'’™®©_-]/g, '');
let state = fresh();
let sort = 'popular';
let pageNo = 1; // 전체 목록에서 보고 있는 쪽
let games = [];
let seasons = [];
let ranking = []; // 접속자 순위
let cards = {};   // 인기 게임의 세로 표지와 개발사
let topSort = 'players';
let places = new Map();

const any = (wanted, own) => !wanted.length || wanted.some((t) => own.includes(t));
function whoOk(st, game) {
  if (!st.online.length) return any(st.who, game.who);
  if (!st.who.length) return game.online.length > 0;
  // 협동 + 온라인은 "온라인 협동"이 되는 게임만
  return st.who.some((t) => (t === '혼자' ? game.who.includes(t) && game.online.length > 0 : game.online.includes(t)));
}
// 체크박스와 상관없는 조건을 먼저 걸러 두고, 체크박스 숫자를 셀 때 다시 쓴다
const base = () => games.filter((g) => (!state.fav || favs.has(g.appid)) && g.price <= PRICES[state.price][1] && (!state.text || g.key.includes(state.text)));
const boxOk = (st, g) => whoOk(st, g) && any(st.genre, g.genres) && (!st.korean.length || g.korean);

const toGame = (row) => {
  const game = prepare(decode(row));
  return { ...game, key: plain(game.name), ...places.get(game.appid) };
};

/* ---------- 게임 목록 ---------- */
// 위쪽 TOP 5와 아래 전체 목록이 같은 줄 모양을 쓴다
function item(game, n, full) {
  const crowd = game.peak ? `최고 ${num(game.peak)}명 동시접속` : `긍정 ${game.positive}% · 리뷰 ${num(game.reviews)}개`;
  const about = full ? [game.few ? game.rating : `긍정 ${game.positive}% · 리뷰 ${num(game.reviews)}개`, game.popular && game.popular <= 1000 && `인기 ${num(game.popular)}위`, game.genres.slice(0, 3).join(', '), game.korean ? '한국어' : '한국어 없음'].filter(Boolean).join(' · ') : crowd;
  const feel = `<span class="${game.few ? 'dim' : game.positive >= 70 ? 'green' : game.positive < 40 ? 'red' : 'orange'}">${mood(game)}${game.few ? '' : ` (${game.positive}%)`}</span>`;
  const side = game.sale ? `${game.good ? '<span class="gold">지금 사기 좋아요</span>' : feel}<span class="left${game.urgent ? ' red' : ''}">${game.ends ? dday(game.ends) : '마감 미정'}</span>` : feel;
  return `<li><a class="game" href="${page(game)}" data-tip="${game.appid}" ${full ? '' : `data-id="${game.appid}"`}><span class="pic">${image(game)}<span class="n">#${n}</span></span>
    <div class="name"><h3>${esc(game.name)}</h3><p>${about}</p></div>
    <div class="cost">${game.sale ? `<span class="off">-${game.discount}%</span>` : ''}<strong>${won(game)}</strong>${full && game.sale ? `<s>${cash(game.base)}</s>` : ''}</div>
    <div class="side">${side}</div></a>${full ? heart(game) : ''}</li>`;
}

const TOPS = { players: '접속자순', discount: '최고 할인율', score: '살 만한 순', rated: '평가순', w1: '1만원 이하' };
// 순위에는 있지만 아직 살 수 없는 게임(비공개 시험 중 등)도 자리를 비우지 않고 보여 준다
const locked = (g, i) => `<li>${link(g, `<span class="pic">${image({ image: cards[g.appid]?.[0] })}<span class="n">#${i + 1}</span></span><div class="name"><h3>${esc(g.name)}</h3><p>최고 ${num(g.peak)}명 동시접속</p></div><div class="cost"><strong>가격 정보 없음</strong></div><div class="side"></div>`, `class="game" data-id="${g.appid}"`)}</li>`;

function drawTop() {
  const pool = topSort === 'w1' ? games.filter((g) => !g.free && g.price <= 10000) : [...games];
  const rule = SORTS[topSort === 'w1' ? 'popular' : topSort][1];
  $('top-list').innerHTML = pool.sort((a, b) => rule(a, b) || 0).slice(0, 5).map((g, i) => item(g, topSort === 'players' && g.place ? g.place : i + 1)).join('');
  if (topSort === 'players' && ranking.length) {
    const known = new Map(games.map((g) => [g.appid, g]));
    $('top-list').innerHTML = ranking.slice(0, 5).map((g, i) => (known.has(g.appid) ? item(known.get(g.appid), i + 1) : locked(g, i))).join('');
  }
  for (const b of $('top-sorts').children) b.setAttribute('aria-pressed', b.value === topSort);
}

// 처음, 끝, 지금 쪽의 앞뒤만 보여 주고 사이는 …로 줄인다
function drawPages(last) {
  const from = Math.max(2, Math.min(pageNo - 1, last - 3));
  const to = Math.min(last - 1, Math.max(pageNo + 1, 5));
  const button = (n, label = num(n), attrs = `aria-label="${num(n)}쪽"`) => `<button type="button" value="${n}" ${attrs}${n === pageNo ? ' aria-current="page"' : ''}>${label}</button>`;
  const step = (n, label, name) => `<button type="button" value="${n}" aria-label="${name}"${n < 1 || n > last ? ' disabled' : ''}>${label}</button>`;
  const middle = [];
  for (let n = from; n <= to; n++) middle.push(button(n));
  $('pages').hidden = last < 2;
  $('pages').innerHTML = last < 2 ? '' : [step(pageNo - 1, '‹', '이전 쪽'), button(1), from > 2 ? '<span>…</span>' : '', ...middle, to < last - 1 ? '<span>…</span>' : '', button(last), step(pageNo + 1, '›', '다음 쪽')].join('');
}

function draw() {
  const pool = base();
  const shown = pool.filter((g) => boxOk(state, g)).sort(compare);
  for (const input of document.querySelectorAll('input[data-key]')) {
    const { key } = input.dataset;
    input.checked = state[key].includes(input.value);
    const st = { ...state, [key]: [input.value] };
    input.parentElement.querySelector('small').textContent = num(pool.reduce((n, g) => n + boxOk(st, g), 0));
  }
  for (const b of $('prices').children) b.setAttribute('aria-pressed', b.value === state.price);
  for (const b of $('sorts').children) b.setAttribute('aria-pressed', b.value === sort);
  $('scope').textContent = state.text ? `"${$('search').value.trim()}" 검색 결과예요. 전체를 보려면 선택 초기화를 누르세요.` : state.fav ? '이 기기에 찜해 둔 게임이에요.' : `리뷰가 100개 이상이거나 인기 있는 게임 ${num(games.length)}개에서 찾고 있어요.`;
  $('count').textContent = `게임 ${num(shown.length)}개 (할인 중 ${num(shown.filter((g) => g.sale).length)}개)`;
  // 찜을 풀어 목록이 줄면 마지막 쪽으로 맞춘다
  const last = Math.max(1, Math.ceil(shown.length / PAGE));
  pageNo = Math.min(pageNo, last);
  const start = (pageNo - 1) * PAGE;
  $('list').innerHTML = shown.slice(start, start + PAGE).map((g, i) => item(g, sort === 'players' && g.place ? g.place : start + i + 1, true)).join('');
  drawPages(last);
  $('empty').hidden = shown.length > 0;
  $('empty').textContent = state.fav && !favs.size ? '아직 찜한 게임이 없어요. 게임 옆의 ♡를 눌러 보세요.'
    : state.text ? '찾는 게임이 없어요. 영어 이름으로도 검색해 보세요. 리뷰가 100개보다 적은 게임은 나오지 않아요.' : '조건에 맞는 게임이 없어요. 체크를 하나 풀어 보세요.';
  $('fav-count').textContent = favs.size || '';
}

const pick = (game) => showTracker($('tracker'), game, seasons, cards[game.appid]);

function setup() {
  for (const [key, id, labels] of BOXES) {
    $(id).insertAdjacentHTML('beforeend', labels.map((label) => `<label><input type="checkbox" data-key="${key}" value="${label}">${label} <small></small></label>`).join(''));
  }
  const buttons = (options) => Object.entries(options).map(([value, [label]]) => `<button type="button" value="${value}">${label}</button>`).join('');
  $('prices').innerHTML = buttons(PRICES);
  $('sorts').innerHTML = buttons(SORTS);
  $('top-sorts').innerHTML = Object.entries(TOPS).map(([value, label]) => `<button type="button" value="${value}">${label}</button>`).join('');
  $('top-sorts').addEventListener('click', ({ target }) => { if (target.value) { topSort = target.value; drawTop(); } });
  const change = (job) => { job(); pageNo = 1; draw(); };
  const clear = () => { state = fresh(); $('search').value = ''; };

  document.querySelector('.filters').addEventListener('change', ({ target }) => {
    change(() => {
      const list = state[target.dataset.key];
      state[target.dataset.key] = target.checked ? [...list, target.value] : list.filter((t) => t !== target.value);
    });
  });
  $('prices').addEventListener('click', ({ target }) => target.value && change(() => { state.price = target.value; }));
  $('sorts').addEventListener('click', ({ target }) => target.value && change(() => { sort = target.value; }));
  $('reset').addEventListener('click', () => change(clear));
  // 이름이 그 글자로 시작하는 게임, 그다음 인기 있는 게임부터
  const match = (text) => {
    const key = plain(text);
    if (!key) return [];
    return games.filter((g) => g.key.includes(key)).sort((a, b) => b.key.startsWith(key) - a.key.startsWith(key) || SORTS.popular[1](a, b) || 0);
  };
  setupSearch(match, (text) => {
    change(() => { state = { ...fresh(), text: plain(text) }; });
    $('board').scrollIntoView();
  });
  $('pages').addEventListener('click', ({ target }) => {
    if (!target.value) return;
    pageNo = Number(target.value);
    draw();
    $('list').querySelector('a')?.focus({ preventScroll: true });
    $('count').scrollIntoView();
  });
  document.querySelector('nav').addEventListener('click', ({ target }) => {
    const view = target.closest('[data-view]')?.dataset.view;
    if (!view) return;
    change(() => { clear(); state.fav = view === 'fav'; sort = { players: 'players', discount: 'discount' }[view] ?? 'popular'; });
    for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed', b.dataset.view === view);
    if (view === 'home') window.scrollTo({ top: 0 }); else $('board').scrollIntoView();
  });
  // 위쪽 카드에서 게임을 누르면 가격 추적 카드에 보여 준다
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
  setupFavs(() => { if (state.fav) draw(); else $('fav-count').textContent = favs.size || ''; });
}

/* ---------- 위쪽 요약, 신작, 순위, 일정 ---------- */
const open = (game, inner, attrs = '') => (games.some((g) => g.appid === game.appid) ? `<a ${attrs} href="${page(game)}" data-id="${game.appid}" data-tip="${game.appid}">${inner}</a>` : link(game, inner, `${attrs} data-tip="${game.appid}"`));

const ICONS = {
  people: '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M7 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-7 7c0-7 14-7 14 0ZM14 8a3 3 0 1 0-1-5.8c1.300 1.500 1.300 3.700 0 5.500Zm1.500 7H20c0-4.500-3.500-5.800-6-5.300 1.200 1.300 1.500 3 1.500 5.300Z"/></svg>',
  tag: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1h7a1 1 0 0 1 1 1v7l-8 8-8-8Zm4.500 5.500a1.700 1.700 0 1 0-2.400-2.400 1.700 1.700 0 0 0 2.400 2.400Z"/></svg>',
};
function drawHeadline(online, data) {
  const tile = (icon, label, value, note = '') => `<div>${icon}<p>${label}</p><strong>${value}</strong>${note}</div>`;
  const change = online?.change;
  const trend = change == null ? '' : `<span title="어제 같은 시각과 비교" class="${change >= 0 ? 'green' : 'red'}">${change >= 0 ? '+' : ''}${change}% ${change >= 0 ? '상승' : '하락'}</span>`;
  $('tiles').innerHTML = [
    online && tile(ICONS.people, '스팀 동시접속자:', `${(online.now / 1e6).toFixed(1)}M명`, trend),
    data.sale && tile(ICONS.tag, '할인 중인 게임:', `${num(data.sale)}개`),
    data.free && tile(ICONS.tag, '무료 게임:', `${num(data.free)}개`),
  ].filter(Boolean).join('');
  if (online) {
    $('online').innerHTML = `<svg viewBox="0 0 20 14" aria-hidden="true"><path d="M1 8h4l3-6 4 11 3-7 1 2h3"/></svg>스팀 동접: ${num(online.now)}명`;
    $('online').hidden = false;
  }
}

function drawSeason() {
  const live = seasons.find((s) => Date.parse(s.start) <= now && now < Date.parse(s.end));
  const next = seasons.filter((s) => Date.parse(s.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const season = live ?? next;
  // 많이 하는 게임 중 할인 중인 것부터, 모자라면 인기순으로 채운다
  const sales = games.filter((g) => g.sale && !g.bad && !g.few && (g.place || g.popular)).sort((a, b) => (a.place ?? 1e6 + a.popular) - (b.place ?? 1e6 + b.popular)).slice(0, 4);
  if (sales.length) pick(sales[0]);
  if (!season) return;
  $('season-title').innerHTML = `스팀 ${esc(season.name)} ${live ? '진행 중!' : '예정'} ❄️ <small>(${live ? '종료' : '시작'}까지 <span id="clock"></span>)</small>`;
  $('season-note').textContent = '지금 많이 하는 할인 게임';
  $('season-games').innerHTML = sales.map((g) => open(g, `${image(g)}<span class="hide">${esc(g.name)}</span><p><b class="off">-${g.discount}%</b>${won(g)}</p>`)).join('');
  $('season').hidden = false;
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
  $('fresh').innerHTML = good.map((g) => card(g, `${date(g.released)} 출시`, `<span class="green">${g.positive}% 긍정</span> <strong>${price(g)}</strong>`)).join('')
    + soon.map((g) => card(g, `${date(g.released)} 출시 예정`, g.korean ? '한국어 지원' : '한국어 없음')).join('');
}

/* ---------- 시작 ---------- */
async function main() {
  setupTheme();
  setup();
  // 게임 목록만 꼭 필요하고, 나머지는 실패해도 화면을 보여 준다
  const quiet = (name, fallback) => load(name).catch((err) => { console.error(err); return fallback; });
  const [data, ranks, sales, latest, extra] = await Promise.all([load('games'), quiet('ranking', { games: [] }), quiet('sales', []), quiet('new', { released: [], coming: [] }), quiet('cards', {})]);
  seasons = sales;
  ranking = ranks.games;
  cards = extra;
  places = new Map(ranking.map((g, i) => [g.appid, { place: i + 1, peak: g.peak }]));
  games = data.games.map((row) => toGame(row));
  const at = korea(data.updated);
  const two = (n) => String(n).padStart(2, '0');
  $('updated').textContent = `최근 업데이트: ${at.getUTCFullYear()}.${two(at.getUTCMonth() + 1)}.${two(at.getUTCDate())} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} • 하루 1번 자동 갱신`;
  document.querySelector('nav button').setAttribute('aria-pressed', true);
  drawHeadline(ranks.online, data);
  if (ranks.updated) $('trend-time').textContent = $('top-time').textContent = `(${date(ranks.updated)} ${hour(ranks.updated)} 기준)`;
  drawSeason();
  drawTop();
  drawNew(latest);
  drawSeasons(seasons);
  draw();
  // 출시 예정 게임은 전체 목록에 없어서 신작 정보에서 찾는다
  setupHover((id) => games.find((g) => g.appid === id) ?? [...latest.released, ...latest.coming].find((g) => g.appid === id));
}
main().catch((err) => { console.error(err); $('count').textContent = '게임 정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'; });
