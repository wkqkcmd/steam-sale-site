// 미리 만들어 둔 페이지(어워드, 인기 순위)가 함께 쓰는 탭, 찜, 끝난 할인 처리
import { $, cash, dday, favs, now, setupFavs, setupTheme, showFavCount } from './common.js';

export function refresh(root = document) {
  for (const b of root.querySelectorAll('[data-fav]')) {
    const on = favs.has(Number(b.dataset.fav));
    b.setAttribute('aria-pressed', on);
    b.textContent = on ? '♥' : '♡';
  }
  // 페이지를 만든 뒤에 할인이 끝났으면 정가로 바꾼다
  for (const cost of root.querySelectorAll('[data-ends]')) {
    const left = cost.closest('a').querySelector('.dd'); // 할인율과 남은 날
    if (Date.parse(cost.dataset.ends) <= now) {
      cost.innerHTML = `<strong>${cash(Number(cost.dataset.base))}</strong>`;
      left?.parentElement.replaceChildren();
    } else if (left) left.textContent = dday(cost.dataset.ends);
  }
}
export function setupTabs() {
  setupTheme();
  setupFavs(showFavCount);
  showFavCount();
  refresh();
  const tabs = [...document.querySelectorAll('#tabs button')];
  const named = () => tabs.find((b) => b.value === location.hash.slice(1))?.value ?? tabs[0].value;
  const show = (tab) => {
    for (const b of tabs) b.setAttribute('aria-pressed', b.value === tab);
    for (const s of document.querySelectorAll('[data-tab]')) s.hidden = s.dataset.tab !== tab;
  };
  $('tabs').addEventListener('click', ({ target }) => {
    if (!target.value) return;
    history.replaceState(null, '', `${location.pathname}#${target.value}`); // 새로고침하거나 주소를 보내도 같은 탭이 열린다
    show(target.value);
  });
  addEventListener('hashchange', () => show(named()));
  show(named());
}
