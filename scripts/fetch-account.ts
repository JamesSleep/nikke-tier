// 블라링크 계정 정보 받기 (내 니케 목록·상세·전초기지). 원본은 raw/account/ (gitignore, 로컬 전용)
//
// 사용법 (레포 루트에서):
//   1. 블라링크 로그인 → F12 Network → GetUserCharacterDetails 요청 우클릭 → Copy as cURL (bash)
//      → 레포 루트 blablalink-request.cookie 에 붙여넣기 (*.cookie 는 gitignore)
//   2. node scripts/fetch-account.ts
//
// cURL 파일에서 가져오는 것: 헤더(쿠키 포함), 요청 본문의 intl_open_id·nikke_area_id.
// 계정 id·쿠키는 코드·로그·결과 파일 이름 어디에도 쓰지 않음.
//
// 출력: raw/account/blablalink_outpost_{날짜}.json            GetUserProfileOutpostInfo (싱크로 레벨·재활용 연구소)
//       raw/account/blablalink_characters_{날짜}.json         GetUserCharacters (보유 목록)
//       raw/account/blablalink_character-details_{날짜}.json  GetUserCharacterDetails 응답을 묶음마다 배열로

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const CURL_FILE = 'blablalink-request.cookie';
const OUT_DIR = 'raw/account';
const API = 'https://api.blablalink.com/api/game/proxy/Game/';
/** 상세 조회 한 번에 넣을 name_code 수. 응답이 거절되면 줄일 것 */
const BATCH = 20;
const DELAY_MS = 500;

// ── cURL 파싱 ───────────────────────────────────────

/** bash 따옴표 규칙대로 토큰 나누기: '...', $'...', "...", 줄 끝 \ */
function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  let cur = '';
  let has = false;
  const push = () => {
    if (has) tokens.push(cur);
    cur = '';
    has = false;
  };
  while (i < text.length) {
    const c = text[i]!;
    if (c === '\\' && text[i + 1] === '\n') {
      i += 2;
    } else if (/\s/.test(c)) {
      push();
      i++;
    } else if (c === "'") {
      const end = text.indexOf("'", i + 1);
      if (end < 0) throw new Error('cURL: 닫히지 않은 작은따옴표');
      cur += text.slice(i + 1, end);
      has = true;
      i = end + 1;
    } else if (c === '$' && text[i + 1] === "'") {
      i += 2;
      while (i < text.length && text[i] !== "'") {
        if (text[i] === '\\') {
          const n = text[i + 1]!;
          const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', "'": "'", '\\': '\\', '"': '"' };
          if (n === 'u') {
            cur += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
            i += 6;
            continue;
          }
          cur += map[n] ?? n;
          i += 2;
        } else cur += text[i++];
      }
      has = true;
      i++;
    } else if (c === '"') {
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < text.length) i++;
        cur += text[i++];
      }
      has = true;
      i++;
    } else {
      cur += c;
      has = true;
      i++;
    }
  }
  push();
  return tokens;
}

interface Account {
  headers: Record<string, string>;
  intl_open_id: string;
  nikke_area_id: number;
}

/** 서버가 다시 계산하는 헤더는 버림 */
const SKIP_HEADERS = new Set(['content-length', 'host', 'accept-encoding', 'connection']);

function readCurl(): Account {
  let text: string;
  try {
    text = readFileSync(CURL_FILE, 'utf8');
  } catch {
    throw new Error(`${CURL_FILE} 없음 — 블라링크 GetUserCharacterDetails 요청을 Copy as cURL (bash)로 저장할 것`);
  }
  const t = tokenize(text);
  if (t[0] !== 'curl') throw new Error(`${CURL_FILE}: curl 명령이 아님`);
  const headers: Record<string, string> = {};
  let body: string | undefined;
  for (let i = 1; i < t.length; i++) {
    const flag = t[i]!;
    const next = t[i + 1];
    if ((flag === '-H' || flag === '--header') && next) {
      const at = next.indexOf(':');
      if (at > 0) {
        const name = next.slice(0, at).trim().toLowerCase();
        if (!SKIP_HEADERS.has(name)) headers[name] = next.slice(at + 1).trim();
      }
      i++;
    } else if ((flag === '-b' || flag === '--cookie') && next) {
      headers['cookie'] = next;
      i++;
    } else if ((flag === '--data-raw' || flag === '--data' || flag === '-d' || flag === '--data-binary') && next) {
      body = next;
      i++;
    }
  }
  if (!headers['cookie']) throw new Error(`${CURL_FILE}: 쿠키가 없음 — 로그인한 상태에서 복사했는지 확인`);
  if (body === undefined) throw new Error(`${CURL_FILE}: 요청 본문(--data-raw)이 없음 — POST 요청을 복사했는지 확인`);
  const parsed = JSON.parse(body) as { intl_open_id?: unknown; nikke_area_id?: unknown };
  if (typeof parsed.intl_open_id !== 'string' || typeof parsed.nikke_area_id !== 'number') {
    throw new Error(`${CURL_FILE}: 본문에 intl_open_id(문자열)·nikke_area_id(숫자)가 없음`);
  }
  headers['content-type'] = 'application/json';
  return { headers, intl_open_id: parsed.intl_open_id, nikke_area_id: parsed.nikke_area_id };
}

