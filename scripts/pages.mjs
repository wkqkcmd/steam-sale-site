// 인기 게임마다 검색에 나오는 페이지(game/번호/index.html)를 만들고 sitemap.xml과 robots.txt를 쓴다.
//   node scripts/pages.mjs
// 한 번 만든 페이지는 인기 순위에서 밀려나도 계속 새로 쓴다. 검색 결과에서 눌렀을 때 없는 페이지가 되지 않게 한다.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { decode, aboutFile, historyFile } from '../format.mjs';
import { PAGES, badge, cash, date, esc, fullDate, heart, hour, image, item, locked, num, page, prepare, steam, updatedText, won } from '../common.js';
import { GENRE_NAMES } from '../format.mjs';
import { SHELVES, SIZE, feel, shelfCard } from '../shelves.js';
import { card, counting, monthCards, monthName, months, nowCards, releaseCards, salesCards, starts, todayCards, weekName } from '../chart.js';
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
const icon = (name) => `<img src="images/icons/${name}.webp" alt="">`; // 제목 왼쪽 그림. 메뉴와 같은 것
const SHARE = `${SITE}images/share.jpg`; // 주소를 공유할 때 나오는 그림
const address = (game) => `${SITE}game/${game.appid}/`;
const data = (value) => JSON.stringify(value).replaceAll('<', '\\u003c'); // <script> 안에 넣어도 안전하게
const label = (g) => (g.free ? '무료' : `${g.sale ? `-${g.discount}% ` : ''}${cash(g.price)}`);
const rowsOf = (some) => `<ul>${some.map((g) => `<li><a href="game/${g.appid}/">${esc(g.name)}${g.names.length ? ` <small>${esc(g.names[0])}</small>` : ''}</a><span>${label(g)}</span></li>`).join('')}</ul>`;

// 비슷한 게임: 왼쪽에 그림, 오른쪽에 이름과 가격. 마우스를 올리면 설명 카드가 나온다 (2026-12-30 사용자 요청)
const nearOf = (some) => `<ul class="near">${some.map((g) => `<li><a href="game/${g.appid}/" data-tip="${g.appid}">${image(g)}<div><h3>${esc(g.names[0] ?? g.name)}</h3><p class="cost">${g.sale ? `<span class="off">-${g.discount}%</span>` : ''}<strong>${won(g)}</strong></p></div></a></li>`).join('')}</ul>`;
const rowById = new Map(list.map(({ row }) => [row[0], row]));

// 장르가 많이 겹치는 게임을 인기순으로 고른다
function alike(game) {
  const same = (g) => g.genres.filter((name) => game.genres.includes(name)).length / Math.max(1, new Set([...g.genres, ...game.genres]).size);
  return games.filter((g) => g !== game).map((g) => [same(g), g]).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, g]) => g);
}

const shell = ({ title, description, url, picture, extra = '', body, script = 'game.js', when = updated }) => `<!doctype html>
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
<p class="updated">${updatedText(when)}</p>
<main class="single">
${body.html}
</main>
<footer><div class="wrap">
  <p><a href="game/">스팀 인기 게임</a> · <a href="rank/">스팀 인기 순위</a> · <a href="sale/">스팀 할인 게임</a> · <a href="new/">스팀 신작</a> · <a href="best/">올해의 스팀 게임</a></p>
  <p>가격은 바뀔 수 있어요. 사기 전에 스팀에서 꼭 확인하세요.</p>
  <p>밸브(Valve) 및 스팀(Steam)과 제휴하지 않은 비공식 사이트입니다. 게임 이미지와 상표의 권리는 각 소유자에게 있습니다.</p>
</div></footer>
</div>
</body>
</html>
`;

async function gamePage({ row, game }) {
  const near = alike(game);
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
    extra: `<script type="application/ld+json">${data(facts)}</script>\n<script type="application/json" id="game">${data({ peak: peaks.get(game.appid), names: game.names, row, near: near.map((g) => rowById.get(g.appid)) })}</script>\n`,
    body: { base: '../../', html: `  <div id="detail" class="box detail">${summary(game, history, about, true)}${history.length ? records(game, history, seasons) : ''}</div>
  <section class="box others"><h2>비슷한 게임</h2>${nearOf(near)}</section>` },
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
  body: { base: '../', html: `  <section class="box others"><h1 class="title">${icon('fire')}스팀 인기 게임</h1><p class="sub">인기순 ${top.length}개</p>${rowsOf(top)}</section>` },
  script: 'theme.js',
}));

