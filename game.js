import { decode } from './format.mjs';
import { $, load, prepare, setupFavs, setupTheme, showFavCount, updatedText } from './common.js';
import { showDetail } from './detail.js';
import { setupHover } from './hover.js';

setupTheme();
setupFavs(showFavCount);
showFavCount();

async function main() {
  // 미리 만든 페이지(game/번호/)에는 게임 정보가 들어 있어서 큰 목록을 받지 않는다
  const ready = $('game');
  if (ready) {
    const { peak, names, row, near = [] } = JSON.parse(ready.textContent);
    const games = new Map(near.map((r) => [r[0], prepare(decode(r))]));
    setupHover((id) => games.get(id)); // 비슷한 게임
    await showDetail($('detail'), { ...prepare(decode(row)), peak, names });
    return;
  }
  const id = Number(new URLSearchParams(location.search).get('id'));
  const pick = ({ updated, games }) => ({ updated, row: games.find((r) => r[0] === id) });
  const ranking = load('ranking').catch(() => ({ games: [] }));
  const korean = load('names').catch(() => ({}));
  const { updated, row } = pick(await load('games'));
  if (!row) { $('message').textContent = '이 게임의 정보가 없어요. 게임 목록에서 다시 골라 주세요.'; return; }
  const game = { ...prepare(decode(row)), peak: (await ranking).games.find((g) => g.appid === id)?.peak, names: (await korean)[id] };
  document.title = `${game.name} | 스팀 레이더`;
  await showDetail($('detail'), game);
  $('updated').textContent = updatedText(updated);
  $('message').hidden = true;
  $('detail').hidden = false;
}
main().catch((err) => { console.error(err); if (!$('game')) $('message').textContent = '정보를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'; });
