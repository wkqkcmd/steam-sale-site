import { decode } from './format.mjs';
import { $, date, hour, load, prepare, setupFavs, setupTheme } from './common.js';
import { showDetail } from './detail.js';

setupTheme();
setupFavs();

async function main() {
  const id = Number(new URLSearchParams(location.search).get('id'));
  const pick = ({ updated, games }) => ({ updated, row: games.find((r) => r[0] === id) });
  const ranking = load('ranking').catch(() => ({ games: [] }));
  const { updated, row } = pick(await load('games'));
  if (!row) { $('message').textContent = '이 게임의 정보가 없어요. 게임 목록에서 다시 골라 주세요.'; return; }
  const game = { ...prepare(decode(row)), peak: (await ranking).games.find((g) => g.appid === id)?.peak };
  document.title = `${game.name} | 스팀 레이더`;
  await showDetail($('detail'), game);
  $('updated').textContent = `${date(updated)} ${hour(updated)}쯤 확인한 정보예요.`;
  $('message').hidden = true;
  $('detail').hidden = false;
}
main().catch((err) => { console.error(err); $('message').textContent = '정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'; });
