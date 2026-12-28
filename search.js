// 검색창 바로 밑에 게임을 보여 주고 고르게 한다
import { $, esc, image, mood, num, page, won } from './common.js';

const SHOW = 7;

// find(글자): 어울리는 순서로 정렬된 게임들, all(글자): 아래 전체 목록에서 보기
export function setupSearch(find, all) {
  const input = $('search');
  const box = $('found');
  let active = -1;
  const rows = () => [...box.querySelectorAll('[role=option]')];
  const close = () => { box.hidden = true; active = -1; input.setAttribute('aria-expanded', false); input.removeAttribute('aria-activedescendant'); };
  const mark = (i) => {
    const list = rows();
    active = list.length ? (i + list.length) % list.length : -1;
    list.forEach((row, n) => row.setAttribute('aria-selected', n === active));
    if (active >= 0) { input.setAttribute('aria-activedescendant', list[active].id); list[active].scrollIntoView({ block: 'nearest' }); }
  };
  function draw() {
    const text = input.value.trim();
    if (!text) { close(); return; }
    const games = find(text);
    active = -1;
    input.removeAttribute('aria-activedescendant');
    box.innerHTML = games.slice(0, SHOW).map((g, i) => `<a role="option" id="found-${i}" aria-selected="false" tabindex="-1" href="${page(g)}">${image(g)}<span class="name"><strong>${esc(g.name)}</strong><small>${mood(g)}${g.few ? '' : ` ${g.positive}%`}</small></span><span class="cost">${g.sale ? `<b class="off">-${g.discount}%</b>` : ''}<strong>${won(g)}</strong></span></a>`).join('')
      + (games.length ? `<button role="option" id="found-all" aria-selected="false" tabindex="-1" type="button">"${esc(text)}" 결과 ${num(games.length)}개 목록에서 보기</button>` : '<p>찾는 게임이 없어요. 영어 이름으로도 검색해 보세요. 리뷰가 100개보다 적은 게임은 나오지 않아요.</p>');
    box.hidden = false;
    input.setAttribute('aria-expanded', true);
  }
  const showAll = () => { const text = input.value.trim(); close(); if (text) all(text); };
  input.addEventListener('input', draw);
  input.addEventListener('focus', draw);
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return; // 한글을 조합하는 중의 Enter는 글자를 끝내는 키다
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (box.hidden) draw();
      mark(e.key === 'ArrowDown' ? active + 1 : active < 0 ? -1 : active - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0) rows()[active].click(); else showAll();
    }
  });
  box.addEventListener('mousedown', (e) => e.preventDefault()); // 누르는 순간 검색창이 초점을 잃어 닫히지 않게
  box.addEventListener('click', (e) => { if (e.target.closest('#found-all')) showAll(); });
  input.addEventListener('blur', close);
}
