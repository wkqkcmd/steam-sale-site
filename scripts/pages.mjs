// 인기 게임마다 검색에 나오는 페이지(game/번호/index.html)를 만들고 sitemap.xml과 robots.txt를 쓴다.
//   node scripts/pages.mjs
// 한 번 만든 페이지는 인기 순위에서 밀려나도 계속 새로 쓴다. 검색 결과에서 눌렀을 때 없는 페이지가 되지 않게 한다.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { decode, aboutFile, historyFile } from '../format.mjs';
import { PAGES, cash, date, esc, fullDate, item, locked, num, page, prepare, steam, updatedText } from '../common.js';
import { answer, records, summary, toHistory } from '../detail.js';

const ROOT = new URL('../', import.meta.url);
const read = (name) => readFile(new URL(name, ROOT), 'utf8');
const json = async (name, fallback) => {
  try { return JSON.parse(await read(`data/${name}.json`)); } catch (err) { if (fallback !== undefined && err.code === 'ENOENT') return fallback; throw err; }
};
// GitHub Pages에 도메인을 연결하면 CNAME 파일이 생긴다. 그때부터 새 주소를 쓴다
const domain = (await read('CNAME').catch(() => '')).trim();
const SITE = domain ? `https://${domain}/` : 'https://wkqkcmd.github.io/steam-sale-site/';

const { updated, games: rows } = await json('games');
const MENU = (await read('game.html')).match(/<nav [^]*?<\/nav>/)[0].replaceAll('\r\n', '\n'); // 메뉴는 game.html 것을 그대로 쓴다
const seasons = await json('sales', []);
const korean = await json('names', {}); // 한글 이름과 줄임말. 직접 적는다
const peaks = new Map((await json('ranking', { games: [] })).games.map((g) => [g.appid, g.peak]));
const made = new Set((await readdir(new URL('game/', ROOT)).catch(() => [])).map(Number).filter(Boolean));
const list = rows.map((row) => ({ row, game: { ...prepare(decode(row)), names: korean[row[0]] ?? [] } }))
  .filter(({ game }) => (game.popular > 0 && game.popular <= PAGES) || made.has(game.appid))
  .sort((a, b) => (a.game.popular || Infinity) - (b.game.popular || Infinity) || a.game.appid - b.game.appid || 0);
if (list.length < PAGES * 0.8) throw new Error(`만들 게임이 너무 적어요 (${list.length}개)`);
const games = list.map(({ game }) => game);

const books = new Map();
const book = async (name) => {
  if (!books.has(name)) books.set(name, await json(name, {}));
  return books.get(name);
};
const SHARE = `${SITE}images/share.jpg`; // 주소를 공유할 때 나오는 그림
const address = (game) => `${SITE}game/${game.appid}/`;
const data = (value) => JSON.stringify(value).replaceAll('<', '\\u003c'); // <script> 안에 넣어도 안전하게
const label = (g) => (g.free ? '무료' : `${g.sale ? `-${g.discount}% ` : ''}${cash(g.price)}`);
const rowsOf = (some) => `<ul>${some.map((g) => `<li><a href="game/${g.appid}/">${esc(g.name)}${g.names.length ? ` <small>${esc(g.names[0])}</small>` : ''}</a><span>${label(g)}</span></li>`).join('')}</ul>`;

// 장르가 많이 겹치는 게임을 인기순으로 고른다
function alike(game) {
  const same = (g) => g.genres.filter((name) => game.genres.includes(name)).length / Math.max(1, new Set([...g.genres, ...game.genres]).size);
  return games.filter((g) => g !== game).map((g) => [same(g), g]).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, g]) => g);
}

const shell = ({ title, description, url, picture, extra = '', body, script = 'game.js' }) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<base href="${body.base}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="스팀 레이더">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${esc(picture || SHARE)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;700&amp;display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css">
<script>try { document.documentElement.dataset.theme = localStorage.getItem('theme') || 'light'; } catch { document.documentElement.dataset.theme = 'light'; }</script>
<script src="${script}" type="module"></script>
${extra}</head>
<body>
<div class="app">
<header class="top"><a class="logo" href="./"><img src="images/icons/radar.webp" alt=""><span>스팀 레이더<small>STEAM RADAR</small></span></a><button id="theme" class="icon" type="button"></button></header>
${MENU}
<p class="updated">${updatedText(updated)}</p>
<main class="single">
${body.html}
</main>
<footer><div class="wrap">
  <p><a href="game/">스팀 인기 게임</a></p>
  <p>가격은 바뀔 수 있어요. 사기 전에 스팀에서 꼭 확인하세요.</p>
  <p>밸브(Valve) 및 스팀(Steam)과 제휴하지 않은 비공식 사이트입니다. 게임 이미지와 상표의 권리는 각 소유자에게 있습니다.</p>