const view = (await read('index.html')).match(/<div id="view"[^]*?<\/div>/)[0].replace(/(value="cards" aria-pressed=)"false"/, '$1"true"').replace(/(value="rows" aria-pressed=)"true"/, '$1"false"'); // 나열 버튼도 홈 것을 쓴다
// 올해의 게임: 스팀이 발표한 올해 결산과 스팀 어워드 (자료는 scripts/year.mjs)
const all = rows.map((row) => prepare(decode(row)));
const known = new Map(all.map((g) => [g.appid, g]));
const best = await json('year', null);
if (best) {
  const pick = (id, won) => {
    const g = known.get(id);
    const title = g ? korean[id]?.[0] ?? g.name : best.extra[id];
    const cover = best.covers[id] ?? g?.image;
    if (!title || !cover) return ''; // 추가 콘텐츠나 한국 스팀에 없는 게임
    const cost = !g ? '<strong>가격 정보 없음</strong>' : `${g.sale ? `<span class="off">-${g.discount}%</span>` : ''}<span>${g.sale ? `<s>${cash(g.base)}</s> ` : ''}<strong>${g.free ? '무료 플레이' : cash(g.price)}</strong></span>`;
    return `<li><a href="${g ? page(g) : steam(id)}"${g ? ` data-tip="${id}"` : ` title="${esc(title)}" target="_blank" rel="noopener"`}><img src="${esc(cover)}" alt="" loading="lazy"><h4>${esc(title)}</h4>${won ? badge('rank', '<strong>수상</strong>') : ''}<p class="cost"${g?.sale && g.ends ? ` data-ends="${g.ends}" data-base="${g.base}"` : ''}>${cost}</p></a>${g ? heart(g) : ''}</li>`;
  };
  const picks = (ids, winner = 0) => `<ul class="picks">${[...ids].sort((a, b) => (b === winner) - (a === winner) || (known.get(a)?.popular || Infinity) - (known.get(b)?.popular || Infinity) || 0).map((id) => pick(id, id === winner)).join('')}</ul>`;
  const LEVELS = [['플래티넘', '1~12위'], ['골드', '13~24위'], ['실버', '25~50위'], ['브론즈', '51~100위']];
  // 스팀이 최종본을 내는 날까지는 중간 집계라고 적는다
  const soFar = (month, day) => (Date.now() < Date.UTC(best.year + 1, month, day + 1) ? ' (중간 집계)' : '');
  const lists = [
    ['fresh', '인기 신작', `${best.year}년에 나온 게임, 판매 수익 기준${soFar(0, 15)}`],
    ['sold', '최다 판매', `${best.year}년 판매 수익 기준${soFar(0, 1)}`],
    ['played', '최다 플레이', `${best.year}년에 플레이한 사람 수 기준`],
  ];
  const awards = [...best.awards].sort((a, b) => (b.title === '올해의 게임') - (a.title === '올해의 게임'));
  const done = awards.some((a) => a.winner);
  const ends = awards[0] && new Date(awards[0].ends * 1000);
  const title = `${best.year} 올해의 스팀 게임`;
  // 마우스를 올리면 나오는 카드에 쓸 게임 정보. 큰 games.json을 받지 않게 여기 나오는 게임만 넣어 둔다
  const shown = new Set([...lists.flatMap(([key]) => best[key].flat()), ...awards.flatMap((a) => [...a.ids, a.winner])]);
  const tips = rows.filter((row) => shown.has(row[0])).map((row) => row.with(1, korean[row[0]]?.[0] ?? row[1]));
  const hide = (yes) => (yes ? ' hidden' : '');
  await save('best/index.html', shell({
    title: `${title}: 인기 신작, 최다 판매, 스팀 어워드 | 스팀 레이더`,
    description: `스팀이 발표한 ${best.year}년 인기 신작, 최다 판매, 최다 플레이 게임과 스팀 어워드를 지금 가격과 함께 모았어요.`,
    url: `${SITE}best/`,
    extra: '<noscript><style>.best [hidden] { display: block !important; } #tabs { display: none !important; }</style></noscript>\n' + `<script type="application/json" id="games">${data(tips)}</script>\n`,
    script: 'best.js',
    body: { base: '../', html: `  <section class="box best" data-art="best"><h1 class="title">${icon('best')}${title}</h1>
  <div id="tabs" class="chips" role="group" aria-label="보고 싶은 목록">${[...lists, ...(awards.length ? [['awards', '스팀 어워드']] : [])].map(([key, name], i) => `<button type="button" value="${key}" aria-pressed="${!i}">${name}</button>`).join('')}</div>${view}
${lists.map(([key, name, note], i) => `  <section data-tab="${key}"${hide(i)}><h2 class="hide">${name}</h2><p class="sub">${note}</p>${LEVELS.map(([level, rank], n) => `<div class="tier t${n}"><h3>${level} <small>${rank}</small></h3>${picks(best[key][n])}</div>`).join('')}</section>`).join('\n')}
${awards.length ? `  <section data-tab="awards" hidden><h2 class="hide">스팀 어워드</h2><p class="sub">${done ? '스팀 유저 투표로 뽑은 수상작' : Date.now() < ends ? `스팀 유저가 투표 중인 후보 (${date(ends)} ${hour(ends)} 마감)` : '투표가 끝나 수상작 발표를 기다리는 후보'}</p>${awards.map((a) => `<h2>${esc(a.title)}</h2>${picks(a.winner && !a.ids.includes(a.winner) ? [a.winner, ...a.ids] : a.ids, a.winner)}`).join('')}</section>` : ''}
  <p class="sub">자료: <a href="https://store.steampowered.com/charts/bestofyear/${best.year}" target="_blank" rel="noopener">스팀 ${best.year}년 결산</a>, <a href="https://store.steampowered.com/steamawards/${best.year}" target="_blank" rel="noopener">스팀 어워드</a></p></section>` },
  }).replace('<a href="best/"><img', '<a href="best/" aria-current="true"><img'));

  // 인기 순위: 접속자와 판매 순위 (자료는 scripts/rank.mjs)
  const charts = await json('charts', null);
  const weeks = await json('weeks', {});
  if (charts && starts(weeks).length) {
    const skip = new Set(charts.skip);
    const find = (id) => (skip.has(id) ? undefined : known.get(id) && { ...known.get(id), name: korean[id]?.[0] ?? known.get(id).name, cover: charts.covers[id] }) ?? (charts.extra[id] && { appid: id, name: charts.extra[id], lack: '가격 정보 없음', cover: charts.covers[id] });
    const week = starts(weeks)[0];
    const pickers = (names) => `<div class="pickers"><div class="chips" role="group" aria-label="지역"><button type="button" value="kr" aria-pressed="true">한국</button><button type="button" value="world" aria-pressed="false">세계</button></div><select aria-label="기간">${names.map(([value, name]) => `<option value="${value}">${name}</option>`).join('')}</select></div>`;
    const yearly = [[best.year, best.sold], ...(best.before ? [[best.before.year, best.before.sold]] : [])];
    const views = [
      ['now', '동시 접속', '', '지금 동시 접속자가 많은 게임', `<ol class="picks">${nowCards(charts.now, find)}</ol>`],
      ['today', '오늘 판매', '', '지금 한국에서 판매 수익이 높은 게임', `<ol class="picks">${todayCards(charts.today, find)}</ol>`],
      ['week', '주간 판매', ' data-pick', '일주일 판매 수익 기준', `${pickers(starts(weeks).slice(0, 52).map((s) => [s, `${s.slice(0, 4) === week.slice(0, 4) ? '' : `${s.slice(0, 4)}년 `}${weekName(s)}`]))}<ol class="picks">${salesCards(weeks, week, 'kr', find)}</ol>`],
      ['month', '월간 판매', ' data-pick', '주간 판매 순위를 합쳐 계산한 순위', `${pickers(months(weeks).map((m) => [m, `${monthName(m)}${counting(weeks, m) ? ' (집계 중)' : ''}`]))}<ol class="picks">${salesCards(weeks, months(weeks)[0], 'kr', find)}</ol>`],
      ['year', '연간 판매', '', '세계 판매 수익 기준', `<div id="years" class="chips" role="group" aria-label="연도">${yearly.map(([y], i) => `<button type="button" value="${y}" aria-pressed="${!i}">${y}년${i ? '' : soFar(0, 1)}</button>`).join('')}</div>${yearly.map(([y, sold], i) => `<div data-year="${y}"${hide(i)}>${LEVELS.map(([level, rank], n) => `<div class="tier t${n}"><h3>${level} <small>${rank}</small></h3>${picks(sold[n])}</div>`).join('')}</div>`).join('')}`],
    ];
    await save('rank/index.html', shell({
      title: '스팀 인기 순위: 동시 접속, 주간·월간·연간 판매 순위 | 스팀 레이더',
      description: `지금 스팀에서 동시 접속자가 많은 게임과 한국, 세계의 주간, 월간, 연간 판매 순위를 가격과 함께 봐요. (${fullDate(charts.updated)} 확인)`,
      url: `${SITE}rank/`,
      extra: '<noscript><style>.ranks [data-tab][hidden] { display: block !important; } #tabs, .pickers { display: none !important; }</style></noscript>\n',
      script: 'rank.js',
      when: charts.updated,
      body: { base: '../', html: `  <section class="box best ranks" data-art="rank"><h1 class="title">${icon('fire')}스팀 인기 순위</h1>
  <div id="tabs" class="chips" role="group" aria-label="보고 싶은 순위">${views.map(([key, name], i) => `<button type="button" value="${key}" aria-pressed="${!i}">${name}</button>`).join('')}</div>${view}
${views.map(([key, name, attr, note, html], i) => `  <section data-tab="${key}"${attr}${hide(i)}><h2 class="hide">${name}</h2><p class="sub">${note}</p>${html}</section>`).join('\n')}
  <p class="sub">자료: <a href="https://store.steampowered.com/charts/" target="_blank" rel="noopener">스팀 통계</a> · DLC, 일반 소프트웨어, 성인 게임 제외</p></section>` },
    }).replace('<a href="rank/"><img', '<a href="rank/" aria-current="true"><img'));
    const used = new Set([...charts.now.map((r) => r[0]), ...charts.today, ...Object.values(weeks).flatMap((w) => [...w.kr ?? [], ...w.world ?? []].map((r) => r[0])), ...yearly.flatMap(([, sold]) => sold.flat())]);
    await save('rank/data.json', JSON.stringify({ rows: rows.filter((row) => used.has(row[0]) && !skip.has(row[0])).map((row) => row.with(1, korean[row[0]]?.[0] ?? row[1])), extra: charts.extra, covers: charts.covers, weeks }) + '\n');
  }
}

