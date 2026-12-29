// 게임 하나의 정보, 가격 그래프, 할인 기록. 홈의 오른쪽 칸과 상세 화면이 함께 쓴다
import { getAbout } from './about.js';
import { historyFile } from './format.mjs';
import { date, dayNumber, dday, cash, esc, heart, image, link, load, now, num, won } from './common.js';

const YEAR = 365;
const today = dayNumber(now);
const toDay = (text) => Date.parse(text) / 864e5;   // '2026-12-28' → 날짜 번호
const toTime = (day) => day * 864e5 - 9 * 3600e3;   // 날짜 번호 → 한국 0시

const getHistory = async (game) => {
  const book = game.free ? {} : await load(historyFile(game.appid)).catch(() => ({}));
  return (book[game.appid] ?? []).map(([day, price, base, discount]) => ({ day: toDay(day), text: day, price, base, discount }));
};
const seasonName = (seasons, day) => seasons.find((s) => dayNumber(s.start) <= day && day < dayNumber(s.end))?.name;

export async function showDetail(box, game) {
  box.dataset.id = game.appid;
  const [history, seasons, about] = await Promise.all([getHistory(game), load('sales').catch(() => []), getAbout(game.appid).catch(() => '')]);
  if (box.dataset.id !== String(game.appid)) return; // 기다리는 사이 다른 게임을 골랐다
  box.innerHTML = summary(game, history, about) + (history.length ? `<div class="graph"></div>${records(game, history, seasons)}` : '');
  box.scrollTop = 0;
  if (history.length) drawGraph(box.querySelector('.graph'), history);
}

function summary(game, history, about) {
  // 기록이 한 달은 쌓여야 "가장 싸다"고 말한다
  const days = history.length ? today - history[0].day : 0;
  const recent = history.filter((r, i) => !history[i + 1] || history[i + 1].day > today - YEAR);
  const lowest = game.sale && days >= 30 && game.price <= Math.min(...recent.map((r) => r.price));
  const claim = lowest ? (days >= YEAR ? '최근 1년 중 가장 싸요' : `${date(toTime(history[0].day))} 기록을 시작한 뒤 가장 싸요`) : '';
  const tags = [...game.genres, ...game.who, ...(game.online.length ? ['온라인'] : []), game.korean ? '한국어 지원' : '한국어 없음'];
  const facts = [game.rating, game.popular && game.popular <= 1000 && `인기 ${num(game.popular)}위`, game.peak && `하루 최고 접속 ${num(game.peak)}명`].filter(Boolean);
  // 최저가도 기록이 한 달은 쌓인 뒤에 보여 준다
  const cells = [['현재가', won(game), game.sale ? `-${game.discount}%` : ''], game.sale && ['정가', cash(game.base), ''],
    days >= 30 ? ['기록 최저가', cash(Math.min(...recent.map((r) => r.price))), lowest ? '지금이 최저가!' : ''] : game.ends && ['할인 마감', dday(game.ends), date(game.ends)]].filter(Boolean);
  return `<div class="intro">${image(game)}<div>
    <div class="head"><h1 class="title">${esc(game.name)}</h1>${heart(game)}</div>
    <p class="sub">${facts.join(' · ')}</p>
    <div class="tags">${tags.map((t) => `<span>${t}</span>`).join('')}</div>${about ? `<p class="about">${esc(about)}</p>` : ''}</div></div>
    <div class="cells">${cells.map(([label, value, note]) => `<div><p>${label}</p><strong>${value}</strong><p class="green">${note}</p></div>`).join('')}</div>
    <div>${claim ? `<p class="green"><strong>${claim}</strong></p>` : ''}${game.sale ? '' : `<p class="sub">${game.endText}</p>`}
    ${game.sale ? `<p class="${game.bad ? 'red' : ''}">살 만한 점수 <strong>${game.score}점</strong>, ${game.verdict}</p>` : ''}</div>
    <div class="buttons">${link(game, '스팀에서 보기', 'class="steam"')}</div>`;
}

function records(game, history, seasons) {
  const name = (day) => seasonName(seasons, day) ?? '개별 할인';
  const rows = history.map((r, i) => ({ ...r, first: i === 0, live: i === history.length - 1 && game.sale })).filter((r) => r.discount > 0).reverse();
  return `<table><thead><tr><th scope="col">할인 행사</th><th scope="col">확인한 날</th><th scope="col">할인</th><th scope="col">가격</th></tr></thead><tbody>${
    rows.map((r) => `<tr><th scope="row">${esc(name(r.day))}${r.live ? ' (진행 중)' : ''}</th><td>${r.text.replaceAll('-', '.')}${r.first ? ' 이전부터' : ''}</td><td>${r.discount}%</td><td>${cash(r.price)}</td></tr>`).join('')
    || '<tr><td colspan="4">아직 기록된 할인이 없어요.</td></tr>'}</tbody></table>`;
}

