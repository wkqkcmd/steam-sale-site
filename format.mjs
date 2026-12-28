// games.json을 작게 저장하는 형식. 수집 코드와 화면이 함께 쓴다.
// 게임 하나가 한 줄(배열)이고, 장르처럼 반복되는 값은 숫자 하나로 묶는다.
// 가격 기록은 게임 번호를 1,000으로 나눈 나머지별로 data/history/ 에 나눈다
export const historyFile = (appid) => `history/${appid % 1000}`;
// 게임 설명은 200개 파일로 나눈다. 게임 번호가 대부분 10의 배수라 10으로 먼저 나눈다
export const aboutFile = (appid) => `about/${Math.floor(appid / 10) % 200}`;
export const GENRE_NAMES = ['FPS', '추리', '공포', 'RPG', '전략', '시뮬레이션', '로그라이크', '퍼즐', '인디', '액션', '어드벤처', '캐주얼', '생존']; // 순서를 바꾸면 저장된 값의 뜻이 달라지니 뒤에만 추가한다
const WHO = ['혼자', '협동', '대전'];
const pack = (names, list) => names.reduce((sum, name, i) => sum + (list.includes(name) ? 2 ** i : 0), 0);
const unpack = (names, bits) => names.filter((_, i) => bits & (2 ** i));
const imageRoot = (appid) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/`;

export const encode = (g) => [
  g.appid, g.name, g.image ? g.image.replace(imageRoot(g.appid), '') : '', g.price, g.base, g.discount,
  g.ends ? Date.parse(g.ends) / 1000 : 0, g.positive ?? 0, g.reviews,
  pack(GENRE_NAMES, g.genres), pack(WHO, g.who), pack(WHO, g.online), g.korean ? 1 : 0, g.popular ?? 0,
];

export function decode(row) {
  if (!Array.isArray(row)) return row; // 예전 형식
  const [appid, name, image, price, base, discount, ends, positive, reviews, genres, who, online, korean, popular] = row;
  return {
    appid, name, free: base === 0, price, base, discount, positive, reviews, popular, // popular: 인기 순서. 0이면 순위 밖
    image: !image ? null : image.startsWith('https://') ? image : imageRoot(appid) + image,
    ends: ends ? new Date(ends * 1000).toISOString() : null,
    genres: unpack(GENRE_NAMES, genres), who: unpack(WHO, who), online: unpack(WHO, online), korean: korean === 1,
  };
}
