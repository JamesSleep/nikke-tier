// 훈련장 실측 테스트 케이스 형식 (docs/05 측정 1~6)
//
// 원칙
// - 05에 적힌 숫자만 옮김. 05에 없는 값은 넣지 않고 note로 남김
// - 버프는 "그 구간에 조종 니케(subject)에게 걸려 있던 것" 전부. 스킬 버프는 출처(니케·슬롯)를 적어서
//   스킬 초안(data/skills-draft) 값과 자동 대조함
// - OL·소장품·큐브는 구간과 무관하게 항상 켜져 있으므로 UnitState에 둠

import type { DAMAGE_BUCKETS, OTHER_BUCKETS } from '../skills/schema.ts';

export type SkillSlot = 'skill1' | 'skill2' | 'ulti';

/** 스킬 초안의 항목 이름 (schema.ts) 중 05 측정에 나온 것 */
export type BuffStat =
  | (typeof DAMAGE_BUCKETS)[keyof typeof DAMAGE_BUCKETS][number]
  | (typeof OTHER_BUCKETS)['최종 공격력'][number];

/** OL 옵션 합계 % (블라링크/인게임 표시 합) */
export interface OverloadTotals {
  우월코드?: number;
  공격력?: number;
  '크리 대미지'?: number;
  '크리 확률'?: number;
  '차지 속도'?: number;
  '최대 장탄'?: number;
}

export interface UnitState {
  id: number;
  /** 블라링크 표시 공격력, 렐릭 베어 Lv15 포함 (시공증 기준값 = 이 값, 05) */
  displayAtk: number;
  displayDef?: number;
  displayHp?: number;
  skillLevels: Record<SkillSlot, number>;
  ol?: OverloadTotals;
  /** 렐릭 베어 Lv15. antiCodePct = 안티 코드 스킬 (우월 버킷 합산) */
  cube?: { level: 15; atk: 2_780; antiCodePct?: number };
  /** 무기별 소장품 Lv15 1번 스킬 */
  collection?: { level: 15; stat: '차지 대미지 배율' | '코어 대미지'; valuePct: number };
  note?: string;
}

export interface PhaseBuff {
  /** 시전자 캐릭 id */
  from: number;
  slot: SkillSlot;
  stat: BuffStat;
  /** 1중첩 값 (스킬 레벨 반영된 %) */
  valuePct: number;
  /** '공격력'일 때만. 대상 = 자기 공증, 시전자 = 시공증 (시전자 표시 공격력 × %) */
  scaleFrom?: '대상' | '시전자';
  /** 버프가 적용된 시점의 중첩 수 (05: 적용 시점 중첩으로 고정). 없으면 1 */
  stacks?: number;
  note?: string;
}

export type Attack =
  | {
      kind: '평타';
      /** 무기 변경 버스트(신살 만개) 중이면 교체된 계수 % */
      weaponChangePct?: number;
    }
  | {
      kind: '스킬';
      from: number;
      slot: SkillSlot;
      /** 원문 계수 % (스킬 레벨 반영) */
      coefficientPct: number;
      /** 단일 대상에 계수를 나눠 맞는 히트 수 (흑영 6타 = 3). 이 Hit은 그중 1히트 */
      splitHits: number;
      distributed: boolean;
      projectile: boolean;
      /** 다른 효과가 계수를 곱한 것 (신살 난무 거합 ×2) */
      coefficientMultiplier?: number;
    };

export interface Hit {
  label: string;
  attack: Attack;
  /** 코어 명중 (평타만 의미) */
  core: boolean;
  crit: boolean;
  /** 조종 니케가 이 허수아비에게 우월 */
  superior: boolean;
  /** 적정거리 안. 적정거리 없는 무기(RL)·스킬은 null */
  inRange: boolean | null;
  /** false면 렐릭 베어를 뺀 상태: 표시 공격력 −2,780, 안티 코드 없음 */
  cube: boolean;
  /** 05에 적힌 측정 전 예측값. 없으면 null */
  predicted: number | null;
  /** 훈련장 실측 */
  measured: number;
  note?: string;
}

export interface Phase {
  label: string;
  fullBurst: boolean;
  buffs: PhaseBuff[];
  /** 05에 적힌 (최종 공격력 − 방어력). 큐브 O 기준 */
  finalAtkMinusDef?: number;
  hits: Hit[];
  note?: string;
}

export interface Measurement {
  no: number;
  date: string;
  title: string;
  /** 데미지 숫자를 읽은 니케 (훈련장은 조종 니케 숫자만 표시) */
  subject: number;
  /** 훈련장 허수아비 방어력 */
  targetDefense: number;
  squad: UnitState[];
  phases: Phase[];
  /** 원인 미확인 숫자 — 테스트 대상 아님 */
  unresolved?: { label: string; measured: number; note: string }[];
  note?: string;
}
