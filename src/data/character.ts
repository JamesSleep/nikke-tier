// 가공 캐릭 JSON(data/characters/{id}.json) → 시뮬용 Character
//
// 원칙
// - 런타임 검사: 필드가 없거나 타입·값이 예상 밖이면 바로 에러 (캐릭 id + 필드 이름). `as` 캐스팅으로 넘기지 않음
// - 단위 변환은 여기서 한 번만: JSON 1/100 단위 → % 또는 초 (docs/05 "JSON 단위")
// - 단위·의미가 아직 확인 안 된 필드는 이름 끝에 `Raw`를 붙여 원본 값 그대로 둠 (05 "후딜 필드 미확정")
// - 스킬 효과는 여기서 다루지 않음 → data/skills-draft (src/skills/schema.ts)

import { readFileSync } from 'node:fs';

// ── 값 목록 ─────────────────────────────────────────

export const RARITIES = ['SSR', 'SR', 'R'] as const;
export const CLASSES = ['Attacker', 'Defender', 'Supporter'] as const;
export const BURSTS = ['Step1', 'Step2', 'Step3', 'AllStep'] as const;
/** 버스트 사용 후 넘어가는 단계. 'Step1' = B1 재진입(티아 등), 'NextStep' = 다음 단계(레드 후드) */
export const BURST_NEXT = ['Step1', 'Step2', 'Step3', 'StepFull', 'NextStep'] as const;
export const WEAPONS = ['AR', 'SMG', 'SG', 'SR', 'RL', 'MG'] as const;
/** 05: UP = 매 발 차지 / DOWN_Charge = 첫 발만 차지 후 연사 / DOWN = 누르고 있으면 연사 */
export const INPUT_TYPES = ['UP', 'DOWN', 'DOWN_Charge'] as const;
export const FIRE_TYPES = ['Instant', 'InstantBox', 'HomingProjectile', 'ProjectileDirect', 'ProjectileCurve'] as const;
export const CORPORATIONS = ['ELYSION', 'MISSILIS', 'TETRA', 'PILGRIM', 'ABNORMAL'] as const;
/** JSON element 값 → 코드 이름 */
export const ELEMENTS = { Fire: '작열', Wind: '풍압', Iron: '철갑', Electronic: '전격', Water: '수냉' } as const;

export type Rarity = (typeof RARITIES)[number];
export type NikkeClass = (typeof CLASSES)[number];
export type Burst = (typeof BURSTS)[number];
export type BurstNext = (typeof BURST_NEXT)[number];
export type Weapon = (typeof WEAPONS)[number];
export type InputType = (typeof INPUT_TYPES)[number];
export type FireType = (typeof FIRE_TYPES)[number];
export type Corporation = (typeof CORPORATIONS)[number];
export type Element = (typeof ELEMENTS)[keyof typeof ELEMENTS];

/**
 * 우월 관계: 키 코드가 값 코드 적에게 우월 (작열 → 풍압 → 철갑 → 전격 → 수냉 → 작열).
 * JSON `weak_element_id`(자기가 약한 코드)로 만든 것과 같은지 테스트로 확인함
 */
export const SUPERIOR_TO: Readonly<Record<Element, Element>> = {
  작열: '풍압',
  풍압: '철갑',
  철갑: '전격',
  전격: '수냉',
  수냉: '작열',
};

/** 레벨 스탯 표 길이 (레벨 1~1400) */
export const MAX_LEVEL = 1400;

// ── 결과 타입 ───────────────────────────────────────

