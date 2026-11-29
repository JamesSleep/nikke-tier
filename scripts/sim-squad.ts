// 훈련장 3분 오토 스쿼드 시뮬
// 사용: node scripts/sim-squad.ts --squad <maid|blind1> [--seconds 180] [--distance 40] [--no-jump] [--burst-step 0.5] [--seeds N] [--log]
//   --squad: 아래 SQUADS 프리셋 (슬롯 순서 = 훈련장 배치 순서)
//   --distance: 시작 거리 (기본 중거리 40). --no-jump: 점프 끄고 거리 고정
//   --burst-step: 버스트 1회 연출 초 (기본 0.5, A8)
//   --stage-timeout: 버스트 2·3단계 대기 리셋 초 (기본 8, A19)
//   --seeds N: 크리 무작위 N번 → 니케별 평균·흔들림
//   --log: 히트별 로그
// 전제: 전원 렐릭 베어 Lv15 (동하 2026-11-29)
import { loadAccount } from '../src/data/account.ts';
import { loadCharacter, type Element, type Weapon } from '../src/data/character.ts';
import { MVP } from '../src/data/mvp.ts';
import { loadTables } from '../src/data/tables.ts';
import { memberFromAccount, RELIC_BEAR } from '../src/sim/members.ts';
import { simulateSquad } from '../src/sim/squad.ts';

export const SQUADS: Record<string, { slots: number[]; enemy: Element; note: string }> = {
  maid: {
    slots: [MVP.리틀머메이드, MVP.마스트, MVP.앵커, MVP.흑영, MVP.리버렐리오],
    enemy: '전격',
    note: '측정 6 메이드 스쿼드 — 11-29 실측에 맞춰 고친 기준 (총 +0.1%)',
  },
  blind1: {
    slots: [MVP.아니스스타, MVP.나유타, MVP.크라운, MVP.신살, MVP.흑영],
    enemy: '작열',
    note: '블라인드 1차 — 예측 확정 후 측정, 숫자 맞추기 금지. 작열 = 전원 비우월. 나유타가 크라운보다 앞 슬롯 → B2는 매번 나유타',
  },
};

/**
 * 훈련장 허수아비 점프 (동하 11-29 관측, 대략 — 여러 번 더 봐야 함)
 * 시작 중거리 → 30초 근 → 70초 장 → 110초 중 → 150초 근 → 172초 장. 점프 1.5초
 * 근/중/장 = 20/40/70으로 가정 (SMG 15~35 / MG 35~55·AR 25~45 / SR 45~100에 하나씩 걸리게)
 */
export const RANGE = { 근: 20, 중: 40, 장: 70 } as const;
export const TRAINING_JUMPS = [
  { at: 30, seconds: 1.5, distanceAfter: RANGE.근 },
  { at: 70, seconds: 1.5, distanceAfter: RANGE.장 },
  { at: 110, seconds: 1.5, distanceAfter: RANGE.중 },
  { at: 150, seconds: 1.5, distanceAfter: RANGE.근 },
  { at: 172, seconds: 1.5, distanceAfter: RANGE.장 },
];

/** 무기별 평타 코어 명중률 — 메이드 스쿼드 혼자 3분으로 역산 (세이렌 SMG 22%, 마스트 MG 90%). 나머지 100% */
export const WEAPON_CORE_HIT: Partial<Record<Weapon, number>> = { SMG: 22, MG: 90 };

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const squadName = arg('squad') ?? 'maid';
const squad = SQUADS[squadName];
if (!squad) throw new Error(`--squad ${squadName}: 프리셋 없음 (${Object.keys(SQUADS).join(', ')})`);
const distance = Number(arg('distance') ?? RANGE.중);
const seconds = Number(arg('seconds') ?? 180);
const burstStep = Number(arg('burst-step') ?? 0.5);
/** 버스트 2·3단계 대기 리셋 (A19) — 아니스 혼자 3분 실측에 맞춘 임시값 (3~8초면 같은 결과, 10초면 −6%) */
const stageTimeout = Number(arg('stage-timeout') ?? 8);
const noJump = process.argv.includes('--no-jump');

