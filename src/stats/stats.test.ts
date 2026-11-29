// C2 스탯 계산 검사: docs/04 라피 : 레드 후드 블라링크 실측 + 05 큐브·소장품 수치
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCharacter } from '../data/character.ts';
import { MVP } from '../data/mvp.ts';
import { loadTables } from '../data/tables.ts';
import { displayStats, type Growth } from './stats.ts';

const t = loadTables();
const lapi = loadCharacter(MVP.라피레드후드);

/** 04 검산 상태: LV537 / 2돌 / 코0 / T10 4부위 강화 5·5·5·0 / 호감도 30 / 소장품 100202 Lv15 / 재활용 240·137·134 */
const lapi04 = (over: Partial<Growth> = {}): Growth => ({
  level: 537,
  grade: 2,
  core: 0,
  attractive: 30,
  equips: [
    { part: 'head', tid: 3111001, lv: 5 },
    { part: 'torso', tid: 3211001, lv: 5 },
    { part: 'arm', tid: 3311001, lv: 5 },
    { part: 'leg', tid: 3411001, lv: 0 },
  ],
  collection: { tid: 100202, lv: 15 },
  cube: null,
  recycle: { personal: 240, class: 137, corporation: 134 },
  ...over,
});
const RELIC = { tid: 1000303, lv: 15 };

/** HP·ATK 정확, DEF ±1 (04: 블라링크 29,624 vs 계산 29,624.52) */
function assertStats(actual: { hp: number; atk: number; def: number }, expected: { hp: number; atk: number; def: number }, tol = { hp: 0, atk: 0, def: 1 }, label = '') {
  for (const k of ['hp', 'atk', 'def'] as const) {
    assert.ok(Math.abs(actual[k] - expected[k]) <= tol[k], `${label} ${k}: 계산 ${actual[k]} vs 블라링크 ${expected[k]} (허용 ±${tol[k]})`);
  }
}

test('04 라피 : 레드 후드 큐브 해제 = 블라링크 5,173,890 / 220,809 / 29,624', () => {
  assertStats(displayStats(lapi, lapi04(), t).total, { hp: 5_173_890, atk: 220_809, def: 29_624 });
});

test('04 라피 : 레드 후드 렐릭 베어 Lv15 장착 = 블라링크 5,257,290 / 223,589 / 30,176', () => {
  assertStats(displayStats(lapi, lapi04({ cube: RELIC }), t).total, { hp: 5_257_290, atk: 223_589, def: 30_176 });
});

test('04 항목별 값 (레벨×한돌·호감도·장비·소장품·재활용)', () => {
  const parts = Object.fromEntries(displayStats(lapi, lapi04(), t).parts.map((p) => [p.label.split(' ')[0], p]));
  const r = (p: { hp: number; atk: number; def: number } | undefined) => p && [Math.round(p.hp), Math.round(p.atk), Math.round(p.def)];
  assert.deepEqual(r(parts['호감도']), [36_897, 1_640, 246]);
  assert.deepEqual(r(parts['장비']), [350_419, 16_401, 1_962]);
  assert.deepEqual(r(parts['소장품']), [301_800, 9_688, 2_058]);
  assert.deepEqual(r(parts['재활용']), [210_750, 3_350, 1_355]);
});

// 04 원자료 표. 기준(LV537 2돌 코0 큐브 O) 대비 차이. "큐브 X"로 적힌 행도 숫자는 큐브 포함으로 맞음 (2026-11-29 확인)
const ROWS: [string, Partial<Growth>, number, number, number][] = [
  ['LV547 2돌 코0', { level: 547 }, 303_328, 13_481, 1_692],
  ['LV537 3돌 코0', { grade: 3 }, 85_078, 3_668, 558],
  ['LV537 3돌 코1', { grade: 3, core: 1 }, 177_213, 7_636, 1_081],
  ['LV537 3돌 코2', { grade: 3, core: 2 }, 269_348, 11_603, 1_604],
  ['LV400 3돌 코1', { level: 400, grade: 3, core: 1 }, -2_062_712, -91_916, -11_413],
  ['LV400 3돌 코2', { level: 400, grade: 3, core: 2 }, -2_014_497, -89_901, -11_134],
  ['LV470 3돌 코0', { level: 470, grade: 3 }, -1_060_163, -47_231, -5_830],
  ['LV470 3돌 코1', { level: 470, grade: 3, core: 1 }, -990_933, -44_281, -5_435],
  ['LV470 3돌 코2', { level: 470, grade: 3, core: 2 }, -921_703, -41_331, -5_039],
];

for (const [label, over, dh, da, dd] of ROWS) {
  test(`04 원자료 ${label} (±1, 코강 고정값은 근사)`, () => {
    const expected = { hp: 5_257_290 + dh, atk: 223_589 + da, def: 30_176 + dd };
    assertStats(displayStats(lapi, lapi04({ cube: RELIC, ...over }), t).total, expected, { hp: 1, atk: 1, def: 1 }, label);
  });
}

test('렐릭 베어 Lv15 = 2,780 / 83,400 / 552, 안티 코드 6레벨 19.09% (05 측정 1)', () => {
  const cube = t.cube['1000303']!;
  assert.deepEqual([cube.levels.atk[14], cube.levels.hp[14], cube.levels.def[14]], [2_780, 83_400, 552]);
  const antiLevel = cube.skillLevels[1]![14]!;
  assert.equal(antiLevel, 6);
  assert.equal(cube.skills[1]!.name, '안티 코드 HC');
  assert.equal(cube.skills[1]!.values[0]![antiLevel - 1], 19.09);
});

test('소장품 Lv15 1번 스킬 = 05 (RL·SR 차지 대미지 배율 9.47 / AR 코어 대미지 17.04)', () => {
  const lv4 = (tid: string) => t.collection[tid]!.skills[0]!.values[0]![3];
  assert.equal(t.collection['100302']!.weapon, 'RL');
  assert.equal(lv4('100302'), 9.47);
  assert.equal(lv4('100602'), 9.47);
  assert.equal(t.collection['100102']!.weapon, 'AR');
  assert.equal(lv4('100102'), 17.04);
});

test('잘못된 성장 상태는 에러', () => {
  assert.throws(() => displayStats(lapi, lapi04({ core: 1 }), t), /코강은 3돌 이후/);
  assert.throws(() => displayStats(lapi, lapi04({ grade: 4 }), t), /한돌 4/);
  assert.throws(() => displayStats(lapi, lapi04({ collection: { tid: 100302, lv: 15 } }), t), /MG\): RL 소장품/);
  assert.throws(() => displayStats(lapi, lapi04({ equips: [{ part: 'head', tid: 3121001, lv: 5 }] }), t), /Defender 전용 장비/);
  assert.throws(() => displayStats(lapi, lapi04({ equips: [{ part: 'arm', tid: 3111001, lv: 5 }] }), t), /head인데 arm/);
  assert.throws(() => displayStats(lapi, lapi04({ cube: { tid: 9999, lv: 15 } }), t), /큐브 tid 9999/);
});

test('호감도 0 = 가산 없음 (호감도 없는 니케)', () => {
  const a = displayStats(lapi, lapi04({ attractive: 0 }), t).total;
  const b = displayStats(lapi, lapi04({ attractive: 1 }), t).total;
  assert.deepEqual(a, b);
});
