// 어워드 페이지. 내용은 scripts/pages.mjs가 미리 만들어 두고, 여기서는 탭과 설명 카드만 다룬다
import { decode } from './format.mjs';
import { $, prepare } from './common.js';
import { setupHover } from './hover.js';
import { setupTabs } from './tabs.js';
import { arrange, setupView } from './view.js';

setupTabs();
const games = new Map(JSON.parse($('games').textContent).map((row) => [row[0], prepare(decode(row))]));
const find = (id) => games.get(id);
setupHover(find);
setupView(() => arrange(find));
arrange(find);
