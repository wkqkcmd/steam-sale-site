// 스팀 공개 데이터를 받아 data/ 폴더에 저장한다. API 키와 설치할 패키지가 필요 없다.
//   node scripts/collect.mjs           전부 수집 (하루 1번)
//   node scripts/collect.mjs ranking   인기 순위만 수집
//   node scripts/collect.mjs new       신작만 수집
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { aboutFile, decode, encode, historyFile } from '../format.mjs';

const DATA = new URL('../data/', import.meta.url);
const MIN_REVIEWS = 100;   // 리뷰가 이만큼 있거나 인기 순서가 MIN_POPULAR 안인 게임만 저장한다
const MIN_POPULAR = 1000;
const POPULAR_PAGES = 5;   // 인기 순서를 받을 페이지 수 (1페이지에 1,000개)
const NEW_DAYS = 60;       // 출시 후 며칠까지 신작으로 볼지
const IMAGE = 'https://shared.akamai.steamstatic.com/store_item_assets/';

// 스팀 태그 번호 → 사이트 장르
const GENRES = {
  FPS: [1663],
  추리: [5613, 8369],
  공포: [1667, 1721, 3978],
  RPG: [122, 1754, 4231, 4434, 4474, 10695, 17305, 21725],
  전략: [9, 1676, 1741, 4364, 17305],
  시뮬레이션: [599, 10235, 16598, 26921, 35079, 87918, 220585, 1100687],
  로그라이크: [1716, 3959, 42804, 454187, 1091588],
  퍼즐: [1664, 5537],
  인디: [492],
  액션: [19, 4106, 4231, 42804],
  어드벤처: [21, 4106],
  캐주얼: [597],
  생존: [1662, 3978],
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const unique = (list) => [...new Set(list)];
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜

async function getJson(url, tries = 3) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`응답 코드 ${res.status}`);
      return await res.json();
    } catch (err) {
      if (n >= tries) throw new Error(`${new URL(url).pathname}: ${err.message}`);
      await wait(n * 5000);
    }
  }
}

