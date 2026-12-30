// 인기 순위 페이지의 순위 계산과 카드 모양. scripts/pages.mjs(미리 만들기)와 rank.js(화면)가 함께 쓴다
import { cash, date, dday, esc, heart, link, num, page, won } from './common.js';

const DAY = 864e5;
const time = (start) => Date.parse(`${start}T00:00:00+09:00`);
const monthOf = (start) => new Date(Date.parse(start) + 3 * DAY).toISOString().slice(0, 7); // 한 주는 나흘 이상 들어 있는 달로 친다
const shift = (start, weeks) => new Date(Date.parse(start) + weeks * 7 * DAY).toISOString().slice(0, 10);

export const weekName = (start) => `${date(time(start))} ~ ${date(time(start) + 6 * DAY)}`;
export const monthName = (month) => `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`;
export const starts = (weeks) => Object.keys(weeks).sort().reverse();
// 자료가 시작되는 달은 앞쪽 주가 빠져 있을 수 있어서 뺀다
export function months(weeks) {
  const all = starts(weeks);
  const cut = monthOf(shift(all.at(-1), -1));
  return [...new Set(all.map(monthOf))].filter((month) => month !== cut);
}
export const counting = (weeks, month) => monthOf(shift(starts(weeks)[0], 1)) === month; // 아직 안 끝난 달

// 스팀은 월간 판매 순위를 내지 않는다. 주마다 1위는 1점, 2위는 1/2점, 3위는 1/3점을 주고 더한다
// (판매 수익은 위로 갈수록 크게 벌어져서, 순위 차이를 똑같이 치면 실제와 멀어진다)
function monthly(weeks, month, region, has) {
  const score = new Map();
  for (const start of starts(weeks).filter((s) => monthOf(s) === month)) {
    (weeks[start][region] ?? []).filter(([id]) => has(id)).forEach(([id], i) => score.set(id, (score.get(id) ?? 0) + 1 / (i + 1)));
  }
  return [...score].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 100).map(([id]) => [id]);
}
// [[게임 번호, 몇 주 연속, 순위 변화]]. 변화는 지난번에 없었으면 null, 견줄 순위가 없으면 undefined
export function sales(weeks, when, region, has) {
  const month = when.length === 7;
  const pick = (key) => (month ? monthly(weeks, key, region, has) : (weeks[key]?.[region] ?? []).filter(([id]) => has(id)));
  const all = months(weeks);
  const last = month ? all[all.indexOf(when) + 1] : shift(when, -1);
  const before = new Map((last ? pick(last) : []).map(([id], i) => [id, i]));
  return pick(when).map(([id, run], i) => [id, run, !before.size ? undefined : before.has(id) ? before.get(id) - i : null]);
}

const moved = (n) => (n === undefined ? '' : n === null ? '<b class="orange">NEW</b>' : !n ? ''
  : `<b class="${n > 0 ? 'green' : 'red'}"><span class="hide">${n > 0 ? '오름' : '내림'}</span>${n > 0 ? '▲' : '▼'}${Math.abs(n)}</b>`);
const feel = (game) => (game.lack || game.few ? '' : `<span>긍정 ${game.positive}%</span>`);
const ART = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/';
// 세로 그림 밑에 순위 변화와 가격. 한국 스팀에서 살 수 없거나 아직 우리 데이터에 없는 게임은 이름과 그림만 있다(lack: 가격 대신 쓸 글자). n이 0이면 순위 번호를 쓰지 않는다. left가 참이면 할인율 옆에 남은 날(D-6)을 쓰고 가격은 그 밑에 둔다
export function card(game, n, note = '', move, left = false) {
  const inner = `<img src="${esc(game.cover ? `${ART}${game.appid}/${game.cover}` : game.image ?? '')}" alt="" loading="lazy"${game.cover ? '' : ' class="wide-art"'}>${n ? `<span class="n">${n}</span>` : ''}<h4>${esc(game.name)}</h4>`;
  const off = game.sale ? `<span class="off">-${game.discount}%</span>` : '';
  const more = left ? `<p class="info-line">${off}${game.sale && game.ends ? `<span class="dd${game.urgent ? ' red' : ''}">${dday(game.ends)}</span>` : ''}</p>` : `<p class="info-line">${moved(move)}${note}</p>`;
  if (game.lack) return `<li>${link(game, `${inner}${more}<p class="cost"><strong>${game.lack}</strong></p>`, `title="${esc(game.name)}"`)}</li>`;
  return `<li><a href="${page(game)}" data-tip="${game.appid}">${inner}${more}<p class="cost"${game.sale && game.ends ? ` data-ends="${game.ends}" data-base="${game.base}"` : ''}>${left ? '' : off}<span>${game.sale ? `<s>${cash(game.base)}</s> ` : ''}<strong>${won(game)}</strong></span></p></a>${heart(game)}</li>`;
}
export const nowCards = (rows, find) => rows.filter(([id]) => find(id)).map(([id, now, peak], i) => card(find(id), i + 1, `<span>현재 ${num(now)}명</span><span>오늘<i> 최고</i> ${num(Math.max(now, peak))}명</span>`)).join('');
export const todayCards = (ids, find) => ids.filter(find).map((id, i) => card(find(id), i + 1, feel(find(id)))).join('');
export const salesCards = (weeks, when, region, find) => sales(weeks, when, region, find).map(([id, run, move], i) => card(find(id), i + 1, run > 1 ? `<span>${num(run)}주 연속</span>` : run ? '' : feel(find(id)), move)).join('');

// 월별 인기 신작. [[게임 번호, 출시 시각(초)]]가 골드, 실버, 브론즈 차례로 들어 있다
export const monthCards = (tiers, find) => ['골드', '실버', '브론즈'].map((level, i) => {
  const cards = tiers[i].map(([id, time]) => [find(id), time]).filter(([g]) => g).sort(([a], [b]) => (a.popular || 1e9) - (b.popular || 1e9)).map(([g, time]) => card(g, 0, `<span>${date(time * 1000)} 출시</span>`)).join('');
  return cards && `<h3>${level}</h3><ul class="picks">${cards}</ul>`;
}).join('');
const thisYear = `${new Date(Date.now() + 9 * 3600e3).getUTCFullYear()}년 `;
// 스팀이 적어 둔 출시일 글자를 쓴다. 올해 날짜면 연도를 뺀다
export const releaseCards = (rows, find, after = '') => rows.filter(([id]) => find(id)).map(([id, text]) => card(find(id), 0, `<span>${esc(/일$/.test(text) ? text.replace(thisYear, '') : text)}${/일$/.test(text) ? after : ''}</span>`)).join('');
