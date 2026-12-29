import { GENRE_NAMES, decode } from './format.mjs';
import { $, NOT_FOUND, cash, date, dday, daysLeft, esc, favs, heart, hour, icon, image, korea, link, load, mood, now, num, page, prepare, setupFavs, setupTheme, won } from './common.js';
import { showLocked, showTracker } from './detail.js';
import { setupHover } from './hover.js';
import { setupSearch } from './search.js';

const PAGE = 20; // 한 쪽에 보여 줄 게임 수
/* ---------- 정렬과 필터 ---------- */
const TOP_PRICE = 100000; // 가격 막대의 오른쪽 끝. 끝에 두면 그보다 비싼 게임도 모두 나온다
const PRICE_STEP = 1000;
const PRICE_MARK = 10000; // 작대기 간격. 누르면 가까운 작대기에 맞춘다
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
const fresh = () => ({ price: [0, TOP_PRICE], who: [], genre: [], online: [], korean: [], fav: false, text: '' });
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
let names = {}; // 스팀에 영어 이름만 있는 게임의 한글 이름

const any = (wanted, own) => !wanted.length || wanted.some((t) => own.includes(t));
function whoOk(st, game) {
  if (!st.online.length) return any(st.who, game.who);
  if (!st.who.length) return game.online.length > 0;
  // 협동 + 온라인은 "온라인 협동"이 되는 게임만
  return st.who.some((t) => (t === '혼자' ? game.who.includes(t) && game.online.length > 0 : game.online.includes(t)));
}
const priceOk = (price, [low, high]) => price >= low && (high === TOP_PRICE || price <= high);
// 체크박스와 상관없는 조건을 먼저 걸러 두고, 체크박스 숫자를 셀 때 다시 쓴다
const base = () => games.filter((g) => (!state.fav || favs.has(g.appid)) && priceOk(g.price, state.price) && (!state.text || g.key.includes(state.text)));
const boxOk = (st, g) => whoOk(st, g) && any(st.genre, g.genres) && (!st.korean.length || g.korean);

const toGame = (row) => {
  const game = prepare(decode(row));
  // 한글 이름과 줄임말로도 찾게 띄어쓰기로 이어 붙인다 (plain은 띄어쓰기를 없애므로 섞이지 않는다)
  return { ...game, key: [game.name, ...(names[game.appid] ?? [])].map(plain).join(' '), ...places.get(game.appid) };
};

/* ---------- 게임 목록 ---------- */
// 위쪽 TOP 5와 아래 전체 목록이 같은 줄 모양을 쓴다
function item(game, n, full) {
  const crowd = game.peak ? `최고 ${num(game.peak)}명 동시접속` : `긍정 ${game.positive}% · 리뷰 ${num(game.reviews)}개`;
  const about = full ? [game.few ? game.rating : `긍정 ${game.positive}% · 리뷰 ${num(game.reviews)}개`, game.popular && game.popular <= 1000 && `인기 ${num(game.popular)}위`, game.genres.slice(0, 3).join(', '), game.korean ? '한국어' : '한국어 없음'].filter(Boolean).join(' · ') : crowd;
  const feel = `<span class="${game.few ? 'dim' : game.positive >= 70 ? 'green' : game.positive < 40 ? 'red' : 'orange'}">${mood(game)}${game.few ? '' : ` (${game.positive}%)`}</span>`;
  const side = game.sale ? `<span class="left${game.urgent ? ' red' : ''}">${game.ends ? dday(game.ends) : '마감 미정'}</span>${game.good ? '<span class="gold">지금 사기 좋아요</span>' : feel}` : feel;
  return `<li><a class="game" href="${page(game)}" data-tip="${game.appid}" ${full ? '' : `data-id="${game.appid}"`}><span class="pic">${image(game)}<span class="n">#${n}</span></span>
    <div class="name"><h3>${esc(game.name)}</h3><p>${about}</p></div>
    <div class="cost">${game.sale ? `<span class="off">-${game.discount}%</span>` : ''}<strong>${won(game)}</strong>${full && game.sale ? `<s>${cash(game.base)}</s>` : ''}</div>
    <div class="side">${side}</div></a>${full ? heart(game) : `<div class="over">${heart(game)}</div>`}</li>`;
}

const TOPS = { players: '접속자순', discount: '최고 할인율', score: '살 만한 순', rated: '평가순' };
let topPrice = [0, TOP_PRICE];
// 순위에는 있지만 아직 살 수 없는 게임(비공개 시험 중 등)도 자리를 비우지 않고 보여 준다
const locked = (g, i) => `<li>${link(g, `<span class="pic">${image({ image: cards[g.appid]?.[0] })}<span class="n">#${i + 1}</span></span><div class="name"><h3>${esc(g.name)}</h3><p>최고 ${num(g.peak)}명 동시접속</p></div><div class="cost"><strong>가격 정보 없음</strong></div><div class="side"></div>`, `class="game" data-id="${g.appid}"`)}</li>`;

