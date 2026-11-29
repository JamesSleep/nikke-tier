// data/tables/*.json (scripts/extract-tables.ts 가공본) 읽기
import { readFileSync } from 'node:fs';
import type { NikkeClass, Weapon } from './character.ts';

export interface Stat3 {
  hp: number;
  atk: number;
  def: number;
}

export type EquipPart = 'head' | 'torso' | 'arm' | 'leg';

export interface EquipRow {
  part: EquipPart;
  class: NikkeClass | 'All';
  tier: string;
  name: string;
  /** 강화 0단계 스탯 */
  stat: Stat3;
}

export interface RecycleRow {
  type: 'Personal' | 'Class' | 'Corporation';
  subType: string;
  perLevel: Stat3;
}

export interface SkillRow {
  name: string;
  text: string;
  /** description_value 자리별 스킬 레벨 1~n 수치 */
  values: number[][];
}

export interface CollectionRow {
  weapon: Weapon;
  rare: string;
  name: string;
  /** 레벨 0~15 → [레벨] */
  levels: { hp: number[]; atk: number[]; def: number[] };
  skills: SkillRow[];
}

export interface CubeRow {
  name: string;
  /** 레벨 1~15 → [레벨 − 1] */
  levels: { hp: number[]; atk: number[]; def: number[] };
  /** 큐브 레벨 → 스킬 1~3 레벨 ([스킬][레벨 − 1]) */
  skillLevels: number[][];
  skills: SkillRow[];
}

export interface Tables {
  equip: Record<string, EquipRow>;
  attractive: Record<string, Record<NikkeClass, Stat3>>;
  recycle: Record<string, RecycleRow>;
  collection: Record<string, CollectionRow>;
  cube: Record<string, CubeRow>;
}

let cached: Tables | undefined;

export function loadTables(): Tables {
  if (cached) return cached;
  const read = <T>(name: string): T => {
    try {
      return JSON.parse(readFileSync(new URL(`../../data/tables/${name}.json`, import.meta.url), 'utf8')) as T;
    } catch (e) {
      throw new Error(`data/tables/${name}.json 읽기 실패 — node scripts/extract-tables.ts 실행 필요 (${(e as Error).message})`);
    }
  };
  cached = {
    equip: read('equip'),
    attractive: read('attractive'),
    recycle: read('recycle'),
    collection: read('collection'),
    cube: read('cube'),
  };
  return cached;
}
