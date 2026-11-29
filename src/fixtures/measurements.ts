// docs/05 측정 1~6 → 테스트 케이스. 숫자를 고칠 땐 05와 같이 고칠 것
import { MVP } from '../data/mvp.ts';
import type { Attack, Hit, Measurement, PhaseBuff, UnitState } from './types.ts';

const { 흑영, 신살, 아니스스타, 크라운, 나유타, 리틀머메이드, 마스트, 앵커, 리버렐리오 } = MVP;

// ── 니케 상태 ───────────────────────────────────────

const ALL10 = { skill1: 10, skill2: 10, ulti: 10 } as const;

/** 측정 1 상태: LV541 / 3돌 + 코강3 / T10 OL 4부위 5강 / 호감도 40 / 재활용 142(추정) */
const HEUGYEONG: UnitState = {
  id: 흑영,
  displayAtk: 251_794,
  displayDef: 38_933,
  displayHp: 5_923_482,
  skillLevels: ALL10,
  ol: { 우월코드: 94.22, 공격력: 40.91, '차지 속도': 8.37, '최대 장탄': 36.06 },
  cube: { level: 15, atk: 2_780, antiCodePct: 19.09 },
  collection: { level: 15, stat: '차지 대미지 배율', valuePct: 9.47 },
};

const SINSAL: UnitState = {
  id: 신살,
  displayAtk: 230_070,
  displayDef: 35_716,
  skillLevels: ALL10,
  ol: { 우월코드: 85.8, 공격력: 36.14, '크리 대미지': 42.24, '차지 속도': 1.98 },
  cube: { level: 15, atk: 2_780 },
  collection: { level: 15, stat: '코어 대미지', valuePct: 17.04 },
  note: '스킬 레벨은 05에 따로 안 적힘 → 05 수치(거합 109%·만개 115%)가 Lv10 값이라 10으로 둠. 안티 코드 값 기록 없음(우월 측정 없음)',
};

const ANIS: UnitState = { id: 아니스스타, displayAtk: 163_792, displayDef: 43_517, skillLevels: ALL10 };
const CROWN: UnitState = { id: 크라운, displayAtk: 161_738, displayDef: 37_688, skillLevels: ALL10 };
const NAYUTA: UnitState = { id: 나유타, displayAtk: 198_168, skillLevels: ALL10 };
const MERMAID: UnitState = { id: 리틀머메이드, displayAtk: 191_610, skillLevels: ALL10, note: 'OL은 동하 기록 (버퍼라 딜 계산 미사용)' };
const MAST: UnitState = { id: 마스트, displayAtk: 203_276, skillLevels: ALL10, note: 'OL은 동하 기록 (버퍼라 딜 계산 미사용)' };
const ANCHOR: UnitState = {
  id: 앵커,
  displayAtk: 186_261,
  skillLevels: { skill1: 7, skill2: 10, ulti: 10 },
  note: '기록값 183,481은 큐브 제외 → +2,780 보정 (05)',
};
const LIBER: UnitState = {
  id: 리버렐리오,
  displayAtk: 240_602,
  skillLevels: ALL10,
  ol: { 공격력: 43.03, 우월코드: 81.61, '최대 장탄': 68.93, '크리 확률': 2.98 },
};

// ── 버프 (05 표기 그대로) ─────────────────────────────

const buff = (from: number, slot: PhaseBuff['slot'], stat: PhaseBuff['stat'], valuePct: number, extra: Partial<PhaseBuff> = {}): PhaseBuff => ({
  from,
  slot,
  stat,
  valuePct,
  ...extra,
});

