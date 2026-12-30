// 홈과 장르별 찾기 페이지가 함께 쓰는 고르기: 누구와, 장르, 조건, 가격 막대, 순서 (2026-12-30 사용자 요청: 두 곳을 똑같이)
import { GENRE_NAMES } from './format.mjs';
import { $, cash, num } from './common.js';

export const TOP_PRICE = 100000; // 가격 막대의 오른쪽 끝. 끝에 두면 그보다 비싼 게임도 모두 나온다
const PRICE_STEP = 1000;
const PRICE_MARK = 10000; // 작대기 간격. 누르면 가까운 작대기에 맞춘다
// 할인 중인 게임이 항상 먼저
const byScore = (a, b) => b.sale - a.sale || b.score - a.score || b.reviews - a.reviews;
const endTime = (game) => (game.ends ? Date.parse(game.ends) : Infinity);
export const SORTS = {
  popular: ['인기순', (a, b) => (a.popular || Infinity) - (b.popular || Infinity) || b.reviews - a.reviews],
  discount: ['할인율순', (a, b) => b.discount - a.discount || byScore(a, b)],
  players: ['동시 접속순', (a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || (a.popular || Infinity) - (b.popular || Infinity) || b.reviews - a.reviews],
  rated: ['평점순', (a, b) => b.rated - a.rated],
  score: ['살 만한 순', byScore],
  ends: ['마감 임박순', (a, b) => (endTime(a) === endTime(b) ? byScore(a, b) : endTime(a) - endTime(b))],
};
const BOXES = [
  ['who', 'box-who', ['혼자', '협동', '대전']],
  ['genre', 'box-genre', GENRE_NAMES],
  ['online', 'box-etc', ['온라인']],
  ['korean', 'box-etc', ['한국어 지원']],
];
export const fresh = () => ({ price: [0, TOP_PRICE], who: [], genre: [], online: [], korean: [], text: '' });
export const plain = (text) => text.toLowerCase().replace(/[\s:'’™®©_-]/g, '');
const any = (wanted, own) => !wanted.length || wanted.some((t) => own.includes(t));
function whoOk(st, game) {
  if (!st.online.length) return any(st.who, game.who);
  if (!st.who.length) return game.online.length > 0;
  // 협동 + 온라인은 "온라인 협동"이 되는 게임만
  return st.who.some((t) => (t === '혼자' ? game.who.includes(t) && game.online.length > 0 : game.online.includes(t)));
}
export const priceOk = (price, [low, high]) => price >= low && (high === TOP_PRICE || price <= high);
const boxOk = (st, g) => whoOk(st, g) && any(st.genre, g.genres) && (!st.korean.length || g.korean);

// 가격 막대. 점 두 개 사이의 가격을 고르고, 바뀌면 changed([낮은 값, 높은 값])을 부른다
export function makeGauge(host, changed) {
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

// #box-who, #box-genre, #box-etc, #prices, #sorts, #reset 자리를 채우고, 바뀔 때마다 changed()를 부른다
export function setupFilters(changed) {
  const filters = {
    state: fresh(),
    sort: 'popular',
    set(state, sort = filters.sort) { filters.state = { ...fresh(), ...state }; filters.sort = sort; },
    // 고른 조건에 맞는 게임을 순서대로 돌려주고, 버튼의 표시와 숫자를 맞춘다
    run(games) {
      const { state, sort } = filters;
      // 체크박스와 상관없는 조건을 먼저 걸러 두고, 체크박스 숫자를 셀 때 다시 쓴다
      const pool = games.filter((g) => priceOk(g.price, state.price) && (!state.text || g.key.includes(state.text)));
      for (const input of document.querySelectorAll('input[data-key]')) {
        const { key } = input.dataset;
        input.checked = state[key].includes(input.value);
        const st = { ...state, [key]: [input.value] };
        input.parentElement.querySelector('small').textContent = num(pool.reduce((n, g) => n + boxOk(st, g), 0));
      }
      gauge.show(state.price);
      for (const b of $('sorts').children) b.setAttribute('aria-pressed', b.value === sort);
      // Infinity - Infinity는 NaN이라 비교가 깨지므로 0으로 바꾼다
      return pool.filter((g) => boxOk(state, g)).sort((a, b) => SORTS[sort][1](a, b) || 0);
    },
  };
  for (const [key, id, labels] of BOXES) {
    $(id).insertAdjacentHTML('beforeend', labels.map((label) => `<label><input type="checkbox" data-key="${key}" value="${label}">${label} <small></small></label>`).join(''));
  }
  $('sorts').innerHTML = Object.entries(SORTS).map(([value, [label]]) => `<button type="button" value="${value}">${label}</button>`).join('');
  document.querySelector('.filters').addEventListener('change', ({ target }) => {
    const { key } = target.dataset;
    if (!key) return;
    const list = filters.state[key];
    filters.state[key] = target.checked ? [...list, target.value] : list.filter((t) => t !== target.value);
    changed();
  });
  const gauge = makeGauge($('prices'), (range) => { filters.state.price = range; changed(); });
  $('sorts').addEventListener('click', ({ target }) => { if (target.value) { filters.sort = target.value; changed(); } });
  return filters;
}
