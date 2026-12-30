// 홈과 상세 화면이 함께 쓰는 계산과 표시
export const GOOD = 78;     // 이 점수부터 "지금 사기 좋아요"
export const DAY = 864e5;
export const KST = 9 * 3600e3;

export const $ = (id) => document.getElementById(id);
export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const num = (n) => n.toLocaleString('ko-KR');
export const now = Date.now();

// 날짜는 보는 사람의 시간대와 상관없이 한국 시간으로 계산한다
export const korea = (time) => new Date(new Date(time).getTime() + KST);
export const dayNumber = (time) => Math.floor((new Date(time).getTime() + KST) / DAY);
export const daysLeft = (time) => dayNumber(time) - dayNumber(now);
export const date = (time) => `${korea(time).getUTCMonth() + 1}월 ${korea(time).getUTCDate()}일`;
export const fullDate = (time) => `${korea(time).getUTCFullYear()}년 ${date(time)}`;
export const hour = (time) => {
  const h = korea(time).getUTCHours();
  return h < 6 ? `새벽 ${h || 12}시` : h < 12 ? `오전 ${h}시` : `오후 ${h - 12 || 12}시`;
};
export const updatedText = (time) => `마지막 업데이트: ${date(time)} ${hour(time)}`; // 모든 화면의 메뉴 밑
export const cash = (n) => `₩${num(n)}`;
export const won = (game) => (game.free ? '무료 플레이' : cash(game.price));
// 스팀이 쓰는 평가 이름과 같은 기준
export function mood(game) {
  const { positive: p, reviews: n } = game;
  if (game.few) return '평가 적음';
  if (p >= 95 && n >= 500) return '압도적으로 긍정적';
  if (p >= 80) return n >= 50 ? '매우 긍정적' : '긍정적';
  if (p >= 70) return '대체로 긍정적';
  if (p >= 40) return '복합적';
  if (p >= 20) return '대체로 부정적';
  return n >= 500 ? '압도적으로 부정적' : n >= 50 ? '매우 부정적' : '부정적';
}
// 뱃지. 전체 목록과 상세 화면이 같이 쓴다. 인기 순위가 맨 앞, 그다음이 리뷰와 긍정 (2026-12-30 사용자 요청)
export const badge = (color, text) => `<span class="badge ${color}">${text}</span>`;
const tone = (game) => (game.few || !game.reviews ? '' : game.positive >= 70 ? 'good' : game.positive < 40 ? 'bad' : 'soso');
export const facts = (game) => (game.popular && game.popular <= 1000 ? badge('rank', `<strong>인기 ${num(game.popular)}위</strong>`) : '')
  + badge(tone(game), tone(game) ? `리뷰 ${num(game.reviews)}개 · <strong>긍정 ${game.positive}%</strong>` : game.rating);
export const dday = (time) => (daysLeft(time) > 0 ? `D-${daysLeft(time)}` : 'D-DAY');
export const steam = (appid) => `https://store.steampowered.com/app/${Number(appid)}/`;
// 검색 결과가 없을 때 검색창 밑과 전체 목록에 나오는 말
export const NOT_FOUND = '찾는 게임이 없어요. 영어 이름으로도 검색해 보세요. 리뷰가 100개보다 적은 게임은 나오지 않아요.';
export const icon = (name) => `<img class="ico" src="images/icons/${name}.webp" alt="">`;
export const image = (game) => `<img ${game.image ? `src="${esc(game.image)}"` : ''} alt="" loading="lazy">`;
// 인기 순서가 이 안인 게임은 검색에 나오도록 scripts/pages.mjs가 게임마다 페이지를 미리 만들어 둔다
// 성인 게임 등을 빼면 522위까지가 약 500개다
export const PAGES = 522;
export const page = (game) => (game.popular > 0 && game.popular <= PAGES ? `game/${Number(game.appid)}/` : `game.html?id=${Number(game.appid)}`);
export const link = (game, inner, attrs = '') => `<a ${attrs} href="${steam(game.appid)}" target="_blank" rel="noopener">${inner}</a>`;

