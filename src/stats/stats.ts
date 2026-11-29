// C2 스탯 계산: 성장 상태 → 블라링크 표시 스탯 (docs/04)
//
// 표시 스탯 = 레벨 스탯 × (1 + 한돌 2% × 단계) + 한돌 고정 × 단계
//           + 코강 단계 × (레벨 스탯 × 1.06 × 2% + 코강 고정)
//           + 장비 + 호감도 + 소장품 + 재활용 연구소 + 큐브
// 마지막에 반올림 (04 라피 : 레드 후드: HP·ATK 정확, DEF ±1)
//
// OL 옵션은 표시 스탯에 안 들어감 ("전투 진입 시 적용", 04) → 데미지 쪽에서 처리

import { levelStat, type Character } from '../data/character.ts';
import type { EquipPart, Stat3, Tables } from '../data/tables.ts';

/**
 * 코강 1단계당 고정값. 04 원자료(라피 : 레드 후드 LV470·537)에서 역산한 근사값 —
 * 테이블 출처 미확인이라 단계당 ±1 오차 가능 (04 "테스트 허용 오차 ±2")
 */
export const CORE_FIXED: Stat3 = { hp: 5_133, atk: 101.2, def: 37.6 };
/** 코강은 3돌 이후라 레벨 스탯 × (1 + 2% × 3) 기준 */
const CORE_BASE_MULT = 1.06;

export interface Growth {
  /** 캐릭 레벨 (싱크로 디바이스면 싱크로 레벨) */
  level: number;
  /** 한계 돌파 0~3 */
  grade: number;
  /** 코어 강화 0~7 (3돌 이후) */
  core: number;
  /** 호감도 레벨 (0~40, 0 = 호감도 없음) */
  attractive: number;
  /** 장착 장비. lv = 강화 단계 0~5 */
  equips: { part: EquipPart; tid: number; lv: number }[];
  collection: { tid: number; lv: number } | null;
  cube: { tid: number; lv: number } | null;
  /** 재활용 연구소 레벨 */
  recycle: { personal: number; class: number; corporation: number };
}

export interface StatPart extends Stat3 {
  label: string;
}

export interface StatResult {
  /** 블라링크 표시 스탯 (반올림, DEF ±1) */
  total: Stat3;
  /** 항목별 (반올림 전) — 계산 로그용 */
  parts: StatPart[];
}

const zero = (): Stat3 => ({ hp: 0, atk: 0, def: 0 });
const KEYS = ['hp', 'atk', 'def'] as const;

