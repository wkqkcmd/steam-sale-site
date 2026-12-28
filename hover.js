// 게임에 마우스를 올리면(또는 키보드로 고르면) 설명 카드를 보여 준다. 터치 화면에서는 나오지 않는다
import { cash, date, dday, esc, image, mood, num, won } from './common.js';
import { getAbout } from './about.js';

const WAIT = 180; // 스쳐 지나갈 때는 띄우지 않는다 (밀리초)

export function setupHover(find) {
  const tip = document.createElement('div');
  tip.id = 'tip';
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);
  let target = null;
  let timer = 0;
  let mouse = null;

  function place() {
    const box = target.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = tip;
    // 마우스 오른쪽 아래, 자리가 없으면 왼쪽이나 위쪽
    const at = mouse ?? { x: box.left + 24, y: box.bottom - 8 };
    const left = at.x + 18 + w > innerWidth - 8 ? at.x - 18 - w : at.x + 18;
    tip.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
    tip.style.top = `${Math.max(8, Math.min(at.y + 18, innerHeight - h - 8))}px`;
  }
  function hide() {
    clearTimeout(timer);
    target?.removeAttribute('aria-describedby');
    target = null;
    tip.hidden = true;
  }
  async function show(el) {
    const game = find(Number(el.dataset.tip));
    if (!game) return;
    const fill = (text) => {
      const price = game.price == null ? '<strong>가격 미정</strong>' : `${game.discount ? `<span class="off">-${game.discount}%</span>` : ''}<strong>${won(game)}</strong>${game.discount ? `<s>${cash(game.base)}</s>` : ''}`;
      const end = game.discount && game.ends ? `<span class="red">${date(game.ends)}까지 (${dday(game.ends)})</span>` : '';
      const rate = game.reviews ? `${mood({ ...game, few: game.reviews < 10 })}${game.reviews < 10 ? '' : ` ${game.positive}%`} · 리뷰 ${num(game.reviews)}개` : '아직 평가가 없어요';
      const tags = [...game.genres, ...game.who, game.korean ? '한국어 지원' : '한국어 없음'];
      tip.innerHTML = `${image(game)}<div><h3>${esc(game.name)}</h3><p class="about">${esc(text)}</p><div class="cost">${price}${end}</div><p class="sub">${rate}</p><div class="tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div></div>`;
      tip.hidden = false;
      place();
    };
    el.setAttribute('aria-describedby', 'tip');
    const slow = setTimeout(() => target === el && fill('설명을 불러오는 중이에요.'), 150);
    const text = game.about ?? await getAbout(game.appid).catch(() => null);
    clearTimeout(slow);
    if (target === el) fill(text === null ? '설명을 불러오지 못했어요.' : text || '스팀에 등록된 설명이 없어요.');
  }
  function start(el, wait) {
    if (el === target) return;
    hide();
    if (!el) return;
    target = el;
    timer = setTimeout(() => show(el), wait);
  }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    mouse = { x: e.clientX, y: e.clientY };
    start(e.target.closest('[data-tip]'), WAIT);
  });
  document.addEventListener('pointermove', (e) => {
    if (!target || e.pointerType === 'touch') return;
    mouse = { x: e.clientX, y: e.clientY };
    if (!tip.hidden) place();
  });
  document.documentElement.addEventListener('pointerleave', hide);
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest('[data-tip]');
    if (!el || !e.target.matches(':focus-visible')) return;
    mouse = null;
    start(el, 0);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  document.addEventListener('click', hide);
  addEventListener('scroll', hide, { passive: true });
}
