// 게임 설명은 용량이 커서 나눠 두고, 필요한 파일만 한 번씩 받는다
import { aboutFile } from './format.mjs';
import { load } from './common.js';

const files = new Map();
export async function getAbout(appid) {
  const name = aboutFile(appid);
  if (!files.has(name)) files.set(name, load(name).catch((err) => { files.delete(name); throw err; }));
  return (await files.get(name))[appid] ?? '';
}
