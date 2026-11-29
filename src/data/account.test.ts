// 계정 응답 파싱 검사. raw/account/(로컬 전용)가 없으면 건너뜀
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MEASUREMENTS } from '../fixtures/measurements.ts';
import { loadAccount } from './account.ts';
import { loadCharacter } from './character.ts';
import { loadTables } from './tables.ts';
import { displayStats } from '../stats/stats.ts';
import { MVP } from './mvp.ts';

const skip = !existsSync(new URL('../../raw/account/', import.meta.url)) && 'raw/account/ 없음 (node scripts/fetch-account.ts)';

test('MVP 10명 보유, 레벨 = 싱크로 레벨', { skip }, () => {
  const a = loadAccount();
  for (const id of Object.values(MVP)) {
    const n = a.nikkes.get(id);
    assert.ok(n, `${id} 미보유`);
    assert.equal(n.growth.level, a.synchroLevel);
  }
});

test('OL 합계 = 05 측정 기록 (흑영·신살·리버, 11-22 이후 OL 안 바뀜)', { skip }, () => {
  const a = loadAccount();
  const fixtureOl = (id: number) => MEASUREMENTS.flatMap((m) => m.squad).find((u) => u.id === id && u.ol)?.ol;
  for (const id of [MVP.흑영, MVP.신살, MVP.리버렐리오]) {
    assert.deepEqual(a.nikkes.get(id)!.ol, fixtureOl(id), `${id}`);
  }
});

test('스킬 레벨 = 05 측정 기록 (앵커 7·10·10, 나머지 전부 10)', { skip }, () => {
  const a = loadAccount();
  for (const u of MEASUREMENTS.flatMap((m) => m.squad)) {
    assert.deepEqual(a.nikkes.get(u.id)!.skillLevels, u.skillLevels, `${u.id}`);
  }
});

/** 2026-11-29 블라링크 표시값 (동하 확인). 계정을 다시 받으면 성장이 바뀌어서 깨질 수 있음 → 그때 값 갱신 */
const BLABLALINK_1129: Record<number, [number, number, number]> = {
  [MVP.흑영]: [5_851_495, 249_513, 38_460],
  [MVP.신살]: [5_329_429, 227_744, 35_238],
  [MVP.아니스스타]: [6_662_635, 164_089, 43_596],
  [MVP.크라운]: [6_612_235, 162_054, 37_759],
  [MVP.나유타]: [6_057_730, 198_557, 35_475],
  [MVP.리틀머메이드]: [5_858_387, 191_992, 34_160],
  [MVP.마스트]: [6_105_110, 200_900, 35_178],
  [MVP.앵커]: [5_681_303, 183_856, 36_705],
  [MVP.리버렐리오]: [5_637_548, 241_082, 32_434],
  [MVP.라피레드후드]: [5_434_078, 232_156, 31_062],
};

test('MVP 10명 계정 → 표시 스탯 = 11-29 블라링크 (±1)', { skip }, (ctx) => {
  const a = loadAccount();
  if (a.date !== '2026-11-29') return ctx.skip(`계정 ${a.date} — 11-29 기준값이라 비교 안 함`);
  const t = loadTables();
  for (const [id, [hp, atk, def]] of Object.entries(BLABLALINK_1129)) {
    const r = displayStats(loadCharacter(Number(id)), a.nikkes.get(Number(id))!.growth, t).total;
    for (const [k, v] of [['hp', hp], ['atk', atk], ['def', def]] as const) {
      assert.ok(Math.abs(r[k] - v) <= 1, `${id} ${k}: 계산 ${r[k]} vs 블라링크 ${v}`);
    }
  }
});