/** 흑영 만개 자버프 */
const HY_BURST = [
  buff(흑영, 'ulti', '공격력', 115.12, { scaleFrom: '대상' }),
  buff(흑영, 'ulti', '차지 대미지 증가', 169.63),
];
/** 아니스 : 스타 → 아군 (풀버스트 중) */
const ANIS_FB = [
  buff(아니스스타, 'skill2', '공격 대미지', 34),
  buff(아니스스타, 'skill2', '발사체 폭발 대미지', 92.03),
  buff(아니스스타, 'skill2', '공격력', 35.01, { scaleFrom: '시전자' }),
];
/** 나유타 기억 흡수 (3초마다, 5초 지속 → 사실상 상시) */
const NAYUTA_ALWAYS = [
  buff(나유타, 'skill1', '코어 대미지', 25.15),
  buff(나유타, 'skill1', '공격력', 30.16, { scaleFrom: '시전자' }),
];
const NAYUTA_BURST = buff(나유타, 'ulti', '공격 대미지', 35.45, { note: '15초 — 풀버스트 종료 후에도 남음' });
/** 세이렌 : 리틀 머메이드 받는 대미지 (적 디버프, 상시) */
const MERMAID_TAKEN = buff(리틀머메이드, 'skill2', '받는 대미지', 5.05);
/** 세이렌 : 리틀 머메이드 → 풀버스트마다 (B1 = 세이렌 혼자) */
const MERMAID_FB = [buff(리틀머메이드, 'skill1', '공격 대미지', 4), buff(리틀머메이드, 'ulti', '공격 대미지', 10.13)];
/** 마스트 취기 상시 (중첩 무관) */
const MAST_DRUNK = buff(마스트, 'skill1', '공격력', 35.02, { scaleFrom: '시전자', note: '취기 있는 동안. 크리 확률 20.05%도 같이' });
const MAST_BURST = (stacks: number) => [
  buff(마스트, 'ulti', '크리 대미지', 40.04),
  buff(마스트, 'ulti', '공격 대미지', 15.04),
  buff(마스트, 'ulti', '공격력', 20.06, { scaleFrom: '시전자', stacks }),
];

// ── 히트 ────────────────────────────────────────────

const 평타 = (label: string, predicted: number | null, measured: number, over: Partial<Hit> = {}): Hit => ({
  label,
  attack: { kind: '평타' },
  core: true,
  crit: false,
  superior: false,
  inRange: null,
  cube: true,
  predicted,
  measured,
  ...over,
});

/** 흑영 스킬1 파죽: 3타 283.03% / 6타 565% 분배 (단일 대상 3히트) / 9타 848.03% 분배. 만개 중엔 1·2·3타 */
const HY_SKILL: Record<3 | 6 | 9, Attack> = {
  3: { kind: '스킬', from: 흑영, slot: 'skill1', coefficientPct: 283.03, splitHits: 1, distributed: false, projectile: false },
  6: { kind: '스킬', from: 흑영, slot: 'skill1', coefficientPct: 565, splitHits: 3, distributed: true, projectile: false },
  9: { kind: '스킬', from: 흑영, slot: 'skill1', coefficientPct: 848.03, splitHits: 1, distributed: true, projectile: false },
};

const 흑영스킬 = (label: string, step: 3 | 6 | 9, predicted: number | null, measured: number, over: Partial<Hit> = {}): Hit => ({
  label,
  attack: HY_SKILL[step],
  core: false,
  crit: false,
  superior: false,
  inRange: null,
  cube: true,
  predicted,
  measured,
  ...over,
});

const GEOHAP = (multiplier?: number): Attack => ({
  kind: '스킬',
  from: 신살,
  slot: 'skill1',
  coefficientPct: 109,
  splitHits: 1,
  distributed: false,
  projectile: false,
  ...(multiplier === undefined ? {} : { coefficientMultiplier: multiplier }),
});

const 거합 = (label: string, predicted: number, measured: number, over: Partial<Hit> = {}): Hit => ({
  label,
  attack: GEOHAP(),
  core: false,
  crit: false,
  superior: false,
  inRange: null,
  cube: true,
  predicted,
  measured,
  ...over,
});

// ── 측정 ────────────────────────────────────────────