</div></footer>
</div>
</body>
</html>
`;

async function gamePage({ row, game }) {
  const history = game.free ? [] : toHistory((await book(historyFile(game.appid)))[game.appid]);
  const about = (await book(aboutFile(game.appid)))[game.appid] ?? '';
  const url = address(game);
  const name = game.names.length ? `${game.names[0]}(${game.name})` : game.name;
  // 스팀 평점은 다른 사이트의 평점이라 구글 규칙에 따라 별점 정보로 넣지 않는다
  const facts = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'VideoGame', name: game.name, ...(game.names.length && { alternateName: game.names }), url, inLanguage: 'ko', gamePlatform: 'PC', genre: game.genres, ...(about && { description: about }), ...(game.image && { image: game.image }),
        ...(game.price !== null && { offers: { '@type': 'Offer', price: game.price, priceCurrency: 'KRW', url: steam(game.appid), ...(game.sale && game.ends && { priceValidUntil: game.ends }) } }) },
      { '@type': 'BreadcrumbList', itemListElement: [['스팀 레이더', SITE], ['인기 게임', `${SITE}game/`], [game.name, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
    ],
  };
  const html = shell({
    title: `${name} ${game.free ? '무료 게임 정보' : '할인 가격과 할인 기간'} | 스팀 레이더`,
    description: `${name} ${answer(game, history)}${game.sale ? `. 정가 ${cash(game.base)}` : ''}. 스팀 가격 기록과 평점`,
    url,
    picture: game.image,
    extra: `<script type="application/ld+json">${data(facts)}</script>\n<script type="application/json" id="game">${data({ peak: peaks.get(game.appid), names: game.names, row })}</script>\n`,
    body: { base: '../../', html: `  <div id="detail" class="box detail">${summary(game, history, about, true)}${history.length ? records(game, history, seasons) : ''}</div>
  <section class="box others"><h2>비슷한 게임</h2>${rowsOf(alike(game))}</section>` },
  });
  await save(`game/${game.appid}/index.html`, html);
  return { url, day: history.at(-1)?.text };
}

async function save(name, text) {
  const path = new URL(name, ROOT);
  await mkdir(new URL('./', path), { recursive: true });
  await writeFile(path, text);
}

const urls = [];
for (const item of list) urls.push(await gamePage(item));

const top = games.filter((g) => page(g).startsWith('game/'));
await save('game/index.html', shell({
  title: '스팀 인기 게임 가격과 할인 | 스팀 레이더',
  description: `스팀 인기 게임 ${top.length}개의 지금 가격과 할인율을 인기순으로 모았어요. (${fullDate(updated)} 확인)`,
  url: `${SITE}game/`,
  body: { base: '../', html: `  <section class="box others"><h1 class="title">스팀 인기 게임</h1><p class="sub">인기순 ${top.length}개</p>${rowsOf(top)}</section>` },
  script: 'theme.js',
}));

// 홈은 화면을 자바스크립트로 그린다. 자바스크립트를 돌리지 않는 로봇도 읽도록 index.html의 <!--미리:이름--> 자리에 같은 내용을 넣어 둔다
const all = rows.map((row) => prepare(decode(row)));
const known = new Map(all.map((g) => [g.appid, g]));
const ranking = (await json('ranking', { games: [] })).games;
let home = await read('index.html');
const fill = (name, html) => {
  const spot = new RegExp(`(<!--미리:${name}-->)[^]*?(<!--/미리:${name}-->)`);
  if (!spot.test(home)) throw new Error(`index.html에 ${name} 자리가 없어요`);
  home = home.replace(spot, (_, open, close) => open + html + close);
};
const homeTitle = home.match(/<title>(.*?)<\/title>/)[1];
const homeText = home.match(/<meta name="description" content="(.*?)">/)[1];
fill('head', `
<link rel="canonical" href="${SITE}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="스팀 레이더">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${homeTitle}">
<meta property="og:description" content="${homeText}">
<meta property="og:url" content="${SITE}">
<meta property="og:image" content="${SHARE}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${data({ '@context': 'https://schema.org', '@type': 'WebSite', name: '스팀 레이더', alternateName: 'STEAM RADAR', url: SITE, inLanguage: 'ko', description: homeText })}</script>
`);
const cards = await json('cards', {});
fill('top', ranking.slice(0, 5).map((g, i) => (known.has(g.appid) ? item({ ...known.get(g.appid), peak: g.peak }, i + 1, false, true) : locked(g, i, cards[g.appid]?.[0]))).join(''));
fill('list', top.slice(0, 20).map((g, i) => item({ ...g, peak: peaks.get(g.appid) }, i + 1, true, true)).join(''));
fill('updated', updatedText(updated));
fill('count', `게임 ${num(all.length)}개 (할인 중 ${num(all.filter((g) => g.sale).length)}개)`);
fill('seasons', seasons.filter((s) => Date.parse(s.end) > Date.now()).map((s) => `<li><div><h3>스팀 ${esc(s.name)}</h3><p class="sub">${fullDate(s.start)}부터 ${fullDate(s.end)}까지</p></div></li>`).join(''));
await save('index.html', home);

// 날짜는 가격이 실제로 바뀐 날만 적는다
const day = updated && new Date(Date.parse(updated) + 9 * 3600e3).toISOString().slice(0, 10);
const entry = ({ url, day: changed }) => `<url><loc>${url}</loc>${changed ? `<lastmod>${changed}</lastmod>` : ''}</url>`;
await save('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[{ url: SITE, day }, { url: `${SITE}game/`, day }, ...urls].map(entry).join('\n')}
</urlset>
`);
await save('robots.txt', `# 검색 로봇과 AI 로봇 모두 읽어도 된다\nUser-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`게임 페이지 ${urls.length}개, 사이트맵 저장 (${SITE})`);