function drawGraph(box, history) {
  const first = history[0].day;
  const start = Math.max(first, today - YEAR);
  const span = today - start;
  if (span < 1) {
    box.innerHTML = `<h3>가격 변화</h3><p class="sub">${date(toTime(first))}부터 가격을 기록하고 있어요. 내일부터 여기에 그래프가 나와요.</p>`;
    return;
  }
  const at = (day) => history.findLast((r) => r.day <= day) ?? history[0];
  const top = Math.max(...history.map((r) => r.base));
  const unit = [500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].find((u) => top / u <= 4) ?? 500000;
  const modes = {
    price: { label: '가격', max: Math.ceil((top * 1.05) / unit) * unit, step: unit, value: (r) => r.price, text: cash },
    discount: { label: '할인율', max: 100, step: 25, value: (r) => r.discount, text: (v) => `${v}%` },
  };
  let mode = 'price';
  let day = today;
  const x = (d) => ((d - start) / span) * 100;
  box.innerHTML = `<div class="row"><h3></h3><div class="chips">${Object.entries(modes).map(([id, m]) => `<button type="button" value="${id}">${m.label}</button>`).join('')}</div></div>
    <p class="sub">${first > today - YEAR ? `${date(toTime(first))}부터 기록한 가격이에요.` : '최근 1년 가격이에요.'}</p><p class="read"></p>
    <div class="line" role="img" aria-label="가격과 할인율 변화. 자세한 값은 아래 표에 있습니다."></div>`;
  const line = box.querySelector('.line');

  function draw() {
    const { max, step, value, text, label } = modes[mode];
    const y = (v) => 100 - (v / max) * 100;
    let path = `M0 ${y(value(at(start)))}`;
    for (const r of history) if (r.day > start) path += `H${x(r.day)}V${y(value(r))}`;
    path += 'H100';
    let html = '';
    for (let v = 0; v <= max; v += step) html += `<div class="y" style="top:${y(v)}%"><span>${text(v)}</span></div>`;
    for (const [d, move] of span < 3 ? [[start, 0], [today, -100]] : [[start, 0], [start + Math.round(span / 2), -50], [today, -100]]) {
      html += `<span class="x" style="left:${x(d)}%;transform:translateX(${move}%)">${date(toTime(d))}</span>`;
    }
    const spot = at(day);
    line.innerHTML = `${html}<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${path}V100H0Z"></path><path d="${path}"></path></svg>
      <div class="cursor" style="left:${x(day)}%"></div><span class="point" style="left:${x(day)}%;top:${y(value(spot))}%"></span>`;
    box.querySelector('h3').textContent = `${label} 변화`;
    box.querySelector('.read').innerHTML = `<strong>${text(value(spot))}</strong> ${day === today ? '오늘' : date(toTime(day))}, ${spot.discount ? `${spot.discount}% 할인` : '할인 없음'}`;
    for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', b.value === mode);
  }
  const move = (e) => {
    const area = line.getBoundingClientRect();
    day = start + Math.round(Math.max(0, Math.min(1, (e.clientX - area.left) / area.width)) * span);
    draw();
  };
  box.querySelector('.chips').addEventListener('click', ({ target }) => { if (target.value) { mode = target.value; draw(); } });
  line.addEventListener('pointermove', move);
  line.addEventListener('pointerdown', move);
  line.addEventListener('pointerleave', () => { day = today; draw(); });
  draw();
}