export const MEASUREMENTS: Measurement[] = [
  {
    no: 1,
    date: '2026-11-21',
    title: '홍련 : 흑영 단독 (혼자 출전 → 버스트 없음)',
    subject: 흑영,
    targetDefense: 101,
    squad: [HEUGYEONG],
    phases: [
      {
        label: '단독',
        fullBurst: false,
        buffs: [],
        finalAtkMinusDef: 354_702,
        hits: [
          평타('① 철갑(우월) 코어', null, 1_490_322, { superior: true, note: '기준점 (DEF 역산에 사용)' }),
          평타('② 비철갑 코어', 667_378, 667_378),
          평타('③ 비철갑 코어, 큐브 X', 660_008, 660_006, { cube: false }),
          평타('④ 철갑(우월) 코어, 큐브 X', 1_347_868, 1_347_865, { superior: true, cube: false }),
          평타('⑤ 비철갑 코어+크리', 834_222, 834_223, { crit: true, note: '곱 가설 예측 1,001,067 기각' }),
          흑영스킬('스킬1 3타', 3, 1_003_950, 1_003_913, { note: '예측은 DEF 90 가정' }),
          흑영스킬('스킬1 6타 1히트', 6, null, 668_022, { note: '예측은 1타 가정 2,004,129 → 실측 3히트 합 2,004,066' }),
          흑영스킬('스킬1 9타', 9, 3_008_064, 3_007_979, { note: '예측은 DEF 90 가정' }),
        ],
      },
    ],
  },
  {
    no: 2,
    date: '2026-11-22',
    title: '풀버스트, 크라운 스쿼드 (전격 허수아비 = 흑영 비우월)',
    subject: 흑영,
    targetDefense: 101,
    squad: [ANIS, CROWN, HEUGYEONG],
    note: '흑영 상태는 측정 1과 같다고 가정 (05에 따로 안 적힘)',
    phases: [
      {
        label: '풀버스트 (아니스 → 크라운 → 흑영)',
        fullBurst: true,
        buffs: [
          buff(크라운, 'ulti', '공격 대미지', 36.24),
          buff(크라운, 'skill1', '공격력', 64.51, { scaleFrom: '시전자' }),
          ...ANIS_FB,
          ...HY_BURST,
        ],
        finalAtkMinusDef: 806_248,
        hits: [
          흑영스킬('만개 1타', 3, 5_827_199, 5_827_113),
          흑영스킬('만개 2타 1히트', 6, 3_877_525, 3_877_467),
          흑영스킬('만개 3타', 9, 17_459_774, 17_459_516),
          평타('평타 코어 비크리', 10_110_697, 10_110_530),
        ],
      },
    ],
  },
  {
    no: 3,
    date: '2026-11-22',
    title: '나유타 스쿼드, 코어 대미지',
    subject: 흑영,
    targetDefense: 101,
    squad: [ANIS, NAYUTA, HEUGYEONG],
    note: '허수아비 코드 기록 없음 — 05 예측이 비우월로 계산해 일치했으므로 비우월',
    phases: [
      {
        label: '평시',
        fullBurst: false,
        buffs: [...NAYUTA_ALWAYS],
        hits: [
          흑영스킬('6타 1히트', 6, 780_584, 780_583),
          흑영스킬('9타', 9, 3_514_825, 3_514_822),
          평타('평타 코어 크리', 1_072_821, 1_072_852, { crit: true }),
        ],
      },
      {
        label: '풀버스트',
        fullBurst: true,
        buffs: [...NAYUTA_ALWAYS, NAYUTA_BURST, ...ANIS_FB, ...HY_BURST],
        hits: [
          평타('평타 코어', 10_480_698, 10_480_838),
          평타('평타 코어 크리', 12_385_241, 12_385_406, { crit: true }),
          흑영스킬('만개 1타', 3, 5_479_448, 5_479_439),
          흑영스킬('만개 2타 1히트', 6, 3_646_125, 3_646_119),
          흑영스킬('만개 3타', 9, 16_417_824, 16_417_797),
        ],
      },
      {
        label: '풀버스트 종료 후',
        fullBurst: false,
        buffs: [...NAYUTA_ALWAYS, NAYUTA_BURST],
        hits: [
          평타('평타 코어', 1_189_074, 1_189_108),
          평타('평타 코어 크리', 1_453_136, 1_453_179, { crit: true }),
          흑영스킬('9타', 9, 4_760_830, 4_760_826),
        ],
      },
    ],
    unresolved: [{ label: '종료 후 크리', measured: 1_750_607, note: '정체 미확인 (05 남은 것 3) — 다시 보이면 확인' }],
  },
  {
    no: 4,
    date: '2026-11-22',
    title: '홍련 : 신살 단독, 적정거리 (전격 허수아비 = 비우월)',
    subject: 신살,
    targetDefense: 101,
    squad: [SINSAL],
    phases: [
      {
        label: '단독',
        fullBurst: false,
        buffs: [],
        finalAtkMinusDef: 313_116,
        hits: [
          평타('평타 코어, 적정거리 안', 832_078, 832_077, { inRange: true }),
          평타('평타 코어, 적정거리 밖', 731_032, 731_032, { inRange: false }),
          거합('거합 109%', 341_297, 341_296),
        ],
      },
    ],
  },
  {
    no: 5,
    date: '2026-11-22',
    title: '신살 스쿼드, 크리 대미지·만개 (풀버스트 크리 확률 100%)',
    subject: 신살,
    targetDefense: 101,
    squad: [ANIS, NAYUTA, SINSAL],
    note: '허수아비 코드 기록 없음 — 05 예측이 비우월로 계산해 일치했으므로 비우월',
    phases: [
      {
        label: '평시 (나유타 버프 후)',
        fullBurst: false,
        buffs: [...NAYUTA_ALWAYS],
        finalAtkMinusDef: 372_884,
        hits: [
          평타('평타 코어, 적정 O', 1_091_784, 1_091_782, { inRange: true }),
          평타('평타 코어 크리, 적정 O', 1_461_769, 1_461_766, { inRange: true, crit: true }),
          평타('평타 코어, 적정 X', 971_451, 971_449, { inRange: false }),
          평타('평타 코어 크리, 적정 X', 1_341_436, 1_341_433, { inRange: false, crit: true }),
          거합('거합', 406_443, 406_442),
          거합('거합 크리', 781_346, 781_345, { crit: true }),
        ],
      },
      {
        label: '풀버스트 (아니스 → 나유타 → 신살)',
        fullBurst: true,
        buffs: [
          ...NAYUTA_ALWAYS,
          NAYUTA_BURST,
          ...ANIS_FB,
          buff(신살, 'skill1', '크리 대미지', 60),
          buff(신살, 'skill2', '공격 대미지', 116),
          buff(신살, 'ulti', '공격력', 120, { scaleFrom: '대상' }),
        ],
        finalAtkMinusDef: 706_311,
        note: '공대 합 185.45% = 아니스 34 + 나유타 35.45 + 신살 116. 아니스 발사체 폭발 92.03%는 걸려 있지만 AR 평타·거합엔 적용 안 됨',
        hits: [
          평타('만개 평타 코어 크리, 적정 O', 11_000_089, 11_000_067, { attack: { kind: '평타', weaponChangePct: 115 }, inRange: true, crit: true }),
          평타('만개 평타 코어 크리, 적정 X', 10_304_512, 10_304_491, { attack: { kind: '평타', weaponChangePct: 115 }, inRange: false, crit: true }),
          거합('거합 ×2', 6_592_862, 6_592_848, { attack: GEOHAP(2), note: '크리 확률 100% 구간인데 비크리 숫자 — 05 기록 그대로' }),
          거합('거합 ×2 크리', 13_284_177, 13_284_749, { attack: GEOHAP(2), crit: true }),
        ],
      },
    ],
  },
  {
    no: 6,
    date: '2026-11-22',
    title: '메이드 스쿼드, 받는 대미지·분배 (전격 허수아비 = 흑영 비우월)',
    subject: 흑영,
    targetDefense: 101,
    squad: [MERMAID, MAST, ANCHOR, HEUGYEONG, LIBER],
    note: '실제 버스트: FB1 마스트·흑영 / FB2 앵커·리버 / FB3 마스트·흑영. B1은 매번 세이렌. 취기 = B1 진입마다 +1',
    phases: [
      {
        label: 'B1 전',
        fullBurst: false,
        buffs: [MERMAID_TAKEN],
        hits: [평타('평타 코어 (받는 대미지만)', 701_060, 701_081)],
      },
      {
        label: 'FB1 (마스트·흑영, 취기 1)',
        fullBurst: true,
        buffs: [MERMAID_TAKEN, ...MERMAID_FB, MAST_DRUNK, buff(마스트, 'skill2', '분배 대미지', 15.03, { stacks: 1 }), ...MAST_BURST(1), ...HY_BURST],
        hits: [
          평타('평타 코어', 4_908_350, 4_908_413),
          흑영스킬('만개 1타', 3, 4_358_214, 4_358_204),
          흑영스킬('만개 2타 1히트', 6, 3_314_949, 3_314_950),
          흑영스킬('만개 3타 크리', 9, 23_886_542, 23_886_544, { crit: true }),
        ],
      },
      {
        label: 'FB2 (앵커·리버, 취기 2)',
        fullBurst: true,
        buffs: [
          MERMAID_TAKEN,
          ...MERMAID_FB,
          MAST_DRUNK,
          buff(마스트, 'skill2', '분배 대미지', 15.03, { stacks: 2 }),
          buff(앵커, 'skill1', '분배 대미지', 26.25, { note: 'FB 시작 2회째부터, 스킬 Lv7' }),
          buff(앵커, 'ulti', '공격력', 30.09, { scaleFrom: '시전자' }),
        ],
        note: '흑영 버스트 안 씀 → 평시 파죽 (1타 = 3타 283.03%)',
        hits: [
          평타('평타 코어', 1_358_907, 1_358_948),
          흑영스킬('3타', 3, 2_453_060, 2_453_059),
          흑영스킬('6타 1히트', 6, 2_507_278, 2_507_279),
          흑영스킬('9타', 9, 11_289_808, 11_289_809),
        ],
      },
      {
        label: 'FB3 (마스트·흑영, 취기 3)',
        fullBurst: true,
        buffs: [
          MERMAID_TAKEN,
          ...MERMAID_FB,
          MAST_DRUNK,
          buff(마스트, 'skill2', '분배 대미지', 15.03, { stacks: 3 }),
          ...MAST_BURST(3),
          buff(앵커, 'skill1', '분배 대미지', 26.25, { note: 'FB 시작 2회째부터, 스킬 Lv7' }),
          buff(앵커, 'skill2', '공격력', 35.02, { scaleFrom: '시전자', note: 'FB 종료 2회째(FB2 종료)에 걸림, 다음 FB까지 남음' }),
          ...HY_BURST,
        ],
        note: '취기 3중첩으로 버프 적용 후 앵커가 1 깎아 표시 2 — 버프는 3중첩 값 유지 (05)',
        hits: [
          평타('평타 코어 크리', 7_971_452, 7_971_557, { crit: true }),
          흑영스킬('만개 1타', 3, 5_203_798, 5_203_789),
          흑영스킬('만개 2타 1히트', 6, 5_814_231, 5_814_232),
          흑영스킬('만개 3타', 9, 26_180_403, 26_180_404),
        ],
      },
    ],
  },
];