export function prepare(raw) {
  // 마감이 지났는데 아직 새로 수집하기 전이면 할인이 끝난 것으로 본다
  const over = raw.discount > 0 && raw.ends && Date.parse(raw.ends) <= now;
  const game = over ? { ...raw, discount: 0, price: raw.base, ends: null } : raw;
  const few = game.reviews < 10; // 평가를 믿기 어려울 만큼 리뷰가 적다
  const positive = few ? 0 : game.positive ?? 0;
  const score = Math.round(game.discount * 0.35 + positive * 0.5 + Math.min(100, Math.log10(Math.max(1, game.reviews)) * 20) * 0.15);
  const bad = !few && positive < 50;
  const sale = game.discount > 0;
  return {
    ...game, few, positive, score,
    // 평점순에 쓰는 값. 리뷰가 적을수록 70%에 가깝게 당겨서, 몇 명만 평가한 100%가 맨 위에 오지 않게 한다
    rated: (positive * game.reviews + 70 * 50) / (game.reviews + 50),
    rating: !game.reviews ? '평가 없음' : few ? `평가 적음, 리뷰 ${game.reviews}개` : `긍정 ${positive}%, 리뷰 ${num(game.reviews)}개`,
    bad, sale, good: sale && !bad && !few && score >= GOOD,
    endText: game.free ? '무료 게임' : !sale ? '할인 없음' : game.ends ? `${date(game.ends)}까지 (${dday(game.ends)})` : '마감일 미정',
    urgent: Boolean(game.ends) && daysLeft(game.ends) <= 2,
  };
}

