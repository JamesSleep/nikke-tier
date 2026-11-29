// 스킬 효과 구조 (초안). 틀: docs/02 "trigger / target / effect / duration / stack",
// 버킷 이름: docs/05 데미지 공식.

/** 스킬 레벨 1~10 값. 단위는 원문 표기 그대로 (%, 초, 회, 발, 기) */
export type Levels = number[];

export interface LevelValue {
  /** 원문 `{description_value_NN}`의 NN */
  ref: number;
  levels: Levels;
}

/** 원문에 레벨 변수로 있으면 LevelValue, 문장에 숫자가 박혀 있으면 number */
export type Num = LevelValue | number;

// ── 버킷 ────────────────────────────────────────────

// 효과 분류 4종 (2026-11-28): 데미지 버킷 / 사이클 / 명중(보류) / 딜 무관
export const CATEGORIES = ['데미지 버킷', '사이클', '명중(보류)', '딜 무관'] as const;

/**
 * 분류는 그 줄의 '수치 효과'에 대한 것. 줄에 붙은 상태·중첩·회복 이벤트는
 * 다른 효과의 조건·발동에 쓰이므로 분류와 상관없이 시뮬이 처리해야 함
 * (예: 나유타 기억 흡수 = 명중률 줄, 크라운 회복 = 딜 무관 줄이지만 공대 버프를 발동).
 */
export type Category = (typeof CATEGORIES)[number];

/**
 * '데미지 버킷' 분류: 05 공식의 버킷 → 그 버킷에 들어가는 항목.
 * 같은 버킷 안에서도 항목마다 적용 대상 공격이 달라서(분배·발사체) 둘 다 적는다.
 */
export const DAMAGE_BUCKETS = {
  '차지 항': ['차지 대미지 배율', '차지 대미지 증가'],
  '코어·크리': ['코어 대미지', '크리 대미지'],
  /** 평타·스킬 크리 기대값 */
  '크리 확률': ['크리티컬 확률'],
  '공대': ['공격 대미지', '발사체 폭발 대미지'],
  '받는·분배': ['받는 대미지', '분배 대미지'],
  '우월': ['우월코드 대미지'],
} as const;

/** appliesTo를 쓰지 않는 버킷 */
export const OTHER_BUCKETS = {
  '최종 공격력': ['공격력'], // scaleFrom 대상 = 자기 공증, 시전자 = 시전자 공증
  /** 시뮬이 반드시 사용 */
  '사이클': ['최대 장탄 수', '재장전 속도', '차지 속도', '버스트 게이지 충전 속도'],
  /** 오토 전탄 명중 가정이라 지금은 계산에 안 씀. 데이터만 보존 */
  '명중(보류)': ['명중률'],
  '딜 무관': ['방어력', '최대 체력', '받는 체력 회복량', '폭발 범위', '일반 공격 폭'],
} as const;

export const BUCKET_STATS = { ...DAMAGE_BUCKETS, ...OTHER_BUCKETS } as const;

export type DamageBucket = keyof typeof DAMAGE_BUCKETS;
export type OtherBucket = keyof typeof OTHER_BUCKETS;
export type Bucket = keyof typeof BUCKET_STATS;

export const BUCKET_CATEGORY: Record<Bucket, Category> = {
  '차지 항': '데미지 버킷',
  '코어·크리': '데미지 버킷',
  '크리 확률': '데미지 버킷',
  '공대': '데미지 버킷',
  '받는·분배': '데미지 버킷',
  '우월': '데미지 버킷',
  '최종 공격력': '데미지 버킷',
  '사이클': '사이클',
  '명중(보류)': '명중(보류)',
  '딜 무관': '딜 무관',
};

/** '분배 스킬' = 분배 대미지 스킬만, '발사체' = 런처 평타 + 발사체 스킬 */
export type AttackKind = '평타' | '스킬' | '분배 스킬' | '발사체';

// ── trigger / 조건 / target ─────────────────────────

