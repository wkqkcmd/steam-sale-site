import { decode, historyFile, moreFile } from './format.mjs';
import { $, date, dayNumber, esc, hour, image, link, load, now, num, prepare, won } from './common.js';

const YEAR = 365;
const today = dayNumber(now);
const toDay = (text) => Date.parse(text) / 864e5;            // '2026-12-28' → 날짜 번호
const toTime = (day) => day * 864e5 - 9 * 3600e3;            // 날짜 번호 → 한국 0시
const dots = (text) => text.replaceAll('-', '.');

const fail = (text) => { $('message').textContent = text; };

function drawSummary(game, history) {
  document.title = `${game.name} 게임 정보 | 살만한가`;
  const facts = [game.popular && game.popular <= 1000 && `인기 ${num(game.popular)}위`, game.discount && `${game.score}점`, game.rating, game.korean ? '한국어 지원' : '한국어 없음'];
  const tags = [...game.genres, ...game.who, ...(game.online.length ? ['온라인'] : [])].join(', ');
  // 기록이 한 달은 쌓여야 "가장 싸다"고 말한다
  const days = history.length ? today - toDay(history[0].date) : 0;
  const recent = history.filter((r, i) => !history[i + 1] || toDay(history[i + 1].date) > today - YEAR);
  const lowest = game.discount && days >= 30 && game.price <= Math.min(...recent.map((r) => r.price));
  const claim = lowest ? (days >= YEAR ? '최근 1년 중 가장 싸요. ' : `${date(toTime(toDay(history[0].date)))} 기록을 시작한 뒤 가장 싸요. `) : '';
  $('summary').innerHTML = `${image(game)}<div><h1>${esc(game.name)}</h1><p class="sub">${facts.filter(Boolean).join(', ')}</p><p class="sub">${tags}</p>
    <div class="price">${game.discount ? `<span class="off">-${game.discount}%</span>` : ''}<span class="now">${won(game)}</span>${game.discount ? `<s>${num(game.base)}원</s>` : ''}</div>
    <p><strong>${`${claim}${game.endText}`}</strong></p>
    ${game.discount ? `<p><strong${game.bad ? ' class="red"' : ''}>${game.verdict}</strong></p>` : ''}${link(game, '스팀에서 보기', 'class="steam"')}</div>`;
  $('summary').hidden = false;
}

function drawRecords(history, seasons, game) {
  const name = (day) => seasons.find((s) => dayNumber(s.start) <= day && day < dayNumber(s.end))?.name ?? '개별 할인';
  const rows = history.map((r, i) => ({ ...r, first: i === 0, live: i === history.length - 1 && game.discount > 0 })).filter((r) => r.discount > 0).reverse();
  $('rows').innerHTML = rows.map((r) => `<tr><th scope="row">${esc(name(toDay(r.date)))}${r.live ? ' (진행 중)' : ''}</th><td>${dots(r.date)}${r.first ? ' 이전부터' : ''}</td><td>${r.discount}%</td><td>${num(r.price)}원</td></tr>`).join('')
    || '<tr><td colspan="4">아직 기록된 할인이 없어요.</td></tr>';
  $('records').hidden = false;
}

function drawGraph(history) {
  if (!history.length) return;
  const first = toDay(history[0].date);
  const start = Math.max(first, today - YEAR);
  const span = today - start;
  $('graph').hidden = false;
  $('graph-title').textContent = '가격 변화';
  if (span < 1) {
    $('since').textContent = `${date(toTime(first))}부터 가격을 기록하고 있어요. 내일부터 여기에 그래프가 나와요.`;
    return;
  }
  $('since').textContent = first > today - YEAR ? `${date(toTime(first))}부터 기록한 가격이에요. 그 전 가격은 아직 없어요.` : '최근 1년 가격이에요.';
  const at = (day) => history.findLast((r) => toDay(r.date) <= day) ?? history[0];
  const top = Math.max(...history.map((r) => r.base));
  const unit = [1000, 2000, 5000, 10000, 20000, 50000, 100000].find((u) => top / u <= 4) ?? 200000;
  const modes = {
    price: { label: '가격', max: Math.ceil((top * 1.05) / unit) * unit, step: unit, value: (r) => r.price, text: (v) => `${num(v)}원` },
    discount: { label: '할인율', max: 100, step: 25, value: (r) => r.discount, text: (v) => `${v}%` },
  };
  let mode = 'price';
  let day = today;
  const x = (d) => ((d - start) / span) * 100;

  function draw() {
    const { max, step, value, text, label } = modes[mode];
    const y = (v) => 100 - (v / max) * 100;
    $('graph-title').textContent = `${label} 변화`;
    let path = `M0 ${y(value(at(start)))}`;
    for (const r of history) if (toDay(r.date) > start) path += `H${x(toDay(r.date))}V${y(value(r))}`;
    let html = '';
    for (let v = 0; v <= max; v += step) html += `<div class="y" style="top:${y(v)}%"><span>${text(v)}</span></div>`;
    // 날짜 글자가 겹치지 않게 처음, 중간, 끝만 적는다
    for (const [d, move] of span < 3 ? [[start, 0], [today, -100]] : [[start, 0], [start + Math.round(span / 2), -50], [today, -100]]) {
      html += `<span class="x" style="left:${x(d)}%;transform:translateX(${move}%)">${date(toTime(d))}</span>`;
    }
    const now = at(day);
    html += `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}H100"></path></svg>
      <div class="cursor" style="left:${x(day)}%"></div><span class="point" style="left:${x(day)}%;top:${y(value(now))}%"></span>`;
    $('line').innerHTML = html;
    $('read').innerHTML = `<strong>${text(value(now))}</strong> ${day === today ? '오늘' : date(toTime(day))}, ${now.discount ? `${now.discount}% 할인` : '할인 없음'}`;
    for (const b of $('modes').children) b.setAttribute('aria-pressed', b.value === mode);
  }
  const move = (e) => {
    const box = $('line').getBoundingClientRect();
    day = start + Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * span);
    draw();
  };
  $('modes').innerHTML = Object.entries(modes).map(([id, m]) => `<button type="button" value="${id}">${m.label}</button>`).join('');
  $('modes').addEventListener('click', ({ target }) => { if (target.value) { mode = target.value; draw(); } });
  $('line').addEventListener('pointermove', move);
  $('line').addEventListener('pointerdown', move);
  $('line').addEventListener('pointerleave', () => { day = today; draw(); });
  $('line').hidden = $('read').hidden = false;
  draw();
}

async function main() {
  const id = Number(new URLSearchParams(location.search).get('id'));
  const pick = ({ updated, games }) => ({ updated, found: games.find((row) => (row.appid ?? row[0]) === id) });
  let { updated, found } = pick(await load('games'));
  if (!found && id > 0) ({ updated, found } = pick(await load(moreFile(id))));
  if (!found) return fail('이 게임의 정보가 없어요. 게임 목록에서 다시 골라 주세요.');
  const game = prepare(decode(found));
  const [history, seasons] = await Promise.all([found.free || found[4] === 0 ? [] : load(historyFile(id)).then((book) => (book[id] ?? []).map(([day, price, base, discount]) => ({ date: day, price, base, discount }))).catch(() => []), load('sales').catch(() => [])]);
  $('message').hidden = true;
  $('updated').textContent = `${date(updated)} ${hour(updated)}쯤 확인한 가격이에요.`;
  drawSummary(game, history);
  if (game.free) return; // 무료 게임은 가격 기록이 없다
  drawGraph(history);
  drawRecords(history, seasons, game);
}
main().catch((err) => { console.error(err); fail('정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'); });