export async function load(name) {
  const res = await fetch(`data/${name}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

// 쪽 번호. « 처음, ‹ 이전, 지금 쪽 둘레의 번호, › 다음, » 끝
export function pageButtons(now, last) {
  const size = now > 990 ? 3 : 5; // 네 자리 번호는 휴대폰에서 한 줄에 들어가게 줄인다
  const from = Math.max(1, Math.min(now - (size - 1) / 2, last - size + 1));
  const step = (n, sign, name, off) => `<button type="button" value="${n}" aria-label="${name}" title="${name}"${off ? ' disabled' : ''}>${sign}</button>`;
  let numbers = '';
  for (let n = from; n < from + size && n <= last; n++) numbers += `<button class="no" type="button" value="${n}" aria-label="${num(n)}쪽"${n === now ? ' aria-current="page"' : ''}>${num(n)}</button>`;
  const [start, end] = [now === 1, now === last];
  return step(1, '«', '처음 쪽', start) + step(now - 1, '‹', '이전 쪽', start) + numbers + step(now + 1, '›', '다음 쪽', end) + step(last, '»', `마지막 쪽 (${num(last)}쪽)`, end);
}

/* ---------- 화면 밝기와 찜 목록: 이 기기에만 저장한다 ---------- */
export const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* 저장이 막힌 브라우저 */ } },
};
// 화면을 내리면 오른쪽 아래에 맨 위로 가는 버튼이 나온다 (2026-12-30 사용자 요청)
function setupUp() {
  const up = document.createElement('button');
  up.id = 'up';
  up.type = 'button';
  up.hidden = true;
  up.setAttribute('aria-label', '맨 위로');
  up.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M4.5 9.5 10 4l5.5 5.5"/></svg>';
  up.addEventListener('click', () => { scrollTo(0, 0); document.querySelector('.logo')?.focus({ preventScroll: true }); });
  document.body.append(up);
  const show = () => { up.hidden = scrollY < 500; };
  addEventListener('scroll', show, { passive: true });
  show();
}
export function setupTheme() {
  setupUp();
  const root = document.documentElement;
  const label = () => {
    const dark = root.dataset.theme === 'dark';
    $('theme').innerHTML = icon(dark ? 'sun' : 'moon');
    $('theme').title = dark ? '밝은 화면' : '어두운 화면';
    $('theme').setAttribute('aria-label', $('theme').title);
  };
  $('theme').addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('theme', root.dataset.theme);
    label();
  });
  label();
}
export const favs = new Set((store.get('favs') ?? '').split(',').map(Number).filter(Boolean));
export const heart = (game) => `<button class="heart" type="button" data-fav="${game.appid}" aria-pressed="${favs.has(game.appid)}" aria-label="${esc(game.name)} 찜하기">${favs.has(game.appid) ? '♥' : '♡'}</button>`;
export const showFavCount = () => { $('fav-count').textContent = favs.size || ''; };
export function setupFavs(onChange = () => {}) {
  document.addEventListener('click', ({ target }) => {
    const id = Number(target.dataset?.fav);
    if (!id) return;
    if (!favs.delete(id)) favs.add(id);
    store.set('favs', [...favs].join(','));
    for (const b of document.querySelectorAll(`[data-fav="${id}"]`)) {
      b.setAttribute('aria-pressed', favs.has(id));
      b.textContent = favs.has(id) ? '♥' : '♡';
    }
    onChange();
  });
}

/* ---------- 게임 목록의 한 줄 ---------- */
// 위쪽 TOP 5와 아래 전체 목록이 같은 줄 모양을 쓴다
// n이 없으면 번호를 쓰지 않는다. note: 평가 앞에 더 넣을 뱃지
// still: 미리 만들어 두는 홈 화면. 날마다 달라지는 D-day 대신 날짜를 쓴다
export function item(game, n, full, still = false, note = '') {
  const crowd = game.peak ? `최고 ${num(game.peak)}명 동시 접속` : `긍정 ${game.positive}% · 리뷰 ${num(game.reviews)}개`;
  const about = full ? `<div class="badges">${facts(game)}${[...game.genres.slice(0, 3), game.korean ? '한국어' : '한국어 없음'].map((t) => badge('tag', t)).join('')}</div>` : `<p>${crowd}</p>`;
  // 전체 목록은 왼쪽 뱃지에 긍정 비율이 있어서 평가 이름만 쓴다
  const feel = full ? (game.few ? '' : badge(tone(game), mood(game))) : `<span class="${{ good: 'green', soso: 'orange', bad: 'red' }[tone(game)] || 'dim'}">${mood(game)}${game.few ? '' : ` (${game.positive}%)`}</span>`;
  const side = game.sale ? `<span class="left${game.urgent ? ' red' : ''}">${game.ends ? (still ? `${date(game.ends)}까지` : dday(game.ends)) : '마감 미정'}</span>${game.good ? '<span class="gold">지금 사기 좋아요</span>' : feel}` : feel;
  return `<li><a class="game" href="${page(game)}" data-tip="${game.appid}" ${full ? '' : `data-id="${game.appid}"`}><span class="pic">${image(game)}${n ? `<span class="n">#${n}</span>` : ''}</span>
    <div class="name"><h3>${esc(game.name)}</h3>${about}</div>
    <div class="cost">${game.sale ? `<span class="off">-${game.discount}%</span>` : ''}<strong>${won(game)}</strong>${full && game.sale ? `<s>${cash(game.base)}</s>` : ''}</div>
    <div class="side">${note}${side}</div></a>${full ? heart(game) : `<div class="over">${heart(game)}</div>`}</li>`;
}

// 순위에는 있지만 아직 살 수 없는 게임(비공개 시험 중 등)도 자리를 비우지 않고 보여 준다
export const locked = (g, i, cover) => `<li>${link(g, `<span class="pic">${image({ image: cover })}<span class="n">#${i + 1}</span></span><div class="name"><h3>${esc(g.name)}</h3><p>최고 ${num(g.peak)}명 동시 접속</p></div><div class="cost"><strong>가격 정보 없음</strong></div><div class="side"></div>`, `class="game" data-id="${g.appid}"`)}</li>`;