export type Trigger =
  | { on: '전투 시작' | '적 등장' }
  /** 조건이 성립하는 동안 계속 */
  | { on: '상시' }
  /** 버스트 스킬 문장. 자기 버스트를 썼을 때 */
  | { on: '버스트 사용' }
  | { on: '버스트 단계 진입'; step: 1 | 2 | 3 }
  | { on: '풀 버스트 타임 시작' | '풀 버스트 타임 종료' }
  | { on: '일반 공격' }
  | { on: '일반 공격 횟수'; kind: '공격' | '명중' | '크리티컬 명중'; count: Num }
  | { on: '풀 차지 공격' }
  /** [공격 횟수 별 효과] [단계별 효과만 적용]: 카운터가 count일 때 이 단계 효과만 발동 */
  | { on: '풀 차지 공격'; counter: string; count: number; stageOnly: true }
  | { on: '풀 차지 공격 명중'; core?: true }
  | { on: '주기'; seconds: Num }
  | { on: '아군 소비 탄 합'; shots: Num }
  | { on: '효과 적용'; name: string }
  /** 분배 회복은 제외 (docs/02) */
  | { on: '회복 효과 적용' }
  | { on: '여러 시점'; of: Trigger[] };

export type Condition =
  | { if: '자신 상태'; name: string; has: boolean }
  | { if: '자신 상태 최대 중첩'; name: string }
  | { if: '자신 상태 중첩 이상'; name: string; stacks: Num }
  | { if: '자신 생존' }
  | { if: '아군 버스트 단계'; step: Num; excludeSelf: boolean; exists: boolean }
  | { if: '동일 스쿼드 아군 있음' }
  | { if: '풀 버스트 중' }
  /** [사용 횟수 별 효과] [하위 효과 중복 적용]: 이 트리거가 n번째 이상일 때 */
  | { if: '사용 횟수 이상'; count: number }
  | { if: '대상이 타겟'; is: boolean }
  | { if: '대상 상태'; name: string }
  | { if: '버스트를 이 단계로 사용'; step: 1 | 3 };

export type Target =
  | { scope: '자신' }
  | {
      scope: '아군';
      select:
        | '전체'
        | '직전 버스트 사용'
        | '직전 버스트 미사용'
        | '자신과 자신보다 최종 방어력이 낮은'
        | '최종 공격력 최저 Step 3';
      count?: Num;
    }
  | {
      scope: '적';
      select: '대상' | '전체' | '무작위' | '조준선 최근접' | '최종 방어력 최저' | '공격 범위 내';
      count?: Num;
    };

// ── effect ──────────────────────────────────────────

interface BuffBase {
  kind: 'buff';
  value: Num;
  /** 원문이 ▼인 것 */
  down?: true;
  /** 수치 기준. '대상' = 받는 사람 자신의 스탯 비례, '시전자' = 시전자 스탯 비례 */
  scaleFrom?: '대상' | '시전자';
  scaleStat?: '표시 공격력' | '표시 방어력' | '표시 최대 체력' | '차지 속도';
  /** value × 이 상태의 중첩 수. 적용 시점 중첩으로 고정 (05) */
  perStackOf?: string;
}

export type BuffEffect =
  | {
      [B in DamageBucket]: BuffBase & {
        bucket: B;
        stat: (typeof DAMAGE_BUCKETS)[B][number];
        appliesTo: AttackKind[];
      };
    }[DamageBucket]
  | {
      [B in OtherBucket]: BuffBase & { bucket: B; stat: (typeof OTHER_BUCKETS)[B][number] };
    }[OtherBucket];

/** 스킬 데미지. value = 시전자 최종 공격력의 % (05 "스킬 데미지" 식) */
export interface DamageEffect {
  kind: 'damage';
  value: LevelValue;
  scaleFrom: '시전자';
  scaleStat: '최종 공격력';
  /** true면 받는·분배 버킷의 '분배 대미지'가 적용됨 */
  distributed: boolean;
  /** true면 공대 버킷의 '발사체 폭발 대미지'가 적용됨. 원문으로 알 수 없으면 'unknown' */
  projectile: boolean | 'unknown';
  /** [N회 순차 공격] */
  sequentialHits?: Num;
  /** duration 동안 이 간격으로 반복 */
  everySeconds?: number;
  /** 원문에 없고 실측으로만 아는 것: 단일 대상일 때 계수를 나눠 맞는 히트 수 */
  singleTargetHits?: { hits: number; source: string };
}

/** 지속 없이 한 번 일어나는 것 */
export type InstantEffect =
  | { kind: 'instant'; stat: '탄환 충전'; value: Num; unit: '%' | '발' }
  | { kind: 'instant'; stat: '버스트 게이지 충전'; value: Num; unit: '%' }
  | { kind: 'instant'; stat: '버스트 재사용 시간 감소'; value: Num; unit: '초' }
  | { kind: 'instant'; stat: '회복' | '보호막'; value: Num; unit: '%'; scaleStat: '시전자 최종 최대 체력' | '시전자 최대 체력'; everySeconds?: number }
  | { kind: 'instant'; stat: '해로운 효과 중첩 감소'; value: Num; unit: '개' }
  /** 상태 해제는 분류가 '사이클' (시뮬이 반드시 처리) */
  | { kind: 'instant'; stat: '상태 해제'; name: string };