export interface WeaponData {
  type: Weapon;
  inputType: InputType;
  /** 이름과 실제 동작이 다를 수 있음 (05: 아니스 HomingProjectile인데 유도 안 됨) */
  fireType: FireType;
  /** 평타 무기 계수, 최종 공격력의 % (damage 5729 → 57.29) */
  damagePct: number;
  shotCount: number;
  maxAmmo: number;
  /** 재장전 시간, 초 (reload_time 200 → 2) */
  reloadSeconds: number;
  /** 차지 시간, 초 (charge_time 30 → 0.3). 차지 없는 무기는 0 */
  chargeSeconds: number;
  /** 풀차지 배율 % (full_charge_damage 15000 → 150). 차지 없는 무기는 100 */
  fullChargePct: number;
  /** 코어 판정 배율 % (core_damage_rate 20000 → 200). 코어·크리 버킷 기여분 = 이 값 − 100 */
  coreDamagePct: number;
  /** 적정거리 범위 (JSON bonusrange_min~max). 없으면 null (RL) */
  optimalRange: { min: number; max: number } | null;
  burstEnergy: {
    perShot: number;
    /** 타겟 판정 대상 1발 충전량. 훈련장 허수아비 = 타겟 (05 버스트 게이지) */
    targetPerShot: number;
    /** 풀차지 1발 충전 배율 % (full_charge_burst_energy 15000 → 150). 차지 없는 무기는 0 */
    fullChargePct: number;
  };
  /** 단위·의미 미확정 (05 "발사 타이밍") — PC 측정 후 변환 */
  timingRaw: {
    rate_of_fire: number;
    end_rate_of_fire: number;
    rate_of_fire_change_pershot: number;
    rate_of_fire_reset_time: number;
    maintain_fire_stance: number;
    fire_timing: number;
    spot_first_delay: number;
    spot_last_delay: number;
    spot_projectile_speed: number;
    reload_bullet: number;
    reload_start_ammo: number;
  };
}

export interface Character {
  id: number;
  resourceId: number;
  name: string;
  rarity: Rarity;
  class: NikkeClass;
  burst: Burst;
  burstNext: BurstNext;
  /** 버스트 재사용 시간, 초 (skill_cooltime 4000 → 40) */
  burstCooldownSeconds: number;
  element: Element;
  /** 이 니케가 우월인 적 코드 */
  superiorTo: Element;
  corporation: Corporation;
  /** 04: 호감도 최대 40 판정에 사용 */
  isOverspec: boolean;
  squad: string | null;
  /** 기본 크리 확률 % (critical_ratio 1500 → 15) */
  critRatePct: number;
  /** 기본 크리 배율 % (critical_damage 15000 → 150). 05 코어·크리 버킷 기여분 = 이 값 − 100 = 50 */
  critDamagePct: number;
  /** 레벨 i+1의 스탯 = 배열[i] */
  levelStats: { hp: readonly number[]; atk: readonly number[]; def: readonly number[] };
  /** stat_enhance_detail. ratio는 % (grade_ratio 200 → 2). 공식은 04 (C2에서 사용) */
  statEnhance: {
    gradeRatioPct: number;
    grade: { hp: number; atk: number; def: number };
    coreRatioPct: { hp: number; atk: number; def: number };
  };
  weapon: WeaponData;
  skillIds: { skill1: number; skill2: number; ulti: number };
}

// ── 검사 도구 ───────────────────────────────────────

type Obj = Record<string, unknown>;

class Reader {
  private readonly ctx: string;
  private readonly obj: Obj;

  constructor(ctx: string, obj: Obj) {
    this.ctx = ctx;
    this.obj = obj;
  }

  private where(key: string) {
    return `${this.ctx}.${key}`;
  }

  num(key: string): number {
    const v = this.obj[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${this.where(key)}: 숫자가 아님 (${JSON.stringify(v)})`);
    return v;
  }

  /** 0 이상 정수 */
  count(key: string): number {
    const v = this.num(key);
    if (!Number.isInteger(v) || v < 0) throw new Error(`${this.where(key)}: 0 이상 정수가 아님 (${v})`);
    return v;
  }

  str(key: string): string {
    const v = this.obj[key];
    if (typeof v !== 'string' || v === '') throw new Error(`${this.where(key)}: 문자열이 아님 (${JSON.stringify(v)})`);
    return v;
  }

  optStr(key: string): string | null {
    return this.obj[key] === undefined ? null : this.str(key);
  }

  oneOf<const T extends readonly string[]>(key: string, values: T): T[number] {
    const v = this.str(key);
    if (!values.includes(v)) throw new Error(`${this.where(key)}: 모르는 값 "${v}" (허용: ${values.join(', ')})`);
    return v;
  }

  child(key: string): Reader {
    const v = this.obj[key];
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${this.where(key)}: 객체가 아님`);
    return new Reader(this.where(key), v as Obj);
  }

