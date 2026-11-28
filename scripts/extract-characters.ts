// 블라링크 캐릭터 상세 원본(raw/) → 시뮬에 쓰는 필드만 남긴 가공본(data/)
//
// 사용법 (레포 루트에서):
//   node scripts/extract-characters.ts
//
// 입력:  raw/character-detail/blablalink_character-detail_{캐릭id}_{날짜}.json  (gitignore, 로컬 전용)
// 출력:  data/characters/{캐릭id}.json   캐릭별 가공본
//        data/characters/index.json      전체 목록 (id·이름·등급·클래스·버스트·속성·무기·기업)
//
// 방식: 필요 없는 필드를 빼는 "제외 목록" 방식.
//   새 필드가 생겨도 일단 남겨서, 나중에 필요한 데이터를 놓치지 않게 함.
//   같은 캐릭 파일이 여러 날짜로 있으면 가장 최근 날짜 파일을 사용.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RAW_DIR = 'raw/character-detail';
const OUT_DIR = 'data/characters';

// 시뮬과 무관한 필드 (대사·스킬 강화 재료·호감도 시나리오·코스튬·성우·프로필 문구 등) — 원본 맨 바깥 필드만 지움.
// 주의: 'description_localkey'는 맨 바깥의 캐릭터 프로필 문구. 스킬 설명은 skill1_detail 등 안쪽에 같은 이름으로 있고 그대로 남음
const DROP_KEYS = new Set([
  'character_dialog_group_list',
  'dialog_group_list',
  'skill1_cost_detail',
  'skill2_cost_detail',
  'ulti_skill_cost_detail',
  'attractive_scenario_list',
  'character_costume_list',
  'additional_skins',
  'piece_detail',
  'teammate_list',
  'description_localkey',
  'cv_localkey',
  'cv_localkey_ko',
  'cv_localkey_en',
  'cv_localkey_ja',
]);

// 원본에서 이 스크립트가 직접 읽는 필드만 타입으로 적음. 나머지는 그대로 통과.
interface RawCharacter {
  id: number;
  resource_id: number;
  name_localkey: string;
  original_rare: string;
  class: string;
  use_burst_skill: string;
  corporation: string;
  corporation_sub_type?: string; // 오버스펙 등 일부 캐릭만 있음 (177명은 필드 자체가 없음)
  element_details?: { element: string }[];
  shot_detail?: { weapon_type: string };
  squad_detail?: { squad_name: string; squad_description?: string };
  [key: string]: unknown;
}

// index.json 한 줄
interface CharacterIndexEntry {
  id: number;
  resource_id: number;
  name: string;
  rare: string;
  class: string;
  burst: string;
  element: string | null;
  weapon: string | null;
  corporation: string;
  corporation_sub_type: string | null;
  squad: string | null;
}

// 들여쓰기 JSON, 단 숫자·문자열만 든 배열(레벨별 스탯 1400칸, 스킬 레벨별 수치)은 한 줄로.
// 그냥 들여쓰면 레벨 스탯이 한 칸에 한 줄씩 펼쳐져 파일이 몇 배로 커짐.
function toJson(value: unknown, depth = 0): string {
  const pad = '  '.repeat(depth + 1);
  const end = '  '.repeat(depth);
  if (Array.isArray(value)) {
    if (value.every((v) => v === null || typeof v !== 'object')) return JSON.stringify(value);
    if (value.length === 0) return '[]';
    return `[\n${value.map((v) => pad + toJson(v, depth + 1)).join(',\n')}\n${end}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length === 0) return '{}';
    return `{\n${entries.map(([k, v]) => `${pad}${JSON.stringify(k)}: ${toJson(v, depth + 1)}`).join(',\n')}\n${end}}`;
  }
  // undefined를 그대로 두면 JSON.stringify가 문자열이 아니라 undefined를 돌려줘서 "undefined"가 파일에 박힘
  if (value === undefined) throw new Error('toJson: undefined 값은 JSON에 쓸 수 없음 (null로 바꿔서 넘길 것)');
  return JSON.stringify(value);
}

const FILE_RE = /^blablalink_character-detail_(\d+)_(\d{4}-\d{2}-\d{2})\.json$/;

// 캐릭 id별 최신 파일 고르기
const latest = new Map<string, { date: string; name: string }>();
for (const name of readdirSync(RAW_DIR)) {
  const m = name.match(FILE_RE);
  if (!m) continue;
  const [, id, date] = m;
  if (id === undefined || date === undefined) continue;
  const prev = latest.get(id);
  if (!prev || prev.date < date) latest.set(id, { date, name });
}

mkdirSync(OUT_DIR, { recursive: true });

const index: CharacterIndexEntry[] = [];
const sorted = [...latest].sort((a, b) => Number(a[0]) - Number(b[0]));

for (const [id, { name }] of sorted) {
  const src = JSON.parse(readFileSync(join(RAW_DIR, name), 'utf8')) as RawCharacter;

  if (String(src.id) !== id) throw new Error(`${name}: 파일명 id(${id})와 내용 id(${src.id})가 다름`);

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) if (!DROP_KEYS.has(k)) out[k] = v;
  if (src.squad_detail) {
    const { squad_description: _, ...squad } = src.squad_detail;
    out['squad_detail'] = squad;
  }

  const json = toJson(out) + '\n';
  JSON.parse(json);
  writeFileSync(join(OUT_DIR, `${id}.json`), json);

  index.push({
    id: src.id,
    resource_id: src.resource_id,
    name: src.name_localkey,
    rare: src.original_rare,
    class: src.class,
    burst: src.use_burst_skill,
    element: src.element_details?.[0]?.element ?? null,
    weapon: src.shot_detail?.weapon_type ?? null,
    corporation: src.corporation,
    corporation_sub_type: src.corporation_sub_type ?? null,
    squad: src.squad_detail?.squad_name ?? null,
  });
}

const indexJson = toJson(index) + '\n';
JSON.parse(indexJson); // 쓰기 전에 올바른 JSON인지 확인 (깨진 파일이 커밋되는 것 방지)
writeFileSync(join(OUT_DIR, 'index.json'), indexJson);
console.log(`가공 완료: ${index.length}명 → ${OUT_DIR}/`);