function drawTop() {
  const all = topPrice[0] === 0 && topPrice[1] === TOP_PRICE;
  const pool = games.filter((g) => priceOk(g.price, topPrice));
  const rule = SORTS[topSort][1];
  $('top-list').innerHTML = pool.sort((a, b) => rule(a, b) || 0).slice(0, 5).map((g, i) => item(g, all && topSort === 'players' && g.place ? g.place : i + 1)).join('') || '<li class="empty">이 가격에 맞는 게임이 없어요.</li>';
  if (all && topSort === 'players' && ranking.length) {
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
  gauge.show(state.price);
  for (const b of $('sorts').children) b.setAttribute('aria-pressed', b.value === sort);
  $('scope').textContent = state.text ? `"${$('search').value.trim()}" 검색 결과예요. 전체를 보려면 선택 초기화를 누르세요.` : state.fav ? '이 기기에 찜해 둔 게임이에요.' : '';
  $('scope').hidden = !$('scope').textContent;
  $('about').textContent = `리뷰가 100개 이상이거나 인기 있는 게임 ${num(games.length)}개에서 찾고 있어요.`;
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

// 가격 막대. 점 두 개 사이의 가격을 고르고, 바뀌면 changed([낮은 값, 높은 값])을 부른다
function makeGauge(host, changed) {
  const marks = Array.from({ length: TOP_PRICE / PRICE_MARK + 1 }, (_, i) => `<span style="--at: ${(i * PRICE_MARK) / TOP_PRICE}">${i % 2 ? '' : i === 0 ? '0' : `${i}만${i * PRICE_MARK === TOP_PRICE ? '+' : ''}`}</span>`).join('');
  const input = (name) => `<input type="range" min="0" max="${TOP_PRICE}" step="${PRICE_STEP}" aria-label="${name}">`;
  host.innerHTML = `<div class="range"><p aria-hidden="true">${marks}</p><i></i>${input('가장 낮은 가격')}${input('가장 높은 가격')}</div><output></output>`;
  const box = host.firstChild;
  const inputs = [...box.querySelectorAll('input')];
  let range = [0, TOP_PRICE];
  let hand = null; // 지금 끌고 있는 점: 0 왼쪽, 1 오른쪽, -1 두 점이 겹쳐 있어 아직 모름
  let before = range;
  let startX = 0;
  let still = false; // 아직 옆으로 끌지 않았다
  let first = null; // 두 번 눌러 고를 때 먼저 누른 가격
  let timer;

  const show = (next) => {
    range = next;
    const [low, high] = range;
    box.style.setProperty('--low', low / TOP_PRICE);
    box.style.setProperty('--high', high / TOP_PRICE);
    inputs.forEach((el, i) => {
      el.value = range[i];
      el.setAttribute('aria-valuetext', i && high === TOP_PRICE ? '제한 없음' : cash(range[i]));
    });
    host.lastChild.textContent = high === 0 ? '무료' : low === 0 && high === TOP_PRICE ? '전체' : high === TOP_PRICE ? `${cash(low)} 이상` : low === 0 ? `${cash(high)} 이하` : low === high ? cash(low) : `${cash(low)} ~ ${cash(high)}`;
  };
  const apply = (next) => {
    show(next);
    clearTimeout(timer);
    timer = setTimeout(() => changed(range), 80); // 끄는 동안 목록을 너무 자주 그리지 않는다
  };
  const move = (i, value) => apply(i ? [range[0], Math.max(range[0], value)] : [Math.min(range[1], value), range[1]]);
  const at = (x, step) => {
    const { left, width } = box.getBoundingClientRect();
    const dot = 10 * (width / box.offsetWidth); // 점 반지름
    const part = Math.min(1, Math.max(0, (x - left - dot) / (width - dot * 2)));
    return Math.round((part * TOP_PRICE) / step) * step;
  };
  const go = (value) => {
    if (hand === -1 && value !== range[0]) hand = value < range[0] ? 0 : 1;
    if (hand >= 0 && value !== range[hand]) move(hand, value);
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    before = range;
    const value = at(e.clientX, PRICE_STEP);
    hand = range[0] === range[1] ? -1 : Math.abs(value - range[0]) < Math.abs(value - range[1]) ? 0 : 1;
    startX = e.clientX;
    still = true;
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', (e) => {
    if (hand === null || (still && Math.abs(e.clientX - startX) < 5)) return;
    still = false;
    first = null;
    go(at(e.clientX, PRICE_STEP));
  });
  // 끌지 않고 누르면 가까운 작대기에 맞춘다. 처음 누르면 0부터 거기까지, 한 번 더 누르면 두 곳 사이
  const tap = (value) => {
    if (value === first) return;
    const from = first ?? 0;
    first = first === null ? value : null;
    apply([Math.min(from, value), Math.max(from, value)]);
  };
  box.addEventListener('pointerup', (e) => {
    if (hand !== null && still) tap(at(e.clientX, PRICE_MARK));
    hand = null;
  });
  // 휴대폰에서 화면을 위아래로 밀다가 닿은 것이면 원래 가격으로 되돌린다
  box.addEventListener('pointercancel', () => {
    if (hand !== null && range !== before) apply(before);
    hand = null;
  });
  box.addEventListener('click', () => {}); // 이게 없으면 휴대폰이 바로 아래 게임을 누른 것으로 바꾼다
  inputs.forEach((el, i) => el.addEventListener('input', () => move(i, Number(el.value))));
  show(range);
  return { show: (next) => { if (next !== range) { first = null; show(next); } } };
}
let gauge = null; // 전체 목록의 가격 막대

const pick = (game) => showTracker($('tracker'), game, seasons, cards[game.appid]);

let goal = null; // 메뉴를 눌러 가려는 자리
const markMenu = (menu) => { for (const m of document.querySelectorAll('nav :is(button, a)')) m.setAttribute(m.localName === 'a' ? 'aria-current' : 'aria-pressed', m === menu); };

function setup() {
  for (const [key, id, labels] of BOXES) {
    $(id).insertAdjacentHTML('beforeend', labels.map((label) => `<label><input type="checkbox" data-key="${key}" value="${label}">${label} <small></small></label>`).join(''));
  }
  const buttons = (options) => Object.entries(options).map(([value, [label]]) => `<button type="button" value="${value}">${label}</button>`).join('');
  $('sorts').innerHTML = buttons(SORTS);
  $('top-sorts').innerHTML = Object.entries(TOPS).map(([value, label]) => `<button type="button" value="${value}">${label}</button>`).join('');
  makeGauge($('top-prices'), (range) => { topPrice = range; drawTop(); });
  $('top-sorts').addEventListener('click', ({ target }) => { if (target.value) { topSort = target.value; drawTop(); } });
  const change = (job) => { job(); pageNo = 1; draw(); };
  const clear = () => { state = fresh(); $('search').value = ''; };

  document.querySelector('.filters').addEventListener('change', ({ target }) => {
    if (!target.dataset.key) return;
    change(() => {
      const list = state[target.dataset.key];
      state[target.dataset.key] = target.checked ? [...list, target.value] : list.filter((t) => t !== target.value);
    });
  });
  gauge = makeGauge($('prices'), (range) => change(() => { state.price = range; }));
  $('sorts').addEventListener('click', ({ target }) => target.value && change(() => { sort = target.value; }));
  $('reset').addEventListener('click', () => change(clear));
  // 이름이 그 글자로 시작하는 게임, 그다음 인기 있는 게임부터
  const match = (text) => {
    const key = plain(text);
    if (!key) return [];
    const starts = (g) => ` ${g.key}`.includes(` ${key}`);
    return games.filter((g) => g.key.includes(key)).sort((a, b) => starts(b) - starts(a) || SORTS.popular[1](a, b) || 0);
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
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
const seasonOf = (time) => SEASONS[Math.floor(((korea(time).getUTCMonth() + 1) % 12) / 3)];

let tracked = null; // 가격 추이 칸이 처음 채워지는 때
function drawSeason() {
  const live = seasons.find((s) => Date.parse(s.start) <= now && now < Date.parse(s.end));
  const next = seasons.filter((s) => Date.parse(s.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const season = live ?? next;
  // 많이 하는 게임 중 할인 중인 것부터. 할인하는 게임이 하나도 없으면 많이 하는 게임을 보여 준다
  const hot = games.filter((g) => !g.bad && !g.few && (g.place || g.popular)).sort((a, b) => (a.place ?? 1e6 + a.popular) - (b.place ?? 1e6 + b.popular));
  const sales = hot.filter((g) => g.sale);
  const picks = (sales.length ? sales : hot).slice(0, 4);
  tracked = picks.length ? pick(picks[0]) : null;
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
  // 다른 페이지의 메뉴(./#players 등)에서 왔으면 그 메뉴를 누른 것처럼 연다
  const from = location.hash.slice(1);
  const menu = from && [...document.querySelectorAll('nav :is(button, a)')].find((m) => (m.dataset.view ?? m.hash.slice(1)) === from);
  if (menu) { history.replaceState(null, '', location.pathname + location.search); menu.click(); }
  // 게임 목록만 꼭 필요하고, 나머지는 실패해도 화면을 보여 준다
  const quiet = (name, fallback) => load(name).catch((err) => { console.error(err); return fallback; });
  const [data, ranks, sales, latest, extra, korean] = await Promise.all([load('games'), quiet('ranking', { games: [] }), quiet('sales', []), quiet('new', { released: [], coming: [] }), quiet('cards', {}), quiet('names', {})]);
  names = korean;
  seasons = sales;
  ranking = ranks.games;
  cards = extra;
  places = new Map(ranking.map((g, i) => [g.appid, { place: i + 1, peak: g.peak }]));
  games = data.games.map((row) => toGame(row));
  const at = korea(data.updated);
  const two = (n) => String(n).padStart(2, '0');
  $('updated').textContent = `최근 업데이트: ${at.getUTCFullYear()}.${two(at.getUTCMonth() + 1)}.${two(at.getUTCDate())} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`;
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