async function load(name, fallback) {
  try {
    return JSON.parse(await readFile(new URL(name, DATA), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err; // 깨진 파일을 빈 값으로 덮어쓰지 않도록 멈춘다
  }
}

// 쓰는 도중 멈춰도 이전 파일이 남도록 임시 파일에 쓰고 이름을 바꾼다
async function save(name, value) {
  const path = fileURLToPath(new URL(name, DATA));
  await writeFile(`${path}.tmp`, typeof value === 'string' ? value : JSON.stringify(value) + '\n');
  await rename(`${path}.tmp`, path);
}

// 여러 요청을 4개씩 동시에 보낸다
async function parallel(jobs) {
  const results = [];
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i]();
      await wait(250);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return results;
}

const DETAILS = {
  include_tag_count: 20, include_reviews: true, include_release: true,
  include_assets: true, include_supported_languages: true, include_basic_info: true,
};
const CONTEXT = { language: 'koreana', country_code: 'KR' };
const ask = (method, query) => getJson(`https://api.steampowered.com/${method}/v1/?input_json=${encodeURIComponent(JSON.stringify({ ...query, context: CONTEXT }))}`);

async function getItems(appids, details = DETAILS) {
  const chunks = [];
  for (let i = 0; i < appids.length; i += 100) chunks.push(appids.slice(i, i + 100));
  const answers = await parallel(chunks.map((ids) => () => ask('IStoreBrowseService/GetItems', {
    ids: ids.map((appid) => ({ appid })),
    data_request: details,
  })));
  const found = new Map();
  for (const json of answers) {
    for (const item of json?.response?.store_items ?? []) {
      if (item.success === 1 && item.name) found.set(item.appid, item);
    }
  }
  if (found.size < appids.length / 2) throw new Error(`게임 정보가 너무 적게 왔어요 (${found.size}/${appids.length})`);
  return found;
}

// 상점의 출시된 게임 목록 한 페이지. 순서 2는 빠짐없이 훑을 때, 10은 인기순
async function listPage(sort, page, details) {
  const json = await ask('IStoreQueryService/Query', {
    query: { start: page * 1000, count: 1000, sort, filters: { released_only: true, type_filters: { include_games: true } } },
    data_request: details,
  });
  return { total: json?.response?.metadata?.total_matching_records ?? 0, items: json?.response?.store_items ?? [] };
}
const range = (from, to) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

// 받은 정보가 크므로(수백 MB) 페이지마다 필요한 값만 남긴다
async function listAll() {
  const seen = new Set();
  const games = new Map();
  const keep = ({ items }) => {
    for (const item of items) {
      seen.add(item.appid);
      if (isWanted(item)) games.set(item.appid, toGame(item));
    }
  };
  const first = await listPage(2, 0, DETAILS);
  keep(first);
  await parallel(range(1, Math.ceil(first.total / 1000)).map((page) => async () => keep(await listPage(2, page, DETAILS))));
  // 인기순은 뒤쪽 페이지에서 중복과 누락이 많아 앞부분만 쓴다
  const top = await parallel(range(0, POPULAR_PAGES).map((page) => () => listPage(10, page, {})));
  const popular = unique(top.flatMap((page) => page.items).map((item) => item.appid));
  if (first.total < 50000 || seen.size < first.total * 0.95 || popular.length < 1000) {
    throw new Error(`전체 목록이 덜 왔어요 (${seen.size}/${first.total}, 인기 ${popular.length})`);
  }
  console.log(`상점 게임 ${seen.size}/${first.total}개 확인`);
  return { seen, games, popular };
}

// 스팀 상점의 검색 목록에서 게임 번호만 꺼낸다
async function searchStore(filter, pages) {
  const ids = [];
  for (let page = 0; page < pages; page++) {
    const json = await getJson(`https://store.steampowered.com/search/results/?query&start=${page * 100}&count=100&category1=998&cc=kr&l=korean&infinite=1&json=1&${filter}`);
    for (const m of (json?.results_html ?? '').matchAll(/data-ds-appid="(\d+)"/g)) ids.push(Number(m[1]));
    await wait(2000);
  }
  if (!ids.length) throw new Error(`검색 목록이 비어 있어요 (${filter})`);
  return unique(ids);
}

// 설명에 섞인 &amp; 같은 표기를 글자로 되돌리고 줄바꿈을 없앤다
const SIGNS = { amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ', apos: "'", '#39': "'" };
const clean = (text = '') => text.replace(/&(amp|quot|lt|gt|nbsp|apos|#39);/g, (_, sign) => SIGNS[sign]).replace(/\s+/g, ' ').trim();

const isGame = (item) => item.type === 0;
const hasPrice = (item) => item.is_free || Boolean(item.best_purchase_option); // 한국에서 살 수 없는 게임은 뺀다
// 3: 성인 전용 성적 콘텐츠, 4: 잦은 노출
const isAdult = (item) => (item.content_descriptorids ?? []).some((id) => id === 3 || id === 4);

const isWanted = (item) => Boolean(item.name) && isGame(item) && !isAdult(item) && hasPrice(item);

function toGame(item) {
  const has = (...ids) => ids.some((id) => item.categories?.supported_player_categoryids?.includes(id));
  const tags = (item.tags ?? []).map((tag) => tag.tagid);
  // 멀티플레이어인데 협동·대전 구분이 비어 있으면 유저 태그로 채운다 (예: 카운터 스트라이크 2)
  const tagged = (...ids) => tags.some((id) => ids.includes(id));
  const vague = has(1, 20, 27) && !has(9, 36, 37, 38, 39, 47, 48, 49);
  const coop = vague && tagged(1685, 3843);
  const versus = vague && tagged(1775);
  const review = item.reviews?.summary_filtered;
  const buy = item.is_free ? null : item.best_purchase_option;
  const discount = buy?.discount_pct ?? 0;
  const price = item.is_free ? 0 : buy ? Number(buy.final_price_in_cents) / 100 : null;
  const ends = (buy?.active_discounts ?? []).map((d) => d.discount_end_date).filter(Boolean);
  const { asset_url_format: format, header } = item.assets ?? {};
  return {
    appid: item.appid,
    name: item.name,
    image: format && header ? IMAGE + format.replace('${FILENAME}', header) : null,
    free: Boolean(item.is_free),
    price,
    base: discount ? Number(buy.original_price_in_cents) / 100 : price,
    discount,
    ends: discount && ends.length ? new Date(Math.min(...ends) * 1000).toISOString() : null,
    positive: review?.percent_positive ?? null,
    reviews: review?.review_count ?? 0,
    genres: Object.keys(GENRES).filter((name) => GENRES[name].some((id) => tags.includes(id))),
    who: [has(2) && '혼자', (coop || has(9, 38, 39, 48)) && '협동', (versus || has(36, 37, 47, 49)) && '대전'].filter(Boolean),
    online: [(coop || has(38)) && '협동', (versus || has(36)) && '대전'].filter(Boolean),
    korean: Boolean(item.supported_languages?.some((lang) => lang.elanguage === 4 && lang.supported)),
    about: clean(item.basic_info?.short_description),
    released: item.release?.steam_release_date ? new Date(item.release.steam_release_date * 1000).toISOString() : null,
  };
}

// 스팀 전체 동시 접속자 수와 하루 전 같은 시각 대비 변화(%)
async function countOnline() {
  const json = await getJson('https://store.steampowered.com/stats/userdata.json');
  const data = json?.[0]?.data ?? [];
  const last = data.at(-1);
  if (!last) throw new Error('접속자 통계가 비어 있어요');
  const before = data.findLast(([time]) => time <= last[0] - 864e5);
  return { now: last[1], change: before ? Math.round((last[1] / before[1] - 1) * 1000) / 10 : null };
}

// 첫 화면에 쓰는 인기 게임의 세로 표지와 개발사
async function collectCards(appids) {
  const cards = {};
  for (const [id, item] of await getItems(appids, { include_assets: true, include_basic_info: true })) {
    const { asset_url_format: format, library_capsule: cover } = item.assets ?? {};
    cards[id] = [format && cover ? IMAGE + format.replace('${FILENAME}', cover) : '', item.basic_info?.developers?.[0]?.name ?? ''];
  }
  await save('cards.json', cards);
}

async function collectRanking() {
  const json = await getJson('https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/');
  const ranks = json?.response?.ranks ?? [];
  if (ranks.length < 50) throw new Error('인기 순위가 비어 있어요');
  const items = await getItems(ranks.map((r) => r.appid));
  const games = ranks
    .filter((r) => items.has(r.appid) && isGame(items.get(r.appid)) && !isAdult(items.get(r.appid)))
    .map((r) => ({ appid: r.appid, name: items.get(r.appid).name, rank: r.rank, lastWeek: r.last_week_rank, peak: r.peak_in_game }));
  const online = await countOnline().catch((err) => { console.warn(`[건너뜀] 전체 접속자: ${err.message}`); return null; });
  await save('ranking.json', { updated: new Date().toISOString(), online, games });
  console.log(`순위 ${games.length}개 저장`);
}

async function collectNew() {
  const released = await searchStore('filter=popularnew&sort_by=Released_DESC', 1);
  const coming = await searchStore('filter=popularcomingsoon', 1);
  const items = await getItems(unique([...released, ...coming]));
  const games = (ids) => unique(ids).map((id) => items.get(id)).filter((item) => item && isGame(item) && !isAdult(item)).map(toGame);
  const now = Date.now();
  const age = (game) => (now - Date.parse(game.released)) / 864e5; // 출시 후 지난 날. 음수면 출시 전
  const result = {
    updated: new Date().toISOString(),
    released: games(released).filter((g) => age(g) >= 0 && age(g) <= NEW_DAYS).slice(0, 30),
    coming: games(coming).filter((g) => age(g) < 0).slice(0, 30),
  };
  if (!result.released.length) throw new Error('최근 출시한 게임을 찾지 못했어요');
  await save('new.json', result);
  console.log(`신작 ${result.released.length}개, 출시 예정 ${result.coming.length}개 저장`);
}

// 가격이 바뀐 날만 [날짜, 가격, 정가, 할인율]을 추가한다
function addPrice(list, game) {
  const last = list.at(-1);
  if (last && last[1] === game.price && last[2] === game.base) return false;
  if (last?.[0] === today()) list.pop();
  list.push([today(), game.price, game.base, game.discount]);
  return true;
}

async function recordPrices(games) {
  await mkdir(new URL('history/', DATA), { recursive: true });
  const files = Map.groupBy(games, (game) => historyFile(game.appid));
  let changed = 0;
  for (const [file, group] of files) {
    const book = await load(`${file}.json`, {});
    const count = group.filter((game) => addPrice((book[game.appid] ??= []), game)).length;
    if (count) await save(`${file}.json`, `{\n${Object.entries(book).map(([id, list]) => `"${id}":${JSON.stringify(list)}`).join(',\n')}\n}\n`);
    changed += count;
  }
  return changed;
}

// 설명은 거의 바뀌지 않으므로 달라진 파일만 다시 쓴다
async function recordAbout(games) {
  await mkdir(new URL('about/', DATA), { recursive: true });
  for (const [file, group] of Map.groupBy(games, (game) => aboutFile(game.appid))) {
    const book = await load(`${file}.json`, {});
    const changed = group.filter((game) => game.about && book[game.appid] !== game.about);
    for (const game of changed) book[game.appid] = game.about;
    if (changed.length) await save(`${file}.json`, `{\n${Object.entries(book).map(([id, text]) => `"${id}":${JSON.stringify(text)}`).join(',\n')}\n}\n`);
  }
}

// 한 줄에 게임 하나씩, 번호순으로 적어야 바뀐 줄만 저장소에 쌓인다
const table = (games, extra) => `{${JSON.stringify({ updated: new Date().toISOString(), ...extra }).slice(1, -1)},"games":[\n${games.map((g) => JSON.stringify(encode(g))).join(',\n')}\n]}\n`;

async function collectGames() {
  const old = new Map((await load('games.json', { games: [] })).games.map(decode).map((g) => [g.appid, g]));
  // 리뷰가 막 100개를 넘은 게임도 찾아야 하므로 목록은 전부 훑고, 저장할 때 고른다
  const { seen, games: found, popular } = await listAll();
  // 목록에서 빠진 기존 게임은 따로 물어보고, 그래도 답이 없으면 이전 정보를 유지한다
  const missing = [...old.keys()].filter((id) => !seen.has(id));
  const answers = missing.length ? await getItems(missing).catch(() => new Map()) : new Map();
  const kept = [];
  for (const id of missing) {
    const item = answers.get(id);
    if (!item) kept.push(old.get(id));
    else if (isWanted(item)) found.set(id, toGame(item));
  }

  const place = new Map(popular.map((id, i) => [id, i + 1]));
  for (const game of found.values()) game.popular = place.get(game.appid) ?? 0;
  // 한 번 저장한 게임은 기준에서 벗어나도 남긴다. 찜과 가격 기록이 끊기지 않게
  const isPicked = (g) => g.reviews >= MIN_REVIEWS || (g.popular > 0 && g.popular <= MIN_POPULAR) || old.has(g.appid);
  const picked = [...found.values()].filter(isPicked);
  const games = [...picked, ...kept].sort((a, b) => a.appid - b.appid);
  if (games.length < old.size * 0.8) throw new Error(`게임 수가 갑자기 줄었어요 (${old.size} → ${games.length})`);
  const changed = await recordPrices(picked.filter((game) => !game.free)); // 무료 게임은 기록할 가격이 없다
  await recordAbout(picked);

  const ranked = (await load('ranking.json', { games: [] })).games.map((g) => g.appid);
  await collectCards(unique([...ranked, ...popular.slice(0, MIN_POPULAR)])).catch((err) => console.warn(`[건너뜀] 표지: ${err.message}`));

  const sale = games.filter((g) => g.discount).length;
  await save('games.json', table(games, { sale, free: games.filter((g) => g.free).length }));
  console.log(`게임 ${games.length}개 저장 (할인 중 ${sale}개), 가격 변동 ${changed}개`);
}

let bad = false;
async function step(label, job) {
  try {
    return await job();
  } catch (err) {
    bad = true;
    console.error(`[실패] ${label}: ${err.message} (이전 데이터를 유지합니다)`);
  }
}

const mode = process.argv[2] ?? 'all';
if (!['all', 'ranking', 'new'].includes(mode)) {
  console.error('사용법: node scripts/collect.mjs [ranking|new]');
  process.exit(1);
}
await mkdir(DATA, { recursive: true });
if (mode !== 'new') await step('인기 순위', collectRanking);
if (mode !== 'ranking') await step('신작', collectNew);
if (mode === 'all') await step('게임 가격', collectGames);
if (bad) process.exitCode = 1;
