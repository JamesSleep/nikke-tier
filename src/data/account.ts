// 블라링크 계정 응답(raw/account/, scripts/fetch-account.ts) → 니케별 성장 상태
//
// 규칙
// - 레벨: 전원 싱크로 레벨 (동하 결정 2026-11-29 — 응답 lv는 디바이스 니케면 1, 고정 5명이면 200으로 옴)
// - OL: 장비 옵션 id → 응답 state_effects의 function_value (1/100 %) 합계
// - 원본은 gitignore. 이 모듈은 로컬에서만 동작 (파일이 없으면 에러)

import { readdirSync, readFileSync } from 'node:fs';
import { loadCharacter, loadIndex, type Character, type NikkeClass, type Corporation } from './character.ts';
import type { EquipPart } from './tables.ts';
import type { Growth } from '../stats/stats.ts';

const DIR = new URL('../../raw/account/', import.meta.url);

/** OL function_type → 표시 이름 (05·fixtures OverloadTotals와 같은 이름) */
export const OL_TYPES = {
  IncElementDmg: '우월코드',
  StatAtk: '공격력',
  StatDef: '방어력',
  StatCritical: '크리 확률',
  StatCriticalDamage: '크리 대미지',
  StatChargeTime: '차지 속도',
  StatChargeDamage: '차지 대미지',
  StatAmmoLoad: '최대 장탄',
  StatAccuracyCircle: '명중률',
} as const;
export type OlName = (typeof OL_TYPES)[keyof typeof OL_TYPES];

export interface AccountNikke {
  id: number;
  name: string;
  growth: Growth;
  skillLevels: { skill1: number; skill2: number; ulti: number };
  /** OL 합계 %. 차지 속도·명중률은 양수 = 좋아짐 (응답은 차지 시간·탄 퍼짐 −%) */
  ol: Partial<Record<OlName, number>>;
  /** OL 줄별 값 % (최대 장탄은 줄마다 따로 반올림 — 11-29 아니스 11발·흑영 FB 17발) */
  olValues: Partial<Record<OlName, number[]>>;
  /** OL 줄 수 (P3 "유효 줄 수" 후보용) */
  olLines: number;
  /** 계산에 반영 못 한 것 (기업 라벨 등) — 이 니케 스탯은 근사 */
  warnings: string[];
}

export interface Account {
  date: string;
  synchroLevel: number;
  nikkes: Map<number, AccountNikke>;
}

type Obj = Record<string, unknown>;

function latest(kind: string): { date: string; json: unknown } {
  let files: string[];
  try {
    files = readdirSync(DIR);
  } catch {
    throw new Error('raw/account/ 없음 — node scripts/fetch-account.ts 먼저 실행');
  }
  const re = new RegExp(`^blablalink_${kind}_(\\d{4}-\\d{2}-\\d{2})\\.json$`);
  const hit = files.flatMap((f) => (re.exec(f)?.[1] ? [{ f, date: re.exec(f)![1]! }] : [])).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!hit) throw new Error(`raw/account/blablalink_${kind}_*.json 없음`);
  return { date: hit.date, json: JSON.parse(readFileSync(new URL(hit.f, DIR), 'utf8')) };
}

const num = (o: Obj, k: string, ctx: string): number => {
  const v = o[k];
  if (typeof v !== 'number') throw new Error(`${ctx}.${k}: 숫자가 아님`);
  return v;
};
const data = (json: unknown, ctx: string): Obj => {
  const d = (json as Obj | null)?.['data'];
  if (d === null || typeof d !== 'object') throw new Error(`${ctx}: data 없음`);
  return d as Obj;
};

const CLASS_TID: Record<NikkeClass, number> = { Attacker: 1101, Defender: 1102, Supporter: 1103 };
const CORP_TID: Record<Corporation, number> = { ELYSION: 1201, MISSILIS: 1202, TETRA: 1203, PILGRIM: 1204, ABNORMAL: 1205 };
const PARTS: EquipPart[] = ['head', 'torso', 'arm', 'leg'];

