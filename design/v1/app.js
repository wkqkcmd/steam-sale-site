import { GENRE_NAMES, MORE_FILES, decode, moreFile } from './format.mjs';
import { $, dday, daysLeft, date, esc, hour, image, korea, link, load, now, num, page, prepare, won } from './common.js';

let known = new Set(); // 상세 화면이 있는 게임
const open = (game, inner) => (known.has(game.appid) ? `<a href="${page(game)}">${inner}</a>` : link(game, inner));
const PAGE = 24;     // 한 번에 보여 줄 게임 수
/* ---------- 세일 목록 ---------- */
const PRICES = { all: ['모든 가격', Infinity], free: ['무료', 0], w1: ['1만원 이하', 10000], w2: ['2만원 이하', 20000] };
// 할인 중인 게임이 항상 먼저
const byScore = (a, b) => b.sale - a.sale || b.score - a.score || b.reviews - a.reviews;
const endTime = (game) => (game.ends ? Date.parse(game.ends) : Infinity);
const SORTS = {
  discount: ['할인율순', (a, b) => b.discount - a.discount || byScore(a, b)],
  score: ['살 만한 순', byScore],
  popular: ['인기순', (a, b) => (a.popular || Infinity) - (b.popular || Infinity) || b.reviews - a.reviews],
  positive: ['평점순', (a, b) => b.rated - a.rated],
  ends: ['마감 임박순', (a, b) => (endTime(a) === endTime(b) ? byScore(a, b) : endTime(a) - endTime(b))],
};
const BOXES = [
  ['who', 'box-who', ['혼자', '협동', '대전']],
  ['genre', 'box-genre', GENRE_NAMES],
  ['online', 'box-etc', ['온라인']],
  ['korean', 'box-etc', ['한국어 지원']],
];
const fresh = () => ({ price: 'all', who: [], genre: [], online: [], korean: [], more: false });
let state = fresh();
let sort = 'discount';
let limit = PAGE;
let picked = null;
let deals = [];
let total = 0;     // 리뷰 적은 게임까지 합친 수
let moreTotal = 0; // 그중 체크해야 나오는 수

const any = (wanted, own) => !wanted.length || wanted.some((t) => own.includes(t));
function whoOk(st, game) {
  if (!st.online.length) return any(st.who, game.who);
  if (!st.who.length) return game.online.length > 0;
  // 협동 + 온라인은 "온라인 협동"이 되는 게임만
  return st.who.some((t) => (t === '혼자' ? game.who.includes(t) && game.online.length > 0 : game.online.includes(t)));
}
const filter = (st) => deals.filter((g) => (st.more || !g.more) && g.price <= PRICES[st.price][1] && whoOk(st, g) && any(st.genre, g.genres) && (!st.korean.length || g.korean));

function card(game) {
  const tags = [...game.genres, ...game.who, ...(game.online.length ? ['온라인'] : [])].join(', ');
  return `<article class="card"><a href="${page(game)}">
    <div class="pic">${image(game)}${game.sale ? `<span>-${game.discount}%</span>` : ''}</div>
    <div class="name"><h3>${esc(game.name)}</h3>${game.sale ? `<span>${game.score}점</span>` : ''}</div>
    <div class="cost"><strong>${won(game)}</strong>${game.sale ? `<s>${num(game.base)}원</s>` : ''}</div>
    <p>${tags}</p>
    <p><b>${game.rating}</b></p>
    <p>${game.popular && game.popular <= 1000 ? `인기 ${num(game.popular)}위, ` : ''}${game.korean ? '한국어 지원' : '한국어 없음'}</p>
    <p class="end${game.urgent ? ' red' : ''}">${game.endText}</p>
    ${game.sale ? `<p><b${game.bad ? ' class="red"' : ''}>${game.verdict}</b></p>` : ''}</a></article>`;
}

function drawControls() {
  for (const [key, , labels] of BOXES) {
    for (const label of labels) {
      const input = document.querySelector(`input[data-key="${key}"][value="${label}"]`);
      input.checked = state[key].includes(label);
      input.parentElement.querySelector('small').textContent = num(filter({ ...state, [key]: [label] }).length);
    }
  }
  $('more-box').checked = state.more;
  $('scope').textContent = state.more
    ? `전체 ${num(total)}개에서 찾고 있어요.`
    : `전체 ${num(total)}개 중 리뷰 100개 이상이거나 인기 있는 ${num(total - moreTotal)}개에서 찾고 있어요.`;
  for (const b of $('prices').children) b.setAttribute('aria-pressed', b.value === state.price);
  for (const b of $('sorts').children) b.setAttribute('aria-pressed', b.value === sort);
}

function draw() {
  const shown = filter(state).sort(SORTS[sort][1]);
  drawControls();
  $('count').textContent = `게임 ${num(shown.length)}개 (할인 중 ${num(shown.filter((g) => g.sale).length)}개)`;
  $('grid').innerHTML = shown.slice(0, limit).map(card).join('');
  $('empty').hidden = shown.length > 0;
  $('more').hidden = shown.length <= limit;
  $('more').textContent = `더 보기 (${num(Math.max(0, shown.length - limit))}개 남음)`;
  drawChart(shown);
}