  /** 길이가 정확히 length인 양의 정수 배열 */
  intList(key: string, length: number): number[] {
    const v = this.obj[key];
    if (!Array.isArray(v)) throw new Error(`${this.where(key)}: 배열이 아님`);
    if (v.length !== length) throw new Error(`${this.where(key)}: 길이 ${v.length} (예상 ${length})`);
    v.forEach((x, i) => {
      if (typeof x !== 'number' || !Number.isInteger(x) || x <= 0) throw new Error(`${this.where(key)}[${i}]: 양의 정수가 아님 (${x})`);
    });
    return v as number[];
  }

  list(key: string): Reader[] {
    const v = this.obj[key];
    if (!Array.isArray(v)) throw new Error(`${this.where(key)}: 배열이 아님`);
    return v.map((x, i) => {
      if (x === null || typeof x !== 'object' || Array.isArray(x)) throw new Error(`${this.where(key)}[${i}]: 객체가 아님`);
      return new Reader(`${this.where(key)}[${i}]`, x as Obj);
    });
  }
}

/** JSON 1/100 단위 → % 또는 초 */
const hundredth = (v: number) => v / 100;

// ── 변환 ────────────────────────────────────────────

function parseWeapon(r: Reader, range: { min: number; max: number }): WeaponData {
  const chargeSeconds = hundredth(r.count('charge_time'));
  return {
    type: r.oneOf('weapon_type', WEAPONS),
    inputType: r.oneOf('input_type', INPUT_TYPES),
    fireType: r.oneOf('fire_type', FIRE_TYPES),
    damagePct: hundredth(r.count('damage')),
    shotCount: r.count('shot_count'),
    maxAmmo: r.count('max_ammo'),
    reloadSeconds: hundredth(r.count('reload_time')),
    chargeSeconds,
    fullChargePct: hundredth(r.count('full_charge_damage')),
    coreDamagePct: hundredth(r.count('core_damage_rate')),
    // RL은 0~0. SG는 0~25 (범위 있음)
    optimalRange: range.max === 0 ? null : range,
    burstEnergy: {
      perShot: r.count('burst_energy_pershot'),
      targetPerShot: r.count('target_burst_energy_pershot'),
      fullChargePct: hundredth(r.count('full_charge_burst_energy')),
    },
    timingRaw: {
      rate_of_fire: r.num('rate_of_fire'),
      end_rate_of_fire: r.num('end_rate_of_fire'),
      rate_of_fire_change_pershot: r.num('rate_of_fire_change_pershot'),
      rate_of_fire_reset_time: r.num('rate_of_fire_reset_time'),
      maintain_fire_stance: r.num('maintain_fire_stance'),
      fire_timing: r.num('fire_timing'),
      spot_first_delay: r.num('spot_first_delay'),
      spot_last_delay: r.num('spot_last_delay'),
      spot_projectile_speed: r.num('spot_projectile_speed'),
      reload_bullet: r.num('reload_bullet'),
      reload_start_ammo: r.num('reload_start_ammo'),
    },
  };
}