/* ---------- 홈 오른쪽의 가격 추적 카드 ---------- */
export async function showTracker(box, game, seasons, [cover, maker] = []) {
  box.dataset.id = game.appid;
  const history = await getHistory(game);
  if (box.dataset.id !== String(game.appid)) return;
  const days = history.length ? today - history[0].day : 0;
  const low = days >= 30 ? Math.min(...history.map((r) => r.price)) : null; // 한 달은 쌓여야 최저가라고 부른다
  const tags = [...game.genres.slice(0, 2), game.korean ? '한국어 지원' : '한국어 없음'];
  const cell = (label, value, note = '', style = '') => `<div class="${style}"><p>${label}</p><strong>${value}</strong><p>${note}</p></div>`;
  box.innerHTML = `<div class="who">${image({ image: cover || game.image })}<div><h3>${esc(game.name)}</h3><p>${esc(maker || game.rating)}</p><div class="tags">${tags.map((t) => `<span>${t}</span>`).join('')}</div></div>
    <div class="cells">${cell('현재가', won(game), game.sale ? `(-${game.discount}%)` : '', 'cur')}${game.sale ? cell('정가', cash(game.base), '', 'was') : ''}${
      low !== null ? cell('기록 최저가', cash(low), game.price <= low ? '(현재 최저가!)' : '', 'low') : game.sale ? cell('할인 마감', game.ends ? dday(game.ends) : '미정', game.ends ? `(${date(game.ends)})` : '', 'low') : ''}</div></div>
    ${history.length ? steps(game, history, seasons, low) : `<p class="sub">${game.endText}</p>`}
    <p class="foot"><span>${[history.length && `${date(toTime(history[0].day))}부터 기록 중`, game.sale && `살 만한 점수 ${game.score}점, ${game.verdict}`].filter(Boolean).join(' • ')}</span><span><a href="game.html?id=${game.appid}">자세히</a> ${link(game, '스팀에서 보기 ↗')}</span></p>`;
}

// 순위에는 있지만 살 수 없어서 가격 정보가 없는 게임
export function showLocked(box, game, [cover, maker] = []) {
  box.dataset.id = game.appid;
  box.innerHTML = `<div class="who">${image({ image: cover })}<div><h3>${esc(game.name)}</h3>${maker ? `<p>${esc(maker)}</p>` : ''}<p>최고 ${num(game.peak)}명 동시접속</p></div></div>
    <p class="locked">지금은 스팀에서 살 수 없는 게임이라 가격 기록이 없어요.</p>
    <p class="foot"><span>살 수 있게 되면 가격을 기록하기 시작해요.</span><span>${link(game, '스팀에서 보기 ↗')}</span></p>`;
}

function steps(game, history, seasons, low) {
  const start = Math.max(history[0].day, today - YEAR);
  const span = Math.max(1, today - start);
  const list = history.filter((r, i) => !history[i + 1] || history[i + 1].day > start).slice(-5);
  const x = (day) => (Math.max(0, day - start) / span) * 100;
  const prices = [...list.map((r) => r.price), game.base];
  const top = Math.max(...prices);
  const floor = Math.min(...prices) * 0.7;
  const y = (v) => 12 + ((top - v) / (top - floor || 1)) * 88;
  let path = `M0 ${y(list[0].price)}`;
  for (const r of list.slice(1)) path += `H${x(r.day)}V${y(r.price)}`;
  path += 'H100';
  const last = list.at(-1);
  const labels = list.map((r, i) => (i === list.length - 1 && list.length > 1 && x(r.day) > 80 ? '' : `<b style="left:${x(r.day)}%;top:${y(r.price)}%">${cash(r.price)}</b>`)).join('');
  const names = list.length === 1 ? `<span>${date(toTime(start))} 기록 시작</span>`
    : list.slice(0, -1).filter((r) => r.discount).map((r) => `<span style="left:${x(r.day)}%">${esc(seasonName(seasons, r.day) ?? `${date(toTime(r.day))} 할인`)}</span>`).join('');
  return `<div class="steps" role="img" aria-label="가격 변화. 지금 ${cash(last.price)}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="fill" x2="0" y2="1"><stop offset="0" stop-color="#4F8DF0" stop-opacity=".38"/><stop offset="1" stop-color="#22A06B" stop-opacity=".04"/></linearGradient><linearGradient id="stroke" gradientUnits="userSpaceOnUse" x1="0" x2="100"><stop stop-color="#3F7FE0"/><stop offset="1" stop-color="#1E9E63"/></linearGradient></defs>
    <path d="${path}V100H0Z" fill="url(#fill)"/><path class="stroke" d="${path}" stroke="url(#stroke)"/>${game.sale && list.every((r) => r.price < game.base) ? `<path class="dash gray" d="M0 ${y(game.base)}H100"/>` : ''}${low !== null ? `<path class="dash" d="M0 ${y(low)}H100"/>` : ''}</svg>
    ${labels}${game.sale && list.every((r) => r.price < game.base) ? `<b class="gray" style="left:0;top:${y(game.base)}%">정가 ${cash(game.base)}</b>` : ''}${low !== null ? `<b class="lowest" style="left:0;top:${y(low)}%">기록 최저가</b>` : ''}
    ${list.length > 1 ? `<b class="end" style="top:${y(last.price)}%">${cash(last.price)}</b>` : ''}<i style="top:${y(last.price)}%"></i></div>
    <div class="when">${names}<strong>${game.sale ? `${esc(seasonName(seasons, today) ?? '할인')} (현재)` : '현재'}</strong></div>`;
}
