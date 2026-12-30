// 순위(rank.mjs)와 목록(lists.mjs)을 받는 코드가 함께 쓰는 도구
import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DATA = new URL('../data/', import.meta.url);
export const KR = { language: 'koreana', country_code: 'KR' };

export const read = async (name, fallback) => {
  try { return JSON.parse(await readFile(new URL(name, DATA), 'utf8')); } catch (err) { if (fallback !== undefined && err.code === 'ENOENT') return fallback; throw err; }
};
export const save = async (name, value) => {
  const file = fileURLToPath(new URL(name, DATA));
  await writeFile(`${file}.tmp`, JSON.stringify(value) + '\n');
  await rename(`${file}.tmp`, file);
};
async function getJson(url) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`응답 코드 ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i === 2) throw new Error(`${new URL(url).pathname}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
}
export const ask = async (method, query) => (await getJson(`https://api.steampowered.com/${method}/v1/?input_json=${encodeURIComponent(JSON.stringify(query))}`)).response ?? {};
// 스팀 상점의 검색 목록. [게임 번호, 출시일 글자]
export async function search(query, want) {
  const found = new Map();
  for (let start = 0; start < want; start += 100) {
    const { results_html: html = '', total_count: total } = await getJson(`https://store.steampowered.com/search/results/?${query}&category1=998&cc=kr&l=koreana&infinite=1&count=${Math.min(100, want - start)}&start=${start}`);
    for (const row of html.split('<a ').slice(1)) {
      const id = Number(row.match(/data-ds-appid="(\d+)"/)?.[1]);
      if (id && !found.has(id)) found.set(id, row.match(/search_released[^>]*>\s*([^<]*?)\s*</)?.[1] ?? '');
    }
    if (start + 100 >= total) break;
  }
  return [...found];
}
// 하나를 못 받으면 전에 받은 것을 쓰고, 끝날 때 실패로 알린다
export const attempt = async (name, work, before) => {
  try { return await work(); } catch (err) { process.exitCode = 1; console.error(`${name}: ${err.message}`); return before; }
};
export const enough = (list, name, least = 80) => { if (list.length < least) throw new Error(`${name}이 너무 적어요 (${list.length}개)`); return list; };

// 게임의 세로 그림과, 우리 데이터(known)에 없는 게임의 이름을 받는다. 한국 스팀에 없는 게임은 미국 스팀에서 찾는다.
// 추가 콘텐츠, 프로그램, 기기, 성인 전용은 skip에 적어 두고 화면에서 뺀다
export async function describe(ids, known, old = {}) {
  const used = new Set(ids);
  const skip = new Set((old.skip ?? []).filter((id) => used.has(id)));
  const covers = {}; // 주소 앞부분은 모두 같아서 뺀다
  const extra = {};
  await attempt('게임 이름과 그림', async () => {
    for (const country of ['KR', 'US']) {
      const need = [...used].filter((id) => !covers[id] && !skip.has(id));
      const parts = Array.from({ length: Math.ceil(need.length / 100) }, (_, i) => need.slice(i * 100, i * 100 + 100));
      for (let i = 0; i < parts.length; i += 4) { // 한꺼번에 몰아서 부르지 않는다
        await Promise.all(parts.slice(i, i + 4).map(async (part) => {
          const { store_items: items = [] } = await ask('IStoreBrowseService/GetItems', { ids: part.map((appid) => ({ appid })), context: { ...KR, country_code: country }, data_request: { include_assets: true, include_basic_info: true } });
          for (const item of items) {
            if (item.success !== 1) continue;
            const adult = (item.content_descriptorids ?? []).some((id) => id === 3 || id === 4);
            if (!known.has(item.appid) && (item.type !== 0 || adult)) { skip.add(item.appid); continue; }
            const { asset_url_format: format, hero_capsule: tall, library_capsule: library, header } = item.assets ?? {};
            const file = tall ?? library ?? header;
            if (file) covers[item.appid] = format.replace('${FILENAME}', file).replace(`steam/apps/${item.appid}/`, '');
            if (!known.has(item.appid)) extra[item.appid] = item.name;
          }
        }));
      }
    }
  });
  for (const id of used) {
    if (!known.has(id) && !extra[id] && old.extra?.[id]) extra[id] = old.extra[id];
    if (!covers[id] && old.covers?.[id]) covers[id] = old.covers[id];
  }
  return { extra, covers, skip: [...skip] };
}
