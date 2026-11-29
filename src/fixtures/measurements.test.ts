// 05 측정 케이스 자체 검사: 옮겨 적은 숫자가 캐릭 데이터·스킬 초안과 맞는지.
// 데미지 계산 검증(계산 = 실측)은 src/damage/formula.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadCharacter } from '../data/character.ts';
import type { CharacterSkillDraft, Num, SupportedLine } from '../skills/schema.ts';
import { MEASUREMENTS } from './measurements.ts';
import type { Measurement, SkillSlot } from './types.ts';

/** 05 "±0.01% 이내 일치" */
const TOLERANCE = 0.0001;

const draftCache = new Map<number, CharacterSkillDraft>();
const draft = (id: number): CharacterSkillDraft => {
  let d = draftCache.get(id);
  if (!d) {
    d = JSON.parse(readFileSync(new URL(`../../data/skills-draft/${id}.json`, import.meta.url), 'utf8')) as CharacterSkillDraft;
    draftCache.set(id, d);
  }
  return d;
};

const at = (v: Num, level: number) => (typeof v === 'number' ? v : v.levels[level - 1]!);

const lines = (id: number, slot: SkillSlot): SupportedLine[] =>
  draft(id)
    .skills.filter((s) => s.slot === slot)
    .flatMap((s) => s.effects)
    .filter((e): e is SupportedLine => e.parse !== 'unsupported');

const unit = (m: Measurement, id: number) => {
  const u = m.squad.find((x) => x.id === id);
  assert.ok(u, `측정 ${m.no}: 스쿼드에 ${id} 없음`);
  return u;
};