/* ---------- 가격과 할인율 그래프 ---------- */
const TOP_PRICE = 70000; // 이보다 비싼 몇 개는 오른쪽 끝에 모아 그린다
const xOf = (game) => Math.min(1, game.price / TOP_PRICE);
const yOf = (game) => 1 - game.discount / 100;
let plotted = [];
function drawChart(shown) {
  plotted = shown.filter((g) => g.sale);
  $('chart').hidden = !plotted.length;
  if (!plotted.length) return;
  const game = plotted.find((g) => g.appid === picked) ?? [...plotted].sort(byScore)[0];
  picked = game.appid;
  $('picked').innerHTML = `<strong><a href="${page(game)}">${esc(game.name)}</a></strong> ${num(game.price)}원, ${game.discount}% 할인, ${game.score}점, ${game.endText}`;
  let html = [100, 75, 50, 25].map((d) => `<div class="y" style="top:${100 - d}%"><span>${d}%</span></div>`).join('');
  for (let w = 0; w <= TOP_PRICE; w += 20000) html += `<span class="x" style="left:${(w / TOP_PRICE) * 100}%">${w ? w / 10000 + '만원' : '0원'}</span>`;
  $('plot').innerHTML = `${html}<canvas></canvas><i class="dot on${game.good ? ' good' : ''}" style="left:${xOf(game) * 100}%;top:${yOf(game) * 100}%"></i>`;
  // 점이 수천 개라 캔버스에 그린다
  const canvas = $('plot').querySelector('canvas');
  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const pen = canvas.getContext('2d');
  pen.scale(ratio, ratio);
  const size = plotted.length > 1000 ? 2.5 : 5;
  pen.globalAlpha = plotted.length > 1000 ? 0.45 : 0.85;
  for (const good of [false, true]) {
    pen.fillStyle = good ? '#1F4FA8' : '#7A7A7A';
    for (const g of plotted) {
      if (g.good !== good) continue;
      pen.beginPath();
      pen.arc(xOf(g) * width, yOf(g) * height, size, 0, 7);
      pen.fill();
    }
  }
}
// 점이 작고 많으므로, 누른 곳에서 가장 가까운 점을 고른다
$('plot').addEventListener('click', (e) => {
  const box = $('plot').getBoundingClientRect();
  const far = (g) => Math.hypot(xOf(g) * box.width - (e.clientX - box.left), yOf(g) * box.height - (e.clientY - box.top));
  picked = plotted.reduce((a, b) => (far(b) < far(a) ? b : a)).appid;
  drawChart(plotted);
});
let resizing;
window.addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => plotted.length && drawChart(plotted), 200); });

