// 세일 특가와 찜 목록의 탭과 고르는 규칙. scripts/pages.mjs(미리 만들기)와 shelf.js(화면)가 함께 쓴다
import { card } from './chart.js';

export const SIZE = 48; // 한 쪽에 보여 줄 게임 수. 한 줄에 4개, 3개, 2개일 때 모두 꽉 찬다
const popular = (a, b) => (a.popular || Infinity) - (b.popular || Infinity) || b.reviews - a.reviews;
const sorted = (games, rule) => [...games].sort((a, b) => rule(a, b) || 0); // Infinity - Infinity는 NaN이라 0으로 바꾼다
const soon = (a, b) => (a.ends === b.ends ? popular(a, b) : (a.ends ? Date.parse(a.ends) : Infinity) - (b.ends ? Date.parse(b.ends) : Infinity));
const onSale = (games) => games.filter((g) => g.sale);
// 스팀이 준 순서대로
const inOrder = (games, ids = []) => { const at = new Map(ids.map((id, i) => [id, i])); return sorted(games.filter((g) => at.has(g.appid)), (a, b) => at.get(a.appid) - at.get(b.appid)); };

const LEFT = 'left'; // 글자 대신 할인율 옆에 남은 날(D-6)을 보여 준다 (2026-12-30 사용자 요청)
export const feel = (g) => (g.few ? '' : `긍정 ${g.positive}%`);
// 카드 한 장. info는 카드에 쓸 글자를 돌려주는 함수이거나 LEFT
export const shelfCard = (g, info) => (info === LEFT ? card(g, 0, '', undefined, true) : card(g, 0, info(g) && `<span>${info(g)}</span>`));
const tab = (name, note, pick, info, options) => ({ name, note, pick, info, options });
export const SHELVES = {
  sale: {
    hot: tab('많이 팔리는 할인', '지금 한국에서 잘 팔리는 할인 게임', (games, _, lists) => onSale(inOrder(games, lists.hot)), LEFT),
    fresh: tab('신작 할인', '나온 지 6개월이 안 된 할인 게임', (games, _, lists) => onSale(inOrder(games, lists.freshSale)), LEFT),
    off: tab('할인율별', '인기 있는 게임부터', (games, least) => sorted(onSale(games).filter((g) => g.discount >= least), popular), LEFT, [[90, '90% 이상'], [75, '75% 이상'], [50, '50% 이상']]),
    price: tab('가격대별', '할인 중인 게임을 인기 있는 것부터', (games, most) => sorted(onSale(games).filter((g) => g.price <= most), popular), LEFT, [[5000, '5천원 이하'], [10000, '1만원 이하'], [20000, '2만원 이하']]),
    ends: tab('곧 끝나요', '할인이 먼저 끝나는 순서', (games) => sorted(onSale(games).filter((g) => g.ends), soon), LEFT),
    free: tab('기간 한정 무료', '지금 받으면 계속 가질 수 있는 게임', (games, _, lists) => inOrder(games, lists.free).filter((g) => g.sale && g.price === 0), LEFT),
  },
  fav: {
    all: tab('전체', '이 기기에 찜해 둔 게임', (games) => sorted(games, popular), feel),
    sale: tab('할인 중', '찜한 게임 가운데 지금 할인 중인 게임', (games) => sorted(onSale(games), (a, b) => b.discount - a.discount || popular(a, b)), LEFT),
    ends: tab('곧 끝나요', '찜한 게임의 할인이 먼저 끝나는 순서', (games) => sorted(onSale(games).filter((g) => g.ends), soon), LEFT),
  },
};