const account = loadAccount();
const tables = loadTables();
const members = squad.slots.map((id) => {
  const n = account.nikkes.get(id);
  if (!n) throw new Error(`계정에 ${id} 없음`);
  const core = WEAPON_CORE_HIT[loadCharacter(id).weapon.type];
  return { ...memberFromAccount(n, tables, { tid: RELIC_BEAR, lv: 15 }), ...(core === undefined ? {} : { coreHitPct: core }) };
});
const opt = {
  seconds,
  distance,
  targetDefense: 101,
  enemyElement: squad.enemy,
  burstStepSeconds: burstStep,
  burstStageTimeoutSeconds: stageTimeout,
  ...(noJump ? {} : { jumps: TRAINING_JUMPS }),
};

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
console.log(`[${squadName}] ${squad.note}`);
console.log(`계정 ${account.date} / 싱크로 ${account.synchroLevel} / 시작 거리 ${distance}${noJump ? ' 고정' : ' + 점프 5회'} / ${seconds}초 / ${squad.enemy} 허수아비 / 버스트 연출 ${burstStep}초\n`);
for (const m of members) {
  const ch = loadCharacter(m.id);
  console.log(`· ${ch.name} (${ch.burst}, ${ch.weapon.type} ${ch.weapon.inputType}) ATK ${fmt(m.displayAtk)} 스킬 ${m.skillLevels.skill1}/${m.skillLevels.skill2}/${m.skillLevels.ulti} 코어 ${m.coreHitPct ?? 100}%`);
  console.log(`    데미지: ${m.mods.map((x) => `${x.source} ${x.pct}%`).join(', ') || '-'}`);
  console.log(`    사이클: ${m.cycle.map((x) => `${x.source} ${x.pct}%`).join(', ') || '-'}`);
}

const r = simulateSquad(members, opt);
console.log(`\n━━ 총딜 ${fmt(r.total)}`);
for (const [, n] of r.byNikke) {
  const pct = ((n.total / r.total) * 100).toFixed(1);
  console.log(
    `  ${n.name.padEnd(14)} ${fmt(n.total).padStart(14)} (${pct}%)  평타 ${fmt(n.byKind.평타)} / 스킬 ${fmt(n.byKind.스킬)} / 버스트 ${fmt(n.byKind.버스트)}  [${n.shots}발, 재장전 ${n.reloads}회]`,
  );
}
console.log(`\n━━ 풀버스트 ${r.bursts.length}회`);
for (const b of r.bursts) console.log(`  FB${b.fb} ${b.start.toFixed(2)}초  ${b.users.map((id) => loadCharacter(id).name).join(' → ')}`);

const seeds = Number(arg('seeds') ?? 0);
if (seeds > 0) {
  const runs = new Map<string, number[]>();
  for (let s = 1; s <= seeds; s++) {
    const x = simulateSquad(members, { ...opt, critSeed: s });
    for (const [, n] of x.byNikke) (runs.get(n.name) ?? runs.set(n.name, []).get(n.name)!).push(n.total);
    (runs.get('총딜') ?? runs.set('총딜', []).get('총딜')!).push(x.total);
  }
  console.log(`\n━━ 크리 무작위 ${seeds}회`);
  for (const [k, v] of runs) {
    const m = v.reduce((a, b) => a + b) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
    console.log(`  ${k.padEnd(14)} 평균 ${fmt(m).padStart(14)}  ±${((sd / m) * 100).toFixed(2)}%  (${fmt(Math.min(...v))} ~ ${fmt(Math.max(...v))})`);
  }
}

console.log('\n━━ 이벤트');
for (const e of r.events) console.log(`  ${e.t.toFixed(2).padStart(6)}  ${e.text}`);

if (process.argv.includes('--log')) {
  console.log('\n━━ 히트 로그');
  for (const h of r.hits) console.log(`  ${h.t.toFixed(3).padStart(7)}  ${loadCharacter(h.who).name.padEnd(14)} ${h.kind} ${h.label.padEnd(20)} ${fmt(h.damage)}`);
}

console.log('\n━━ 가정 (훈련장으로 검증할 것)');
for (const a of r.assumptions) console.log(`  ${a}`);