// 리뷰 적은 게임은 용량이 커서 체크했을 때만 받는다
let moreLoaded = false;
async function loadMore() {
  if (moreLoaded) return true;
  $('more-box').disabled = true;
  $('count').textContent = '게임을 더 불러오는 중이에요';
  try {
    const files = await Promise.all(Array.from({ length: MORE_FILES }, (_, i) => load(moreFile(i))));
    deals = deals.concat(files.flatMap((file) => file.games).map((row) => ({ ...prepare(decode(row)), more: true })));
    moreLoaded = true;
  } catch (err) {
    console.error(err);
    draw();
    $('count').textContent = '게임을 더 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  }
  $('more-box').disabled = false;
  return moreLoaded;
}

function setupControls() {
  for (const [key, id, labels] of BOXES) {
    $(id).insertAdjacentHTML('beforeend', labels.map((label) => `<label><input type="checkbox" data-key="${key}" value="${label}"><span>${label} <small></small></span></label>`).join(''));
  }
  const buttons = (options) => Object.entries(options).map(([value, [label]]) => `<button type="button" value="${value}">${label}</button>`).join('');
  $('prices').innerHTML = buttons(PRICES);
  $('sorts').innerHTML = buttons(SORTS);
  const change = (job) => { job(); limit = PAGE; draw(); };
  $('more-box').addEventListener('change', async ({ target }) => {
    if (target.checked && !(await loadMore())) { target.checked = false; return; }
    change(() => { state.more = target.checked; });
  });
  document.querySelector('.filters').addEventListener('change', ({ target }) => target.dataset.key && change(() => {
    const list = state[target.dataset.key];
    state[target.dataset.key] = target.checked ? [...list, target.value] : list.filter((t) => t !== target.value);
  }));
  $('prices').addEventListener('click', ({ target }) => target.value && change(() => { state.price = target.value; }));
  $('sorts').addEventListener('click', ({ target }) => target.value && change(() => { sort = target.value; }));
  $('reset').addEventListener('click', () => change(() => { state = fresh(); }));
  $('more').addEventListener('click', () => {
    const first = limit;
    limit += PAGE;
    draw();
    $('grid').children[first]?.querySelector('a').focus({ preventScroll: true });
  });
}

function drawBest() {
  const best = [...deals].sort(byScore)[0];
  if (!best?.sale) return;
  $('best').innerHTML = `${image(best)}<div class="body">
    <div class="head"><div><p class="label">오늘의 추천 할인</p><h2>${esc(best.name)}</h2><p class="sub">긍정 ${best.positive}%, 리뷰 ${num(best.reviews)}개</p></div>
    <p class="score"><b>${best.score}</b>점</p></div>
    <div class="price"><span class="off">-${best.discount}%</span><span class="now">${num(best.price)}원</span><s>${num(best.base)}원</s></div>
    <p><strong>${best.endText}</strong></p><div class="two"><a class="ghost" href="${page(best)}">가격 기록</a>${link(best, '스팀에서 보기', 'class="steam"')}</div></div>`;
  $('best').hidden = false;
}

/* ---------- 일정, 순위, 신작 ---------- */
function drawSeasons(all) {
  const list = all.filter((s) => Date.parse(s.end) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const live = list.find((s) => Date.parse(s.start) <= now);
  const next = list.find((s) => Date.parse(s.start) > now);
  if (live || next) {
    const left = live && daysLeft(live.end);
    $('band').innerHTML = live
      ? `스팀 ${esc(live.name)} 진행 중. <span>${date(live.end)} ${hour(live.end)} 종료, ${left > 0 ? `${left}일 남았어요` : '오늘 끝나요'}</span>`
      : `다음 대형 할인은 스팀 ${esc(next.name)}. <span>${date(next.start)} ${hour(next.start)} 시작 (${dday(next.start)})</span>`;
    $('band').hidden = false;
  }
  const wait = next && daysLeft(next.start);
  $('next').textContent = (!next ? '다음 일정은 아직 발표되지 않았어요.' : live ? `이번에 놓치면 다음 대형 할인은 ${wait}일 뒤예요.` : `다음 대형 할인까지 ${wait}일 남았어요.`) + ' 날짜는 한국 시간 기준입니다.';
  const thisYear = korea(now).getUTCFullYear();
  $('seasons').innerHTML = list.map((s) => {
    const start = Date.parse(s.start);
    const end = Date.parse(s.end);
    const year = korea(start).getUTCFullYear();
    const done = Math.round(((now - start) / (end - start)) * 100);
    return `<li${s === live ? ' class="live"' : ''}><p class="state">${s === live ? '진행 중' : '예정'}</p><h3>${esc(s.name)}</h3>
      <p>${year === thisYear ? '' : year + '년 '}${date(start)}부터 ${date(end)}까지</p><p class="dday">${dday(s === live ? end : start)}</p>
      ${s === live ? `<div class="bar" role="img" aria-label="할인 기간의 ${done}% 지남"><div style="width:${done}%"></div></div>` : ''}</li>`;
  }).join('');
}

function drawRanks({ games }) {
  $('ranks').innerHTML = games.slice(0, 10).map((g, i) => {
    const up = g.lastWeek > 0 ? g.lastWeek - g.rank : null;
    const [style, text] = up === null ? ['up', '새로 진입'] : up > 0 ? ['up', `▲${up}`] : up < 0 ? ['down', `▼${-up}`] : ['', '변동 없음'];
    return `<li><span class="n">${i + 1}</span>${open(g, esc(g.name))}<span class="move ${style}">${text}</span><span class="people">${num(g.peak)}명</span></li>`;
  }).join('');
}

function drawNew({ released, coming }) {
  const price = (g) => (g.free ? '무료' : g.price != null ? `${num(g.price)}원` : '가격 미정');
  const good = released.filter((g) => g.positive >= 70 && g.reviews >= 50).sort((a, b) => b.reviews - a.reviews).slice(0, 4);
  const soon = coming.filter((g) => Date.parse(g.released) > now).slice(0, 2);
  const row = (g, when, info) => `<li>${open(g, `${image(g)}<div><h3>${esc(g.name)}</h3><p>${when}</p><p>${info}</p></div>`)}</li>`;
  $('fresh').innerHTML = good.map((g) => row(g, `${date(g.released)} 출시`, `긍정 ${g.positive}%, ${price(g)}`)).join('')
    + soon.map((g) => row(g, `${date(g.released)} 출시 예정`, g.korean ? '한국어 지원' : '한국어 없음')).join('');
}

/* ---------- 시작 ---------- */
// 한 부분이 실패해도 나머지는 보여 준다
async function section(name, job, onFail) {
  try {
    job(await load(name));
  } catch (err) {
    console.error(err);
    onFail();
  }
}
const sorry = (id) => () => { $(id).innerHTML = '<li>정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</li>'; };

setupControls();
const ready = section('games', ({ updated, games, more = 0 }) => {
  $('more-count').textContent = `+${num(more)}`;
  moreTotal = more;
  total = games.length + more;
  deals = games.map(decode).map(prepare);
  known = new Set(deals.map((g) => g.appid));
  const at = korea(updated);
  $('updated').textContent = `${date(updated)} ${hour(updated)} ${at.getUTCMinutes()}분에 확인한 가격이에요.`;
  drawBest();
  draw();
}, () => { $('count').textContent = '게임 정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'; });
section('sales', drawSeasons, sorry('seasons'));
ready.then(() => {
  section('ranking', drawRanks, sorry('ranks'));
  section('new', drawNew, sorry('fresh'));
});