// ── 요청 ────────────────────────────────────────────

/** 응답 구조를 값 없이 보여줌 (계정 정보가 콘솔에 찍히지 않게) */
function shape(v: unknown, depth = 0): string {
  if (Array.isArray(v)) return `[${v.length}개${v.length && depth < 2 ? ` ${shape(v[0], depth + 1)}` : ''}]`;
  if (v !== null && typeof v === 'object') {
    if (depth >= 2) return '{…}';
    return `{ ${Object.entries(v).map(([k, x]) => `${k}: ${shape(x, depth + 1)}`).join(', ')} }`;
  }
  return typeof v;
}

async function call(account: Account, endpoint: string, extra: Record<string, unknown> = {}): Promise<unknown> {
  const res = await fetch(API + endpoint, {
    method: 'POST',
    headers: account.headers,
    body: JSON.stringify({ intl_open_id: account.intl_open_id, nikke_area_id: account.nikke_area_id, ...extra }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${endpoint}: HTTP ${res.status} — 쿠키가 만료됐으면 cURL 다시 복사`);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${endpoint}: JSON 아님 (앞부분: ${text.slice(0, 80)})`);
  }
  // 블라링크 응답은 { code, msg, data } 형태로 추정 — code가 있고 0이 아니면 실패
  if (json !== null && typeof json === 'object' && 'code' in json && json.code !== 0) {
    const msg = 'msg' in json ? String(json.msg) : '';
    throw new Error(`${endpoint}: code ${String(json.code)} ${msg}`);
  }
  return json;
}

/** 응답 안의 모든 name_code (숫자) */
function nameCodes(node: unknown, out = new Set<number>()): Set<number> {
  if (Array.isArray(node)) node.forEach((x) => nameCodes(x, out));
  else if (node !== null && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'name_code' && typeof v === 'number') out.add(v);
      else nameCodes(v, out);
    }
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── 실행 ────────────────────────────────────────────

const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const account = readCurl();
mkdirSync(OUT_DIR, { recursive: true });
const save = (name: string, data: unknown) => {
  const path = `${OUT_DIR}/blablalink_${name}_${date}.json`;
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
  console.log(`저장: ${path}`);
};

console.log('1/3 전초기지 (싱크로 레벨·재활용 연구소)');
const outpost = await call(account, 'GetUserProfileOutpostInfo');
console.log(`  구조: ${shape(outpost)}`);
save('outpost', outpost);

console.log('2/3 보유 니케 목록');
const characters = await call(account, 'GetUserCharacters');
console.log(`  구조: ${shape(characters)}`);
save('characters', characters);

const owned = [...nameCodes(characters)].sort((a, b) => a - b);
if (owned.length === 0) throw new Error('보유 목록에서 name_code를 못 찾음 — 위 구조를 보고 스크립트 수정 필요');

// 가공 데이터에 없는 name_code (신규 캐릭 등) 알림
const known = new Set<number>();
const indexIds = (JSON.parse(readFileSync('data/characters/index.json', 'utf8')) as { id: number }[]).map((e) => e.id);
for (const id of indexIds) known.add((JSON.parse(readFileSync(`data/characters/${id}.json`, 'utf8')) as { name_code: number }).name_code);
const unknown = owned.filter((c) => !known.has(c));
console.log(`  보유 ${owned.length}명${unknown.length ? ` (가공 데이터에 없는 name_code ${unknown.length}개: ${unknown.join(', ')})` : ''}`);

console.log(`3/3 니케 상세 (${BATCH}명씩)`);
const details: unknown[] = [];
for (let i = 0; i < owned.length; i += BATCH) {
  const batch = owned.slice(i, i + BATCH);
  details.push(await call(account, 'GetUserCharacterDetails', { name_codes: batch }));
  console.log(`  ${Math.min(i + BATCH, owned.length)}/${owned.length}`);
  await sleep(DELAY_MS);
}
console.log(`  구조(첫 묶음): ${shape(details[0])}`);
const got = nameCodes(details);
const missing = owned.filter((c) => !got.has(c));
if (missing.length) console.log(`  ⚠ 상세 응답에 없는 name_code ${missing.length}개: ${missing.join(', ')}`);
save('character-details', details);
console.log('완료');