export function displayStats(ch: Character, g: Growth, t: Tables): StatResult {
  if (!Number.isInteger(g.grade) || g.grade < 0 || g.grade > 3) throw new Error(`${ch.name}: 한돌 ${g.grade} (0~3)`);
  if (!Number.isInteger(g.core) || g.core < 0 || g.core > 7) throw new Error(`${ch.name}: 코강 ${g.core} (0~7)`);
  if (g.core > 0 && g.grade < 3) throw new Error(`${ch.name}: 코강 ${g.core}인데 한돌 ${g.grade} (코강은 3돌 이후)`);

  const L = levelStat(ch, g.level);
  const e = ch.statEnhance;
  const parts: StatPart[] = [];
  const add = (label: string, s: Stat3) => parts.push({ label, ...s });

  add(`레벨 ${g.level}`, L);

  if (g.grade > 0) {
    const s = zero();
    for (const k of KEYS) s[k] = L[k] * (e.gradeRatioPct / 100) * g.grade + e.grade[k] * g.grade;
    add(`한돌 ${g.grade}`, s);
  }

  if (g.core > 0) {
    const s = zero();
    for (const k of KEYS) s[k] = (L[k] * CORE_BASE_MULT * (e.coreRatioPct[k] / 100) + CORE_FIXED[k]) * g.core;
    add(`코강 ${g.core} (근사)`, s);
  }

  {
    const s = zero();
    const seen = new Set<EquipPart>();
    for (const eq of g.equips) {
      if (eq.tid === 0) continue;
      if (seen.has(eq.part)) throw new Error(`${ch.name}: ${eq.part} 장비 중복`);
      seen.add(eq.part);
      const row = t.equip[eq.tid];
      if (!row) throw new Error(`${ch.name}: 장비 tid ${eq.tid} 테이블에 없음`);
      if (row.part !== eq.part) throw new Error(`${ch.name}: 장비 ${eq.tid}는 ${row.part}인데 ${eq.part}에 장착`);
      if (row.class !== 'All' && row.class !== ch.class) throw new Error(`${ch.name}(${ch.class}): ${row.class} 전용 장비 ${eq.tid}`);
      if (!Number.isInteger(eq.lv) || eq.lv < 0 || eq.lv > 5) throw new Error(`${ch.name}: 장비 강화 ${eq.lv} (0~5)`);
      for (const k of KEYS) s[k] += row.stat[k] * (1 + 0.1 * eq.lv);
    }
    if (seen.size > 0) add(`장비 ${seen.size}부위`, s);
  }

  // 호감도 0 = 호감도 없는 니케 (R 등). 1레벨도 가산 0
  if (g.attractive > 0) {
    const row = t.attractive[g.attractive];
    if (!row) throw new Error(`${ch.name}: 호감도 ${g.attractive} 테이블에 없음`);
    add(`호감도 ${g.attractive}`, row[ch.class]);
  }

  if (g.collection) {
    const row = t.collection[g.collection.tid];
    if (!row) throw new Error(`${ch.name}: 소장품 tid ${g.collection.tid} 테이블에 없음`);
    if (row.weapon !== ch.weapon.type) throw new Error(`${ch.name}(${ch.weapon.type}): ${row.weapon} 소장품 ${g.collection.tid}`);
    const lv = g.collection.lv;
    const s = { hp: row.levels.hp[lv], atk: row.levels.atk[lv], def: row.levels.def[lv] };
    if (s.hp === undefined || s.atk === undefined || s.def === undefined) throw new Error(`${ch.name}: 소장품 레벨 ${lv} 없음`);
    add(`소장품 Lv${lv}`, s as Stat3);
  }

  {
    const s = zero();
    const pick = (type: string, subType: string, level: number) => {
      const row = Object.values(t.recycle).find((r) => r.type === type && r.subType === subType);
      if (!row) throw new Error(`재활용 연구소 ${type}/${subType} 테이블에 없음`);
      for (const k of KEYS) s[k] += row.perLevel[k] * level;
    };
    pick('Personal', 'Personal', g.recycle.personal);
    pick('Class', ch.class, g.recycle.class);
    pick('Corporation', ch.corporation, g.recycle.corporation);
    add(`재활용 ${g.recycle.personal}/${g.recycle.class}/${g.recycle.corporation}`, s);
  }

  if (g.cube) {
    const row = t.cube[g.cube.tid];
    if (!row) throw new Error(`${ch.name}: 큐브 tid ${g.cube.tid} 테이블에 없음 (지금은 렐릭 베어만 수집)`);
    const i = g.cube.lv - 1;
    const s = { hp: row.levels.hp[i], atk: row.levels.atk[i], def: row.levels.def[i] };
    if (s.hp === undefined || s.atk === undefined || s.def === undefined) throw new Error(`${ch.name}: 큐브 레벨 ${g.cube.lv} 없음`);
    add(`큐브 ${row.name} Lv${g.cube.lv}`, s as Stat3);
  }

  const sum = zero();
  for (const p of parts) for (const k of KEYS) sum[k] += p[k];
  // 반올림: 04 검산에서 HP·ATK 정확 일치, DEF만 0.5 차이(블라링크 29,624 vs 계산 29,624.52) — 게임 내부 반올림 단계 미확인
  const total = { hp: Math.round(sum.hp), atk: Math.round(sum.atk), def: Math.round(sum.def) };
  return { total, parts };
}

/** 계산 로그 (항목별 한 줄) */
export function formatStats(name: string, r: StatResult): string {
  const f = (n: number) => Math.round(n).toLocaleString('ko-KR').padStart(10);
  const lines = r.parts.map((p) => `  ${p.label.padEnd(22)} HP ${f(p.hp)}  ATK ${f(p.atk)}  DEF ${f(p.def)}`);
  lines.push(`  ${'= 표시 스탯'.padEnd(22)} HP ${f(r.total.hp)}  ATK ${f(r.total.atk)}  DEF ${f(r.total.def)}`);
  return `${name}\n${lines.join('\n')}`;
}