export function loadAccount(): Account {
  const outpostFile = latest('outpost');
  const outpost = data(outpostFile.json, 'outpost')['outpost_info'] as Obj;
  const synchroLevel = num(outpost, 'synchro_level', 'outpost');
  const recycleLv = new Map<number, number>();
  for (const r of outpost['recycle_room_researches'] as Obj[]) recycleLv.set(num(r, 'tid', 'recycle'), num(r, 'lv', 'recycle'));
  const rlv = (tid: number) => recycleLv.get(tid) ?? 0;

  // name_code → 캐릭
  const byCode = new Map<number, Character>();
  for (const { id } of loadIndex()) {
    const raw = JSON.parse(readFileSync(new URL(`../../data/characters/${id}.json`, import.meta.url), 'utf8')) as Obj;
    byCode.set(num(raw, 'name_code', `${id}.json`), loadCharacter(id));
  }

  const details = latest('character-details');
  const batches = details.json as unknown[];
  const effects = new Map<string, Obj>();
  const rows: Obj[] = [];
  for (const b of batches) {
    const d = data(b, 'character-details');
    for (const s of d['state_effects'] as Obj[]) effects.set(String(s['id']), s);
    rows.push(...(d['character_details'] as Obj[]));
  }

  const nikkes = new Map<number, AccountNikke>();
  for (const r of rows) {
    const code = num(r, 'name_code', 'detail');
    const ch = byCode.get(code);
    if (!ch) throw new Error(`name_code ${code}: 가공 캐릭 데이터에 없음 (신규 캐릭이면 원본 재수집)`);
    const ctx = ch.name;

    const equips: Growth['equips'] = [];
    const ol: AccountNikke['ol'] = {};
    const olValues: AccountNikke['olValues'] = {};
    let olLines = 0;
    const warnings: string[] = [];
    for (const part of PARTS) {
      const tid = num(r, `${part}_equip_tid`, ctx);
      if (tid === 0) continue;
      const corp = num(r, `${part}_equip_corporation_type`, ctx);
      const tier = num(r, `${part}_equip_tier`, ctx);
      // 기업 라벨 보너스는 T9 이하에서만 의미 (04 미결) → 스탯에서 빠짐, 경고로 남김
      if (corp !== 0 && tier < 10) warnings.push(`${part} T${tier} 기업 라벨 보너스 미반영`);
      equips.push({ part, tid, lv: num(r, `${part}_equip_lv`, ctx) });
      for (const i of [1, 2, 3]) {
        const oid = num(r, `${part}_equip_option${i}_id`, ctx);
        if (oid === 0) continue;
        const fx = (effects.get(String(oid))?.['function_details'] as Obj[] | undefined)?.[0];
        if (!fx) throw new Error(`${ctx}: OL 옵션 ${oid} 효과가 응답에 없음`);
        const type = String(fx['function_type']) as keyof typeof OL_TYPES;
        const name = OL_TYPES[type];
        if (!name) throw new Error(`${ctx}: 모르는 OL 종류 ${type} (${oid})`);
        // 차지 시간·탄 퍼짐은 응답이 음수(줄어듦) → 차지 속도·명중률 ▲로 뒤집음
        const v = (num(fx, 'function_value', ctx) / 100) * (type === 'StatChargeTime' || type === 'StatAccuracyCircle' ? -1 : 1);
        ol[name] = Math.round(((ol[name] ?? 0) + v) * 100) / 100;
        (olValues[name] ??= []).push(v);
        olLines++;
      }
    }

    const favTid = num(r, 'favorite_item_tid', ctx);
    const cubeTid = num(r, 'harmony_cube_tid', ctx);
    nikkes.set(ch.id, {
      id: ch.id,
      name: ch.name,
      growth: {
        level: synchroLevel,
        grade: num(r, 'grade', ctx),
        core: num(r, 'core', ctx),
        attractive: num(r, 'attractive_lv', ctx),
        equips,
        collection: favTid === 0 ? null : { tid: favTid, lv: num(r, 'favorite_item_lv', ctx) },
        cube: cubeTid === 0 ? null : { tid: cubeTid, lv: num(r, 'harmony_cube_lv', ctx) },
        recycle: { personal: rlv(1001), class: rlv(CLASS_TID[ch.class]), corporation: rlv(CORP_TID[ch.corporation]) },
      },
      skillLevels: { skill1: num(r, 'skill1_lv', ctx), skill2: num(r, 'skill2_lv', ctx), ulti: num(r, 'ulti_skill_lv', ctx) },
      ol,
      olValues,
      olLines,
      warnings,
    });
  }
  return { date: details.date, synchroLevel, nikkes };
}
