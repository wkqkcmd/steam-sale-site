// 스팀 공개 데이터를 받아 data/ 폴더에 저장한다. API 키와 설치할 패키지가 필요 없다.
//   node scripts/collect.mjs           전부 수집 (하루 1~2번)
//   node scripts/collect.mjs ranking   인기 순위만 수집 (몇 시간마다)
//   node scripts/collect.mjs new       신작만 수집
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DATA = new URL('../data/', import.meta.url);
const TARGET = 300;        // 한 번에 고르는 할인 게임 수
const POPULAR = 180;       // 그중 인기작 몫. 나머지는 평가 좋은 게임으로 채운다
const MIN_REVIEWS = 500;   // 평가 좋은 게임으로 뽑을 최소 리뷰 수
const MIN_POSITIVE = 90;   // 평가 좋은 게임으로 뽑을 최소 긍정 비율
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
  await writeFile(`${path}.tmp`, JSON.stringify(value, null, 1) + '\n');
  await rename(`${path}.tmp`, path);
}

async function getItems(appids) {
  const found = new Map();
  for (let i = 0; i < appids.length; i += 100) {
    const query = {
      ids: appids.slice(i, i + 100).map((appid) => ({ appid })),
      context: { language: 'koreana', country_code: 'KR' },
      data_request: {
        include_tag_count: 20, include_reviews: true, include_release: true,
        include_assets: true, include_supported_languages: true,
      },
    };
    const json = await getJson('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(JSON.stringify(query)));
    for (const item of json?.response?.store_items ?? []) {
      if (item.success === 1 && item.name) found.set(item.appid, item);
    }
    await wait(1000);
  }
  if (found.size < appids.length / 2) throw new Error(`게임 정보가 너무 적게 왔어요 (${found.size}/${appids.length})`);
  return found;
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

// 목록 하나가 막혀도 나머지로 계속한다
async function optional(label, job) {
  try {
    return await job();
  } catch (err) {
    console.warn(`[건너뜀] ${label}: ${err.message}`);
    return [];
  }
}

const isGame = (item) => item.type === 0;
// 3: 성인 전용 성적 콘텐츠, 4: 잦은 노출
const isAdult = (item) => (item.content_descriptorids ?? []).some((id) => id === 3 || id === 4);

function toGame(item) {
  const has = (...ids) => ids.some((id) => item.categories?.supported_player_categoryids?.includes(id));
  const topTags = (item.tags ?? []).slice(0, 10).map((tag) => tag.tagid);
  const review = item.reviews?.summary_filtered;
  const buy = item.best_purchase_option;
  const discount = buy?.discount_pct ?? 0;
  const price = buy ? Number(buy.final_price_in_cents) / 100 : null;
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
    genres: Object.keys(GENRES).filter((name) => GENRES[name].some((id) => topTags.includes(id))),
    who: [has(2) && '혼자', has(9, 38, 39, 48) && '협동', has(36, 37, 47, 49) && '대전'].filter(Boolean),
    online: [has(38) && '협동', has(36) && '대전'].filter(Boolean),
    korean: Boolean(item.supported_languages?.some((lang) => lang.elanguage === 4 && lang.supported)),
    released: item.release?.steam_release_date ? new Date(item.release.steam_release_date * 1000).toISOString() : null,
  };
}

async function collectRanking() {
  const json = await getJson('https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/');
  const ranks = json?.response?.ranks ?? [];
  if (ranks.length < 50) throw new Error('인기 순위가 비어 있어요');
  const items = await getItems(ranks.map((r) => r.appid));
  const games = ranks
    .filter((r) => items.has(r.appid) && isGame(items.get(r.appid)) && !isAdult(items.get(r.appid)))
    .map((r) => ({ appid: r.appid, name: items.get(r.appid).name, rank: r.rank, lastWeek: r.last_week_rank, peak: r.peak_in_game }));
  await save('ranking.json', { updated: new Date().toISOString(), games });
  console.log(`순위 ${games.length}개 저장`);
  return games.map((g) => g.appid);
}

async function collectNew() {
  const released = await searchStore('filter=popularnew&sort_by=Released_DESC', 1);
  const coming = await searchStore('filter=popularcomingsoon', 1);
  const items = await getItems(unique([...released, ...coming]));
  const clean = (ids) => unique(ids).map((id) => items.get(id)).filter((item) => item && isGame(item) && !isAdult(item)).map(toGame);
  const now = Date.now();
  const age = (game) => (now - Date.parse(game.released)) / 864e5; // 출시 후 지난 날. 음수면 출시 전
  const result = {
    updated: new Date().toISOString(),
    released: clean(released).filter((g) => age(g) >= 0 && age(g) <= NEW_DAYS).slice(0, 30),
    coming: clean(coming).filter((g) => age(g) < 0).slice(0, 30),
  };
  if (!result.released.length) throw new Error('최근 출시한 게임을 찾지 못했어요');
  await save('new.json', result);
  console.log(`신작 ${result.released.length}개, 출시 예정 ${result.coming.length}개 저장`);
}

// 가격이 바뀐 날만 한 줄 추가한다
async function recordPrice(game) {
  const name = `history/${game.appid}.json`;
  const list = await load(name, []);
  const last = list.at(-1);
  if (last && last.price === game.price && last.base === game.base) return false;
  if (last?.date === today()) list.pop();
  list.push({ date: today(), price: game.price, base: game.base, discount: game.discount });
  await save(name, list);
  return true;
}

async function collectGames(rankIds) {
  const old = new Map((await load('games.json', { games: [] })).games.map((g) => [g.appid, g]));
  const sellers = await optional('인기 할인 목록', () => searchStore('specials=1&filter=topsellers', 4));
  const rated = await optional('평점 높은 할인 목록', () => searchStore('specials=1&sort_by=Reviews_DESC', 10));
  const popularIds = unique([...rankIds, ...sellers]);
  const items = await getItems(unique([...popularIds, ...rated, ...old.keys()]));

  const usable = new Map();
  for (const [id, item] of items) {
    if (isGame(item) && !isAdult(item) && !item.is_free && item.best_purchase_option) usable.set(id, toGame(item));
  }
  const onSale = (id) => usable.get(id)?.discount > 0;
  const popular = popularIds.filter(onSale);
  const good = rated
    .filter((id) => onSale(id) && usable.get(id).reviews >= MIN_REVIEWS && usable.get(id).positive >= MIN_POSITIVE)
    .sort((a, b) => usable.get(b).reviews - usable.get(a).reviews);
  // 인기작 몫 → 평가 좋은 게임 → 남는 자리는 다시 인기작
  const picked = unique([...popular.slice(0, POPULAR), ...good, ...popular]).slice(0, TARGET);

  // 한 번 담은 게임은 할인이 끝나도 계속 추적해야 가격 기록이 이어진다
  const games = unique([...picked, ...old.keys()])
    .map((id) => usable.get(id) ?? (items.has(id) ? null : old.get(id)))
    .filter(Boolean);

  let failed = 0;
  const queue = [...games];
  async function countPlayers() {
    for (let game; (game = queue.shift()); await wait(100)) {
      try {
        const json = await getJson(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${game.appid}`, 1);
        game.players = json?.response?.player_count ?? null;
      } catch {
        game.players = old.get(game.appid)?.players ?? null;
        failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, countPlayers)); // 5개씩 동시에

  await mkdir(new URL('history/', DATA), { recursive: true });
  let changed = 0;
  for (const game of games) {
    if (usable.has(game.appid) && (await recordPrice(game))) changed++;
  }
  await save('games.json', { updated: new Date().toISOString(), games });
  console.log(`게임 ${games.length}개 저장 (할인 중 ${games.filter((g) => g.discount).length}개), 가격 변동 ${changed}개, 접속자 조회 실패 ${failed}개`);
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
let rankIds;
if (mode !== 'new') rankIds = await step('인기 순위', collectRanking);
if (mode !== 'ranking') await step('신작', collectNew);
if (mode === 'all') {
  rankIds ??= (await load('ranking.json', { games: [] })).games.map((g) => g.appid);
  await step('게임 가격', () => collectGames(rankIds));
}
if (bad) process.exitCode = 1;
