import { GENRE_NAMES, decode } from './format.mjs';
import { $, NOT_FOUND, cash, date, dday, daysLeft, esc, favs, heart, hour, image, korea, link, load, mood, now, num, page, prepare, setupFavs, setupTheme, won } from './common.js';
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

// « 처음, ‹ 이전, 지금 쪽 둘레의 번호, › 다음, » 끝
function drawPages(last) {
  const size = pageNo > 990 ? 3 : 5; // 네 자리 번호는 휴대폰에서 한 줄에 들어가게 줄인다
  const from = Math.max(1, Math.min(pageNo - (size - 1) / 2, last - size + 1));
  const step = (n, sign, name, off) => `<button type="button" value="${n}" aria-label="${name}" title="${name}"${off ? ' disabled' : ''}>${sign}</button>`;
  let numbers = '';
  for (let n = from; n < from + size && n <= last; n++) numbers += `<button class="no" type="button" value="${n}" aria-label="${num(n)}쪽"${n === pageNo ? ' aria-current="page"' : ''}>${num(n)}</button>`;
  const [start, end] = [pageNo === 1, pageNo === last];
  $('pages').hidden = last < 2;
  $('pages').innerHTML = last < 2 ? '' : step(1, '«', '처음 쪽', start) + step(pageNo - 1, '‹', '이전 쪽', start) + numbers + step(pageNo + 1, '›', '다음 쪽', end) + step(last, '»', `마지막 쪽 (${num(last)}쪽)`, end);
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
    : state.text ? NOT_FOUND : '조건에 맞는 게임이 없어요. 체크를 하나 풀어 보세요.';
  $('fav-count').textContent = favs.size || '';
}

const pick = (game) => showTracker($('tracker'), game, seasons, cards[game.appid]);

let goal = null; // 메뉴를 눌러 가려는 자리
const markMenu = (menu) => { for (const m of document.querySelectorAll('nav :is(button, a)')) m.setAttribute(m.localName === 'a' ? 'aria-current' : 'aria-pressed', m === menu); };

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
    const menu = target.closest('button, a');
    if (!menu) return;
    markMenu(menu);
    const { view } = menu.dataset;
    if (view) change(() => { clear(); state.fav = view === 'fav'; sort = { players: 'players', discount: 'discount' }[view] ?? 'popular'; });
    // 장르별 찾기는 고르는 버튼부터, 나머지 목록은 게임이 바로 보이는 자리로 간다
    goal = view === 'home' ? document.body : view === 'genre' ? $('board') : view ? $('count') : $(menu.hash.slice(1));
    goal.scrollIntoView();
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

function drawOnline(online) {
  if (!online) return;
  $('online').innerHTML = `<svg viewBox="0 0 20 14" aria-hidden="true"><path d="M1 8h4l3-6 4 11 3-7 1 2h3"/></svg>스팀 동접: ${num(online.now)}명`;
  $('online').hidden = false;
}

// 할인이 시작하는 달로 계절을 고른다. 그림은 images/ 폴더에 있다
const SEASONS = [['winter', '❄️'], ['spring', '🌸'], ['summer', '🏖️'], ['autumn', '🍁']];
const seasonOf = (time) => SEASONS[Math.floor(((korea(time).getUTCMonth() + 1) % 12) / 3)];

let tracked = null; // 가격 추적 칸이 처음 채워지는 때
function drawSeason() {
  const live = seasons.find((s) => Date.parse(s.start) <= now && now < Date.parse(s.end));
  const next = seasons.filter((s) => Date.parse(s.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const season = live ?? next;
  // 많이 하는 게임 중 할인 중인 것부터. 할인하는 게임이 하나도 없으면 많이 하는 게임을 보여 준다
  const hot = games.filter((g) => !g.bad && !g.few && (g.place || g.popular)).sort((a, b) => (a.place ?? 1e6 + a.popular) - (b.place ?? 1e6 + b.popular));
  const sales = hot.filter((g) => g.sale);
  const picks = (sales.length ? sales : hot).slice(0, 4);
  tracked = picks.length ? pick(picks[0]) : null;
  const [name, icon] = seasonOf(season ? season.start : now);
  $('scene').src = `images/${name}.webp`;
  $('season-title').innerHTML = season
    ? `스팀 ${esc(season.name)} ${live ? '진행 중!' : '예정'} ${icon} <small>(${live ? '종료' : '시작'}까지 <span id="clock"></span>)</small>`
    : `오늘의 스팀 ${sales.length ? '할인' : '인기 게임'} ${icon}`;
  $('season-note').textContent = sales.length ? '인기 할인 게임' : '인기 게임';
  $('season-games').innerHTML = picks.map((g) => open(g, `${image(g)}<span class="hide">${esc(g.name)}</span><p>${g.sale ? `<b class="off">-${g.discount}%</b>` : ''}${won(g)}</p>`)).join('');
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
  if (!goal) markMenu(document.querySelector('nav button'));
  drawOnline(ranks.online);
  if (ranks.updated) $('top-time').textContent = `(${date(ranks.updated)} ${hour(ranks.updated)} 기준)`;
  drawSeason();
  drawTop();
  drawNew(latest);
  drawSeasons(seasons);
  draw();
  // 출시 예정 게임은 전체 목록에 없어서 신작 정보에서 찾는다
  setupHover((id) => games.find((g) => g.appid === id) ?? [...latest.released, ...latest.coming].find((g) => g.appid === id));
  // 불러오는 사이에 메뉴를 눌렀으면 칸이 모두 채워진 뒤 자리를 다시 맞춘다
  if (goal) { await tracked; goal.scrollIntoView(); }
}
main().catch((err) => { console.error(err); $('count').textContent = '게임 정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'; });
