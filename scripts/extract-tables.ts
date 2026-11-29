// 스탯 계산용 게임 테이블 원본(GameData/, raw/tables/) → 가공본(data/tables/)
//
// 사용법 (레포 루트에서):
//   node scripts/extract-tables.ts
//
// 원본은 gitignore(로컬 전용)라 스탯 테스트가 레포만으로 돌도록 필요한 필드만 커밋함 (캐릭 가공본과 같은 방식)
// 출력: data/tables/equip.json       장비 tid → 부위·클래스·티어·0단계 스탯
//       data/tables/attractive.json  호감도 레벨 → 클래스별 고정 가산값
//       data/tables/recycle.json     재활용 연구소 tid → 종류·레벨당 가산값
//       data/tables/collection.json  소장품 tid → 무기·레벨별(0~15) 스탯 + 스킬 수치
//       data/tables/cube.json        큐브 tid → 레벨별(1~15) 스탯 + 스킬 수치

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const OUT = 'data/tables';
const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

type Row = Record<string, unknown>;
const records = (path: string): Row[] => {
  const json = read(path) as { records?: Row[] };
  if (!Array.isArray(json.records)) throw new Error(`${path}: records 배열 없음`);
  return json.records;
};

const num = (row: Row, key: string, ctx: string): number => {
  const v = row[key];
  if (typeof v !== 'number') throw new Error(`${ctx}.${key}: 숫자가 아님`);
  return v;
};
const nums = (row: Row, key: string, ctx: string): number[] => {
  const v = row[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'number')) throw new Error(`${ctx}.${key}: 숫자 배열이 아님`);
  return v as number[];
};

/** 스킬 그룹 → [{ name, text, values: 레벨별 문자열 → 숫자 }] */
function skills(list: unknown, ctx: string) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((s): s is Row => s !== null && typeof s === 'object')
    .map((s) => ({
      name: String(s['name_localkey']),
      text: String(s['description_localkey']),
      values: ((s['description_value_list'] as Row[] | undefined) ?? [])
        .map((v) => (v['description_value'] as string[] | undefined)?.map(Number))
        .filter((v): v is number[] => v !== undefined && v.length > 0),
    }))
    .map((s, i) => {
      if (s.values.some((v) => v.some(Number.isNaN))) throw new Error(`${ctx} 스킬 ${i}: 숫자로 못 바꾼 수치`);
      return s;
    });
}

const PART: Record<string, string> = { Module_A: 'head', Module_B: 'torso', Module_C: 'arm', Module_D: 'leg' };
const STAT: Record<string, string> = { Atk: 'atk', Hp: 'hp', Defence: 'def' };

// ── 장비 ──
const equip: Record<string, unknown> = {};
for (const r of records('GameData/equip.json')) {
  const id = num(r, 'id', 'equip');
  const part = PART[String(r['item_sub_type'])];
  if (!part) continue; // 장비 아닌 행
  const stat = { hp: 0, atk: 0, def: 0 } as Record<string, number>;
  for (const s of r['stat'] as Row[]) {
    const type = String(s['stat_type']);
    if (type === 'None') continue;
    const key = STAT[type];
    if (!key) throw new Error(`equip ${id}: 모르는 스탯 ${type}`);
    stat[key]! += Number(s['stat_value']);
  }
  equip[id] = { part, class: r['class'], tier: r['item_rare'], name: r['name_localkey'], stat };
}

// ── 호감도 ── (이름은 *_rate지만 고정 가산값, docs/04)
const attractive: Record<string, unknown> = {};
for (const r of records('GameData/unknown.json')) {
  const lv = num(r, 'attractive_level', 'attractive');
  const byClass: Record<string, unknown> = {};
  for (const [cls, key] of [['Attacker', 'attacker'], ['Defender', 'defender'], ['Supporter', 'supporter']] as const) {
    byClass[cls] = { hp: num(r, `${key}_hp_rate`, `attractive ${lv}`), atk: num(r, `${key}_attack_rate`, `attractive ${lv}`), def: num(r, `${key}_defence_rate`, `attractive ${lv}`) };
  }
  attractive[lv] = byClass;
}

// ── 재활용 연구소 ──
const recycle: Record<string, unknown> = {};
for (const r of records('raw/tables/blablalink_RecycleResearchStatTable_2026-11-22.json')) {
  const id = num(r, 'id', 'recycle');
  recycle[id] = {
    type: r['recycle_type'],
    subType: r['recycle_sub_type'],
    perLevel: { hp: num(r, 'hp', `recycle ${id}`), atk: num(r, 'attack', `recycle ${id}`), def: num(r, 'defence', `recycle ${id}`) },
  };
}

// ── 소장품 ── (GameData/collection/<무기>.json, 레벨 0~15)
const collection: Record<string, unknown> = {};
for (const file of readdirSync('GameData/collection')) {
  const r = read(`GameData/collection/${file}`) as Row;
  const id = num(r, 'id', file);
  const levels = { hp: nums(r, 'hp', file), atk: nums(r, 'atk', file), def: nums(r, 'def', file) };
  if (levels.atk.length !== 16) throw new Error(`${file}: 레벨 수 ${levels.atk.length} (0~15 = 16 예상)`);
  collection[id] = { weapon: r['weapon_type'], rare: r['favorite_rare'], name: r['name_localkey'], levels, skills: skills(r['collection_skill_group_data'], file) };
}

// ── 큐브 ── (레벨 1~15 → 배열 [레벨-1])
const cube: Record<string, unknown> = {};
{
  const r = read('GameData/cube.json') as Row;
  const id = num(r, 'id', 'cube');
  const levels = { hp: nums(r, 'hp', 'cube'), atk: nums(r, 'atk', 'cube'), def: nums(r, 'def', 'cube') };
  if (levels.atk.length !== 15) throw new Error(`cube: 레벨 수 ${levels.atk.length} (1~15 = 15 예상)`);
  // level1~3 = 큐브 레벨별 스킬 1~3 레벨 (렐릭 베어 Lv15 → 안티 코드 6레벨, docs/05)
  const skillLevels = [nums(r, 'level1', 'cube'), nums(r, 'level2', 'cube'), nums(r, 'level3', 'cube')];
  cube[id] = { name: r['name_localkey'], levels, skillLevels, skills: skills(r['harmonycube_skill_group'], 'cube') };
}

mkdirSync(OUT, { recursive: true });
for (const [name, data] of Object.entries({ equip, attractive, recycle, collection, cube })) {
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify(data, null, 1) + '\n');
  console.log(`${OUT}/${name}.json: ${Object.keys(data).length}개`);
}
