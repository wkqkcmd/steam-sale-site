// 스팀의 올해 결산(인기 신작, 최다 판매, 최다 플레이)과 스팀 어워드를 받아 data/year.json에 저장한다. API 키가 필요 없다.
//   node scripts/year.mjs
// 결산은 1월에 최종본으로 바뀌고 어워드 수상작은 1월 3일에 나온다. 그래서 1월 말까지 매일 다시 받고, 그 뒤에는 저장한 것을 그대로 쓴다.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const YEAR = 2026; // 다음 해 결산을 만들 때 바꾼다
const FILE = fileURLToPath(new URL('../data/year.json', import.meta.url));
const TIERS = [4, 1, 2, 3]; // 스팀이 쓰는 등급 번호: 플래티넘, 골드, 실버, 브론즈
const CONTEXT = { language: 'koreana', country_code: 'KR' };

const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${new URL(url).pathname}: 응답 코드 ${res.status}`);
  return res;
};
const ask = async (method, query) => (await get(`https://api.steampowered.com/${method}/v1/?input_json=${encodeURIComponent(JSON.stringify(query))}`)).json();

if (Date.now() > Date.UTC(YEAR + 1, 1, 1)) {
  console.log(`${YEAR}년 결산은 끝났어요. 저장한 것을 그대로 써요`);
  process.exit();
}
const old = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{}'));

// 결산. 등급 안에서는 순위가 없다. 번호가 0인 것은 스팀이 가린 게임이다
const charts = (await ask('ISteamChartsService/GetYearTopAppReleases', { rtime_year: Date.UTC(YEAR, 0, 1) / 1000 })).response ?? {};
const tiers = (rows = []) => TIERS.map((n) => [...new Set(rows.filter((r) => r.app_release_rank === n && r.appid).map((r) => r.appid))]);
const kind = (type, from = charts) => tiers(from.top_app_list?.filter((r) => r.type === type));
const lists = { fresh: tiers(charts.top_combined_app_and_dlc_releases), sold: kind(1), played: kind(2) };
for (const [name, list] of Object.entries(lists)) {
  if (list.some((ids) => ids.length < 5)) throw new Error(`결산 목록이 너무 적어요 (${name}: ${list.map((ids) => ids.length)})`);
}

// 인기 순위 페이지의 연간 판매에서 지난해도 본다
const before = { year: YEAR - 1, sold: kind(1, (await ask('ISteamChartsService/GetYearTopAppReleases', { rtime_year: Date.UTC(YEAR - 1, 0, 1) / 1000 })).response) };
if (before.sold.some((ids) => ids.length < 5)) throw new Error('지난해 결산 목록이 너무 적어요');

// 스팀 어워드는 따로 주는 주소가 없어서 페이지 안의 자료를 읽는다. 못 읽으면 저장한 것을 그대로 쓴다
let awards = old.year === YEAR ? old.awards : undefined;
let failed = false;
try {
  const text = (await (await get(`https://store.steampowered.com/steamawards/${YEAR}?l=koreana&cc=kr`)).text()).replace(/\\+(?=")/g, '');
  const found = text.split(/(?="voteid":)/).slice(1).map((part) => ({
    title: part.match(/"title":"([^"]+)"/)?.[1],
    ends: Number(part.match(/"end_time":(\d+)/)?.[1]),
    ids: [...(part.match(/"app_discounts":\[(.*?)\]/)?.[1] ?? '').matchAll(/"appid":(\d+)/g)].map((m) => Number(m[1])),
    winner: Number(part.match(/"winner_appid":(\d+)/)?.[1]) || 0,
  })).filter((a) => a.title && a.ends && a.ids.length);
  if (found.length < 8) throw new Error(`부문이 너무 적어요 (${found.length}개)`);
  awards = found;
} catch (err) {
  failed = true;
  console.error(`스팀 어워드: ${err.message}`);
}

// 세로 그림은 모든 게임에서 받는다. 이름은 우리 데이터에 없는 게임만 쓴다. 추가 콘텐츠, 성인 전용, 한국 스팀에 없는 게임은 뺀다
const known = new Set(JSON.parse(await readFile(new URL('../data/games.json', import.meta.url), 'utf8')).games.map((g) => g[0]));
const ids = [...new Set([...Object.values(lists).flat(2), ...before.sold.flat(), ...(awards ?? []).flatMap((a) => [...a.ids, a.winner])])].filter(Boolean);
const covers = {};
const extra = {};
for (let i = 0; i < ids.length; i += 100) {
  const answer = await ask('IStoreBrowseService/GetItems', { ids: ids.slice(i, i + 100).map((appid) => ({ appid })), context: CONTEXT, data_request: { include_assets: true, include_basic_info: true } });
  for (const item of answer.response?.store_items ?? []) {
    const adult = (item.content_descriptorids ?? []).some((id) => id === 3 || id === 4);
    const { asset_url_format: format, hero_capsule: tall, library_capsule: library, header } = item.assets ?? {};
    const file = tall ?? library ?? header;
    if (item.success !== 1 || item.type !== 0 || adult || !file) continue;
    covers[item.appid] = `https://shared.akamai.steamstatic.com/store_item_assets/${format.replace('${FILENAME}', file)}`;
    if (!known.has(item.appid)) extra[item.appid] = item.name;
  }
}
if (Object.keys(covers).length < ids.length / 2) throw new Error(`그림이 너무 적게 왔어요 (${Object.keys(covers).length}/${ids.length})`);

await writeFile(`${FILE}.tmp`, JSON.stringify({ year: YEAR, ...lists, before, awards: awards ?? [], covers, extra }) + '\n');
await rename(`${FILE}.tmp`, FILE);
console.log(`${YEAR}년 결산 저장: ${Object.entries(lists).map(([k, v]) => `${k} ${v.flat().length}`).join(', ')}, 어워드 ${awards?.length ?? 0}개, 그림 ${Object.keys(covers).length}/${ids.length}개`);
if (failed) process.exitCode = 1;
