// 접속자, 오늘 판매, 주간 판매 순위를 받아 data/charts.json과 data/weeks.json에 저장한다. API 키가 필요 없다.
//   node scripts/rank.mjs
// 하루 4번 돈다. 처음에는 지난 주간 순위를 한꺼번에 받고, 그 뒤로는 없는 주만 받는다. 하나를 못 받으면 전에 받은 것을 쓴다.
import { KR, ask, attempt, describe, enough, read, save, search } from './steam.mjs';

const WEEK = 604800;
const KEEP = 57; // 13달치. 12달 전까지 월간 순위를 만들 수 있다

const known = new Set((await read('games.json')).games.map((g) => g[0]));
const old = await read('charts.json', {});
const weeks = await read('weeks.json', {}); // { 주 시작 날짜: { kr: [[게임 번호, 몇 주 연속]], world: [...] } }

const now = await attempt('접속자', async () => enough((await ask('ISteamChartsService/GetGamesByConcurrentPlayers', { context: KR })).ranks ?? [], '접속자 순위').map((r) => [r.appid, r.concurrent_in_game, r.peak_in_game]), old.now ?? []);
const today = await attempt('오늘 판매', async () => enough((await search('filter=topsellers', 100)).map(([id]) => id), '오늘 판매 순위'), old.today ?? []);

const day = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 10);
const weekly = async (region, start) => {
  const answer = await ask('IStoreTopSellersService/GetWeeklyTopSellers', { ...(region === 'kr' && { country_code: 'KR' }), context: KR, page_count: 100, ...(start && { start_date: start }) });
  if (start && answer.start_date !== start) throw new Error(`다른 주가 왔어요 (${day(start)})`);
  return { start: answer.start_date, ranks: enough(answer.ranks ?? [], '주간 판매 순위').map((r) => [r.appid, r.consecutive_weeks ?? 1]) };
};
await attempt('주간 판매', async () => {
  const { start } = await weekly('kr');
  const want = Array.from({ length: KEEP }, (_, i) => start - i * WEEK);
  const need = want.flatMap((at) => ['kr', 'world'].filter((region) => !weeks[day(at)]?.[region]).map((region) => [region, at]));
  // 한꺼번에 몰아서 부르지 않는다
  for (let i = 0; i < need.length; i += 4) {
    await Promise.all(need.slice(i, i + 4).map(async ([region, at]) => { (weeks[day(at)] ??= {})[region] = (await weekly(region, at)).ranks; }));
  }
  for (const key of Object.keys(weeks)) if (key < day(want.at(-1))) delete weeks[key];
});

if (!now.length && !today.length) throw new Error('받은 순위가 없어요');
const ids = [...now.map((r) => r[0]), ...today, ...Object.values(weeks).flatMap((w) => [...w.kr ?? [], ...w.world ?? []].map((r) => r[0]))];
const more = await describe(ids, known, old);
await save('weeks.json', Object.fromEntries(Object.entries(weeks).sort(([a], [b]) => (a < b ? 1 : -1))));
await save('charts.json', { updated: process.exitCode && old.updated ? old.updated : new Date().toISOString(), now, today, ...more });
console.log(`순위 저장: 접속자 ${now.length}, 오늘 판매 ${today.length}, 주간 ${Object.keys(weeks).length}주, 그림 ${Object.keys(more.covers).length}, 뺀 것 ${more.skip.length}`);