for (const m of MEASUREMENTS) {
  const name = `측정 ${m.no}`;

  test(`${name}: 스쿼드 니케가 전부 로드되고 조종 니케가 스쿼드 안에 있음`, () => {
    for (const u of m.squad) {
      loadCharacter(u.id);
      for (const lv of Object.values(u.skillLevels)) assert.ok(Number.isInteger(lv) && lv >= 1 && lv <= 10, `${u.id} 스킬 레벨 ${lv}`);
    }
    assert.equal(new Set(m.squad.map((u) => u.id)).size, m.squad.length, '중복 니케');
    unit(m, m.subject);
    assert.ok(m.squad.length <= 5);
  });

  test(`${name}: 버프 값이 시전자 스킬 초안(그 스킬 레벨)과 같음`, () => {
    for (const phase of m.phases) {
      for (const b of phase.buffs) {
        const lv = unit(m, b.from).skillLevels[b.slot];
        const found = lines(b.from, b.slot).filter(
          (e) =>
            e.effect.kind === 'buff' &&
            e.effect.stat === b.stat &&
            at(e.effect.value, lv) === b.valuePct &&
            (b.scaleFrom === undefined || e.effect.scaleFrom === b.scaleFrom),
        );
        assert.ok(found.length >= 1, `${phase.label}: ${b.from} ${b.slot} ${b.stat} ${b.valuePct}% (Lv${lv}) 초안에 없음`);
        if (b.stacks !== undefined) {
          assert.ok(Number.isInteger(b.stacks) && b.stacks >= 1);
          assert.ok(found.some((e) => e.effect.kind === 'buff' && e.effect.perStackOf !== undefined), `${phase.label}: ${b.stat}는 중첩 버프 아님`);
        }
      }
    }
  });

  test(`${name}: 같은 구간에 같은 버프가 두 번 들어가지 않음`, () => {
    for (const phase of m.phases) {
      const keys = phase.buffs.map((b) => `${b.from}/${b.slot}/${b.stat}/${b.scaleFrom ?? ''}`);
      assert.equal(new Set(keys).size, keys.length, phase.label);
    }
  });

  test(`${name}: 스킬 계수·무기 변경·계수 곱이 초안과 같음`, () => {
    for (const phase of m.phases) {
      for (const h of phase.hits) {
        const a = h.attack;
        if (a.kind === '평타') {
          if (a.weaponChangePct === undefined) continue;
          const change = lines(m.subject, 'ulti').find((e) => e.effect.kind === 'weaponChange');
          assert.ok(change?.effect.kind === 'weaponChange', `${h.label}: 무기 변경 줄 없음`);
          assert.equal(at(change.effect.damage, unit(m, m.subject).skillLevels.ulti), a.weaponChangePct, h.label);
          continue;
        }
        assert.equal(a.from, m.subject, `${h.label}: 조종 니케 스킬만 숫자가 보임`);
        const lv = unit(m, a.from).skillLevels[a.slot];
        const damage = lines(a.from, a.slot).filter((e) => e.effect.kind === 'damage' && at(e.effect.value, lv) === a.coefficientPct);
        assert.equal(damage.length, 1, `${h.label}: 계수 ${a.coefficientPct}% 줄 ${damage.length}개`);
        const d = damage[0]!.effect;
        assert.ok(d.kind === 'damage');
        assert.equal(d.distributed, a.distributed, `${h.label}: 분배`);
        assert.equal(d.projectile === true, a.projectile, `${h.label}: 발사체`);
        assert.equal(d.singleTargetHits?.hits ?? 1, a.splitHits, `${h.label}: 단일 대상 히트 수`);
        if (a.coefficientMultiplier !== undefined) {
          const ref = damage[0]!.no;
          const modify = draft(a.from)
            .skills.flatMap((s) => s.effects)
            .flatMap((e) => (e.parse !== 'unsupported' && e.effect.kind === 'modify' ? e.effect.changes : []))
            .find((c) => 'no' in c && c.no === ref && c.param === 'effect.value');
          assert.ok(modify && 'multiply' in modify, `${h.label}: ${ref}번 계수 곱 없음`);
          assert.equal(modify.multiply, a.coefficientMultiplier);
        }
      }
    }
  });

  test(`${name}: 히트 조건이 무기·상태와 모순 없음`, () => {
    const subject = loadCharacter(m.subject);
    const state = unit(m, m.subject);
    for (const phase of m.phases) {
      for (const h of phase.hits) {
        if (h.attack.kind === '스킬') {
          assert.equal(h.core, false, `${h.label}: 스킬은 코어 없음 (05)`);
          assert.equal(h.inRange, null, `${h.label}: 스킬은 적정거리 없음 (05)`);
        } else {
          assert.equal(h.inRange === null, subject.weapon.optimalRange === null, `${h.label}: 적정거리 표기 vs 무기`);
        }
        if (!h.cube) assert.ok(state.cube, `${h.label}: 큐브를 뺐다는데 원래 큐브가 없음`);
        if (h.attack.kind === '평타' && h.attack.weaponChangePct !== undefined) assert.ok(phase.fullBurst, `${h.label}: 무기 변경은 버스트 중`);
      }
    }
  });

  test(`${name}: 05 예측과 실측 차이 ±0.01% 이내 (옮겨 적기 오타 검출)`, () => {
    for (const phase of m.phases) {
      for (const h of phase.hits) {
        assert.ok(Number.isInteger(h.measured) && h.measured > 0, h.label);
        if (h.predicted === null) continue;
        const diff = Math.abs(h.measured - h.predicted) / h.measured;
        assert.ok(diff <= TOLERANCE, `${phase.label} / ${h.label}: 예측 ${h.predicted} vs 실측 ${h.measured} (${(diff * 100).toFixed(4)}%)`);
      }
    }
  });
}

test('측정 번호 1~6, 날짜 순', () => {
  assert.deepEqual(MEASUREMENTS.map((m) => m.no), [1, 2, 3, 4, 5, 6]);
  const dates = MEASUREMENTS.map((m) => m.date);
  assert.deepEqual(dates, [...dates].sort());
});

test('히트 수 (C3·C4 검증 대상 규모)', () => {
  const count = (no: number) => MEASUREMENTS.find((m) => m.no === no)!.phases.flatMap((p) => p.hits).length;
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(count), [8, 4, 11, 3, 10, 13]);
});

// 데미지 공식 결과 = 실측 (±0.01%) 검증은 src/damage/formula.test.ts (C3+C4)