// 세일 특가, 찜 목록, 장르별 찾기: 첫 화면만 미리 만들고 나머지는 shelf.js와 genre.js가 그린다 (목록은 scripts/lists.mjs)
const schedule = seasons.filter((s) => Date.parse(s.end) > Date.now()).map((s) => `<li><div><h3>스팀 ${esc(s.name)}</h3><p class="sub">${fullDate(s.start)}부터 ${fullDate(s.end)}까지</p></div></li>`).join('');
const current = (html, path) => html.replace(`<a href="${path}"><img`, `<a href="${path}" aria-current="true"><img`);
const lists = await json('lists', null);
if (lists) {
  const covers = await json('covers', {});
  const named = all.map((g) => ({ ...g, name: korean[g.appid]?.[0] ?? g.name, cover: covers[g.appid] }));
  const chip = (value, name, on) => `<button type="button" value="${value}" aria-pressed="${on}">${name}</button>`;
  const chips = (id, label, html, hidden = '') => `<div id="${id}" class="chips" role="group" aria-label="${label}"${hidden}>${html}</div>`;
  const pages = {
    sale: ['스팀 할인 게임', '스팀 할인 게임: 많이 팔리는 할인, 90% 할인, 5천원 이하', '지금 스팀에서 할인하는 게임을 판매순, 할인율, 가격, 마감일로 골라 봐요.', `<select id="genre" aria-label="장르"><option value="">모든 장르</option>${GENRE_NAMES.map((n) => `<option>${n}</option>`).join('')}</select>`, `<h2>스팀 세일 일정</h2><ul class="seasons">${schedule}</ul>`],
    fav: ['찜 목록', '찜 목록', '찜해 둔 스팀 게임의 지금 가격과 할인을 봐요.', '', ''],
  };
  for (const [kind, [name, title, description, side, below]] of Object.entries(pages)) {
    const tabs = Object.entries(SHELVES[kind]).filter(([key, t]) => key !== 'free' || t.pick(named, null, lists).length);
    const [, first] = tabs[0];
    const found = kind === 'fav' ? [] : first.pick(named, undefined, lists);
    await save(`${kind}/index.html`, current(shell({
      title: `${title} | 스팀 레이더`, description, url: `${SITE}${kind}/`, script: 'shelf.js',
      extra: kind === 'fav' ? '<meta name="robots" content="noindex">\n' : '',
      body: { base: '../', html: `  <section class="box best ranks" data-shelf="${kind}" data-art="${kind}"><h1 class="title">${icon(kind === 'fav' ? 'heart' : kind)}${name}</h1>
  <div id="tabs" class="chips" role="group" aria-label="보고 싶은 목록" style="--tabs: ${tabs.length > 4 ? 3 : tabs.length}">${tabs.map(([key, t], i) => chip(key, t.name, !i)).join('')}</div>
  <p id="note" class="sub">${first.note}</p>
  <div class="pickers">${chips('options', '범위', '', ' hidden')}<p id="count" aria-live="polite">${kind === 'fav' ? '불러오는 중이에요' : `게임 ${num(found.length)}개`}</p>${side}${view}</div>
  <ul id="list" class="picks">${found.slice(0, SIZE).map((g) => shelfCard(g, first.info)).join('')}</ul>
  <p id="empty" class="empty" hidden></p><div id="pages" class="pages" role="navigation" aria-label="게임 목록 쪽 번호" hidden></div>${below}</section>` },
    }), `${kind}/`));
  }

  // 장르별 찾기: 고르는 칸은 홈(index.html) 것을 그대로 쓴다
  const box = (await read('index.html')).match(/<div class="filters">[^]*?\n    <\/div>/)[0];
  const best50 = [...named].sort((a, b) => (a.popular || Infinity) - (b.popular || Infinity) || 0).slice(0, SIZE);
  await save('genre/index.html', current(shell({
    title: '스팀 장르별 추천 게임: 공포, FPS, RPG, 협동 게임 | 스팀 레이더',
    description: 'FPS, 공포, RPG, 시뮬레이션 등 장르와 인원, 가격을 골라 인기 있는 게임, 평점 높은 게임, 할인 중인 게임을 찾아봐요.',
    url: `${SITE}genre/`, script: 'genre.js',
    body: { base: '../', html: `  <section class="box best ranks" data-art="genre"><div class="head-line"><h1 class="title">${icon('genre')}장르별 찾기</h1><button class="info" type="button" aria-label="고르는 방법" aria-describedby="how">!</button><p id="how" class="note" role="tooltip">리뷰가 100개 이상이거나 인기 있는 게임 ${num(named.length)}개에서 찾아요.<br>같은 줄은 하나만 맞아도 나와요.<br>다른 줄끼리는 모두 맞아야 나와요.<br><b>예)</b> 협동 + 공포 + RPG → 협동이 되는 공포 또는 RPG 게임</p></div>
    ${box}
  <div class="row"><p id="count" aria-live="polite">게임 ${num(named.length)}개 (할인 중 ${num(named.filter((g) => g.sale).length)}개)</p><button id="reset" class="text" type="button">선택 초기화</button>${view}</div>
  <ul id="list" class="picks">${best50.map((g) => shelfCard(g, feel)).join('')}</ul>
  <p id="empty" class="empty" hidden>조건에 맞는 게임이 없어요. 체크를 하나 풀어 보세요.</p><div id="pages" class="pages" role="navigation" aria-label="게임 목록 쪽 번호" hidden></div></section>` },
  }), 'genre/'));

  // 신작: 달마다 인기 신작, 새로 나온 게임, 출시 예정, 기대작
  const skip = new Set(lists.skip);
  const byId = new Map(named.map((g) => [g.appid, g]));
  const find = (lack) => (id) => (skip.has(id) ? undefined : byId.get(id) ?? (lists.extra[id] && { appid: id, name: lists.extra[id], lack, cover: covers[id] }));
  const names = Object.keys(lists.months).sort().reverse();
  const views = [
    ['month', '인기 신작', '스팀이 달마다 뽑은, 판매 수익이 높은 신작', `<div class="pickers"><span></span><select id="month" aria-label="달">${names.map((m) => `<option value="${m}">${monthName(m)}</option>`).join('')}</select></div><div id="month-list">${monthCards(lists.months[names[0]], find('가격 정보 없음'))}</div>`],
    ['latest', '새로 나온 게임', '최근에 나온 게임 중 주목받는 게임', `<ul class="picks">${releaseCards(lists.latest, find('가격 정보 없음'), ' 출시')}</ul>`],
    ['coming', '출시 예정', '곧 나올 게임 중 주목받는 게임을 날짜순으로', `<ul class="picks">${releaseCards(lists.coming, find('출시 전'))}</ul>`],
    ['wish', '기대작', '스팀에서 많이 찜한, 아직 안 나온 게임', `<ul class="picks">${releaseCards(lists.wish, find('출시 전'))}</ul>`],
  ];
  await save('new/index.html', current(shell({
    title: '스팀 신작: 인기 신작, 출시 예정, 기대작 | 스팀 레이더',
    description: '스팀에 새로 나온 게임과 달마다 인기 있었던 신작, 곧 나올 게임, 많은 사람이 기다리는 기대작을 모았어요.',
    url: `${SITE}new/`, script: 'new.js',
    extra: '<noscript><style>.ranks [data-tab][hidden] { display: block !important; } #tabs, .pickers { display: none !important; }</style></noscript>\n',
    body: { base: '../', html: `  <section class="box best ranks" data-art="new"><h1 class="title">${icon('new')}스팀 신작</h1>
  <div id="tabs" class="chips" role="group" aria-label="보고 싶은 목록" style="--tabs: 4">${views.map(([key, name], i) => chip(key, name, !i)).join('')}</div>${view}
${views.map(([key, name, note, html], i) => `  <section data-tab="${key}"${i ? ' hidden' : ''}><h2 class="hide">${name}</h2><p class="sub">${note}</p>${html}</section>`).join('\n')}</section>` },
  }), 'new/'));
  const used = new Set(Object.values(lists.months).flat(2).map(([id]) => id).concat(lists.latest.map(([id]) => id), lists.coming.map(([id]) => id), lists.wish.map(([id]) => id)));
  await save('new/data.json', JSON.stringify({ rows: rows.filter((row) => used.has(row[0]) && !skip.has(row[0])).map((row) => row.with(1, korean[row[0]]?.[0] ?? row[1])), extra: lists.extra, covers: Object.fromEntries([...used].filter((id) => covers[id]).map((id) => [id, covers[id]])), months: lists.months }) + '\n');
}

// 홈은 화면을 자바스크립트로 그린다. 자바스크립트를 돌리지 않는 로봇도 읽도록 index.html의 <!--미리:이름--> 자리에 같은 내용을 넣어 둔다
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
fill('seasons', schedule);
await save('index.html', home);

// 날짜는 가격이 실제로 바뀐 날만 적는다
const day = updated && new Date(Date.parse(updated) + 9 * 3600e3).toISOString().slice(0, 10);
const entry = ({ url, day: changed }) => `<url><loc>${url}</loc>${changed ? `<lastmod>${changed}</lastmod>` : ''}</url>`;
await save('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[{ url: SITE, day }, { url: `${SITE}game/`, day }, ...['rank', 'sale', 'genre', 'new'].map((name) => ({ url: `${SITE}${name}/`, day })), ...(best ? [{ url: `${SITE}best/`, day }] : []), ...urls].map(entry).join('\n')}
</urlset>
`);
await save('robots.txt', `# 검색 로봇과 AI 로봇 모두 읽어도 된다\nUser-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`게임 페이지 ${urls.length}개, 사이트맵 저장 (${SITE})`);