/** 수치 없는 상태 부여 */
export interface StatusEffect {
  kind: 'status';
  name: '관통 특화' | '불굴' | '무적' | '도발' | '기절' | '장탄 수 무한' | '차지 속도 증가 효과 면역' | '차지 속도 감소 효과 면역';
}

export interface WeaponChangeEffect {
  kind: 'weaponChange';
  /** 최종 공격력 % (평타 무기 계수 교체) */
  damage: LevelValue;
  chargeSeconds?: number;
  fullChargeDamage?: number;
}

export interface ChargeTimeFixEffect {
  kind: 'fixChargeTime';
  seconds: Num;
}

export interface BurstStepEffect {
  kind: 'burstStep';
  mode: '변경' | '재진입';
  step: Num;
}

export type Modification =
  /** 카운터 최대치 덮어쓰기 */
  | { counter: string; max: number }
  /** 다른 효과 줄(no)의 발동 횟수 덮어쓰기 */
  | { no: number; param: 'trigger.count'; set: number }
  /** 다른 효과 줄(no)의 계수 곱 */
  | { no: number; param: 'effect.value'; multiply: number };

/** 다른 효과의 파라미터를 duration 동안 덮어씀 */
export interface ModifyEffect {
  kind: 'modify';
  changes: Modification[];
}

export type Effect =
  | BuffEffect
  | DamageEffect
  | InstantEffect
  | StatusEffect
  | WeaponChangeEffect
  | ChargeTimeFixEffect
  | BurstStepEffect
  | ModifyEffect;

// ── 효과 줄 ─────────────────────────────────────────

export type Duration = { seconds: Num } | '지속';

export interface Stack {
  max: Num;
}

/** 이름 붙은 상태 ([취기 : …]). 같은 이름을 조건·해제에서 참조 */
export interface NamedState {
  name: string;
  /** 해로운 효과 여부 (docs/02 10번). 확인된 것만 적음 */
  harmful?: true;
}

/**
 * pattern = 원문 문구만으로 기계적 규칙에 대응
 * manual  = 원문 밖 정보(실측·해석)가 필요
 */
export type SupportedLine = {
  no: number;
  parse: 'pattern' | 'manual';
  category: Category;
  trigger: Trigger;
  conditions?: Condition[];
  target: Target;
  effect: Effect;
  duration?: Duration;
  stack?: Stack;
  state?: NamedState;
  /** 같은 trigger 안에서 순서가 결과를 바꿀 때만. 작은 번호 먼저 */
  order?: number;
  unremovable?: true;
  /** 전투 중 발동 횟수 제한 */
  maxActivations?: Num;
  note?: string;
};

/** 틀에 안 들어가는 고유 메커니즘. 원문 그대로 보관, 시뮬은 "고유 메커니즘 미반영" 태그 */
export type UnsupportedLine = {
  no: number;
  parse: 'unsupported';
  category: Category;
  /** true면 시뮬 대상에서 제외 */
  excluded?: true;
  raw: string;
  refs: LevelValue[];
  note?: string;
};

export type EffectLine = SupportedLine | UnsupportedLine;

export interface Counter {
  id: string;
  on: '풀 차지 공격';
  /** 평시 최대치 */
  max: number;
  note?: string;
  /** onBurstStart/End = 자기 버스트(만개) 효과의 시작·종료. 'unknown' = 미확인. 시뮬이 이 시점을 넘어가야 하면 에러를 내야 함 */
  reset: {
    atMax: boolean | 'unknown';
    onBurstStart: boolean | 'unknown';
    onBurstEnd: boolean | 'unknown';
  };
}

export interface SkillDraft {
  slot: 'skill1' | 'skill2' | 'ulti';
  name: string;
  /** description_localkey 원문 그대로 */
  raw: string;
  cooltimeSeconds?: number;
  counters?: Counter[];
  effects: EffectLine[];
}

export interface CharacterSkillDraft {
  id: number;
  name: string;
  /** 동하 확인 전 = 'draft' */
  status: 'draft' | 'confirmed';
  /** 고유 메커니즘 전용 핸들러 id (src/skills/handlers.ts) */
  handler?: string;
  skills: SkillDraft[];
}