/** 가공 JSON 한 개를 Character로. 테스트에서 일부러 깨진 객체를 넣어보려고 따로 둠 */
export function parseCharacter(json: unknown, ctx = 'character'): Character {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) throw new Error(`${ctx}: 객체가 아님`);
  const r = new Reader(ctx, json as Obj);
  const id = r.count('id');
  const c = new Reader(`${ctx}(${id})`, json as Obj);

  const elements = c.list('element_details');
  if (elements.length !== 1) throw new Error(`${ctx}(${id}).element_details: ${elements.length}개 (1개 예상)`);
  const element = ELEMENTS[elements[0]!.oneOf('element', Object.keys(ELEMENTS) as (keyof typeof ELEMENTS)[])];

  const range = { min: c.count('bonusrange_min'), max: c.count('bonusrange_max') };
  if (range.min > range.max) throw new Error(`${ctx}(${id}): 적정거리 min ${range.min} > max ${range.max}`);

  const subType = c.optStr('corporation_sub_type');
  if (subType !== null && subType !== 'OVERSPEC') throw new Error(`${ctx}(${id}).corporation_sub_type: 모르는 값 "${subType}"`);

  const enhance = c.child('stat_enhance_detail');
  const squad = (json as Obj)['squad_detail'] === undefined ? null : c.child('squad_detail').str('squad_name');

  return {
    id,
    resourceId: c.count('resource_id'),
    name: c.str('name_localkey'),
    rarity: c.oneOf('original_rare', RARITIES),
    class: c.oneOf('class', CLASSES),
    burst: c.oneOf('use_burst_skill', BURSTS),
    burstNext: c.oneOf('change_burst_step', BURST_NEXT),
    burstCooldownSeconds: hundredth(c.child('ulti_skill_detail').count('skill_cooltime')),
    element,
    superiorTo: SUPERIOR_TO[element],
    corporation: c.oneOf('corporation', CORPORATIONS),
    isOverspec: subType === 'OVERSPEC',
    squad,
    critRatePct: hundredth(c.count('critical_ratio')),
    critDamagePct: hundredth(c.count('critical_damage')),
    levelStats: {
      hp: c.intList('character_level_hp_list', MAX_LEVEL),
      atk: c.intList('character_level_attack_list', MAX_LEVEL),
      def: c.intList('character_level_defence_list', MAX_LEVEL),
    },
    statEnhance: {
      gradeRatioPct: hundredth(enhance.count('grade_ratio')),
      grade: { hp: enhance.count('grade_hp'), atk: enhance.count('grade_attack'), def: enhance.count('grade_defence') },
      coreRatioPct: {
        hp: hundredth(enhance.count('core_hp')),
        atk: hundredth(enhance.count('core_attack')),
        def: hundredth(enhance.count('core_defence')),
      },
    },
    weapon: parseWeapon(c.child('shot_detail'), range),
    skillIds: { skill1: c.count('skill1_id'), skill2: c.count('skill2_id'), ulti: c.count('ulti_skill_id') },
  };
}

/** 레벨 스탯 (레벨 1~1400) */
export function levelStat(ch: Character, level: number): { hp: number; atk: number; def: number } {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) throw new Error(`${ch.name}: 레벨 ${level}은 1~${MAX_LEVEL} 밖`);
  const i = level - 1;
  return { hp: ch.levelStats.hp[i]!, atk: ch.levelStats.atk[i]!, def: ch.levelStats.def[i]! };
}

// ── 파일 읽기 ───────────────────────────────────────

const DATA_DIR = new URL('../../data/characters/', import.meta.url);

export interface IndexEntry {
  id: number;
  name: string;
  burst: Burst;
  weapon: Weapon;
  element: Element;
}

/** data/characters/index.json (전체 목록) */
export function loadIndex(): IndexEntry[] {
  const json: unknown = JSON.parse(readFileSync(new URL('index.json', DATA_DIR), 'utf8'));
  if (!Array.isArray(json)) throw new Error('index.json: 배열이 아님');
  return json.map((row, i) => {
    if (row === null || typeof row !== 'object') throw new Error(`index.json[${i}]: 객체가 아님`);
    const r = new Reader(`index.json[${i}]`, row as Obj);
    return {
      id: r.count('id'),
      name: r.str('name'),
      burst: r.oneOf('burst', BURSTS),
      weapon: r.oneOf('weapon', WEAPONS),
      element: ELEMENTS[r.oneOf('element', Object.keys(ELEMENTS) as (keyof typeof ELEMENTS)[])],
    };
  });
}

const cache = new Map<number, Character>();

/** data/characters/{id}.json. 같은 id는 한 번만 읽음 */
export function loadCharacter(id: number): Character {
  const hit = cache.get(id);
  if (hit) return hit;
  const path = new URL(`${id}.json`, DATA_DIR);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`캐릭 id ${id}: data/characters/${id}.json 없음`);
  }
  const ch = parseCharacter(JSON.parse(text), `${id}.json`);
  if (ch.id !== id) throw new Error(`${id}.json: 내용 id가 ${ch.id}`);
  cache.set(id, ch);
  return ch;
}
