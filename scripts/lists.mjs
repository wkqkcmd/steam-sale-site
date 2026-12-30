// 세일 특가와 신작 페이지에 쓸 스팀 목록과 세로 그림을 받아 data/lists.json, data/covers.json에 저장한다. API 키가 필요 없다.
//   node scripts/lists.mjs
// collect.mjs 다음에 돌린다 (하루 1번). 하나를 못 받으면 전에 받은 것을 쓴다.
import { GENRE_NAMES, decode } from '../format.mjs';
import { prepare } from '../common.js';
import { SORTS } from '../filters.js';
import { SHELVES, SIZE } from '../shelves.js';
import { KR, ask, attempt, describe, enough, read, save, search } from './steam.mjs';

const DAY = 864e5;
const games = (await read('games.json')).games.map((row) => prepare(decode(row)));
const known = new Set(games.map((g) => g.appid));
const old = await read('lists.json', {});

// "2026년 10월 22일"만 날짜로 바꾼다. "2027년 1분기", "발표 예정"은 날짜가 없다
const dated = (text) => { const m = text.match(/^(\d+)년 (\d+)월 (\d+)일$/); return m ? Date.UTC(m[1], m[2] - 1, m[3]) : null; };
const ids = (rows) => rows.map(([id]) => id);

const hotRows = await attempt('할인 판매 순위', async () => enough(await search('filter=topsellers&specials=1', 500), '할인 판매 순위'), null);
const hot = hotRows ? ids(hotRows) : old.hot ?? [];
const freshSale = hotRows ? ids(hotRows.filter(([, text]) => dated(text) > Date.now() - 183 * DAY)) : old.freshSale ?? [];
const free = await attempt('기간 한정 무료', async () => ids(await search('maxprice=free&specials=1', 100)), []);
const latest = await attempt('새로 나온 게임', async () => enough(await search('filter=popularnew&sort_by=Released_DESC', 100), '새로 나온 게임', 30), old.latest ?? []);
const coming = await attempt('출시 예정', async () => enough(await search('filter=popularcomingsoon', 100), '출시 예정', 30).filter(([, text]) => dated(text)).sort((a, b) => dated(a[1]) - dated(b[1])), old.coming ?? []);
const wish = await attempt('기대작', async () => enough(await search('filter=popularwishlist', 100), '기대작', 30), old.wish ?? []);

// 월별 인기 신작. 스팀이 다음 달 중순쯤 발표한다. 지난 12달을 두고, 최근 두 달만 다시 받는다. 등급: 1 골드, 2 실버, 3 브론즈
const months = {};
await attempt('월별 인기 신작', async () => {
  const today = new Date();
  for (let back = 0; back < 13; back++) {
    const first = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1);
    const name = new Date(first).toISOString().slice(0, 7);
    if (back > 2 && old.months?.[name]) { months[name] = old.months[name]; continue; }
    const { top_combined_app_and_dlc_releases: rows = [] } = await ask('ISteamChartsService/GetMonthTopAppReleases', { rtime_month: first / 1000, include_dlc: false, top_results_limit: 50 });
    if (rows.length) months[name] = [1, 2, 3].map((n) => rows.filter((r) => r.app_release_rank === n && r.appid).map((r) => [r.appid, r.rtime_release]));
    else if (old.months?.[name]) months[name] = old.months[name];
  }
});
for (const [name, rows] of Object.entries(old.months ?? {})) if (!months[name] && process.exitCode) months[name] = rows;

const lists = { hot, freshSale, free, latest, coming, wish, months };
// 세로 그림은 인기 게임과 각 탭의 첫 쪽에 나오는 게임만 받는다. 나머지는 가로 그림을 쓴다
const first = (list) => list.slice(0, SIZE).map((g) => g.appid);
const shown = [
  ...games.filter((g) => g.popular && g.popular <= 2000).map((g) => g.appid),
  ...Object.values(SHELVES.sale).flatMap((t) => (t.options ?? [[]]).flatMap(([value]) => first(t.pick(games, value, lists)))),
  ...[games, ...GENRE_NAMES.map((name) => games.filter((g) => g.genres.includes(name)))].flatMap((some) => Object.values(SORTS).flatMap(([, rule]) => first([...some].sort((a, b) => rule(a, b) || 0)))),
  ...hot, ...free, ...[latest, coming, wish].flatMap(ids), ...Object.values(months).flat(2).map(([id]) => id),
];
const { covers, extra, skip } = await describe(shown, known, { ...old, covers: await read('covers.json', {}) });
await save('covers.json', covers);
await save('lists.json', { ...lists, extra, skip });
console.log(`목록 저장: 할인 판매 ${hot.length}, 신작 할인 ${freshSale.length}, 무료 ${free.length}, 새로 나옴 ${latest.length}, 예정 ${coming.length}, 기대작 ${wish.length}, 월별 ${Object.entries(months).map(([k, v]) => `${k}:${v.flat().length}`).join(' ')}, 그림 ${Object.keys(covers).length}/${new Set(shown).size}, 뺀 것 ${skip.length}`);
