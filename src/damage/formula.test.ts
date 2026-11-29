// C3+C4: 데미지 공식 검증
// 1) 05 측정 1~6 49히트 = 실측 ±0.01%
// 2) 적용 규칙마다 실패하는 테스트 (지난 프로젝트 규칙: md 규칙은 강제가 안 됨)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCharacter } from '../data/character.ts';
import { MVP } from '../data/mvp.ts';
import { MEASUREMENTS } from '../fixtures/measurements.ts';
import { contextFor, hitSpecFor } from './fixture.ts';
import { computeDamage, formatLog, type DamageContext, type HitSpec, type Mod } from './formula.ts';

/** 05 "±0.01% 이내 일치" */
const TOLERANCE = 0.0001;

// ── 1) 측정 49히트 ──────────────────────────────────

const titles: Record<number, string> = {
  1: 'C3: 측정 1 흑영 단독 — 기본 공식·차지·우월·큐브 on/off·스킬 분배 3히트',
  2: 'C3: 측정 2 크라운 스쿼드 — 시공증·공대·발사체 폭발·풀버스트·만개 차지 대미지',
  3: 'C3: 측정 3 나유타 스쿼드 — 코어 대미지, 버스트 종료 후 잔여 공대',
  4: 'C4: 측정 4 신살 단독 — 적정거리 on/off, 소장품 코어 대미지',
  5: 'C4: 측정 5 신살 스쿼드 — 크리 대미지 합산, 만개 무기 변경, 거합 ×2',
  6: 'C3: 측정 6 메이드 스쿼드 — 받는 대미지·분배 버킷·중첩 고정',
};

for (const m of MEASUREMENTS) {
  test(titles[m.no] ?? `측정 ${m.no}`, () => {
    for (const phase of m.phases) {
      for (const h of phase.hits) {
        const r = computeDamage(contextFor(m, phase, h), hitSpecFor(h));
        const diff = (r.damage - h.measured) / h.measured;
        assert.ok(
          Math.abs(diff) <= TOLERANCE,
          [`${phase.label} / ${h.label}: 계산 ${Math.round(r.damage)} vs 실측 ${h.measured} (${(diff * 100).toFixed(4)}%)`, ...formatLog(r)].join('\n'),
        );
      }
    }
  });

  test(`측정 ${m.no}: 05에 적힌 (최종 공격력 − 방어력)과 ±1 일치`, () => {
    for (const phase of m.phases) {
      if (phase.finalAtkMinusDef === undefined) continue;
      const h = phase.hits.find((x) => x.cube);
      assert.ok(h);
      const base = computeDamage(contextFor(m, phase, h), hitSpecFor(h)).log[0]!.value;
      assert.ok(Math.abs(base - phase.finalAtkMinusDef) <= 1, `${phase.label}: ${base} vs ${phase.finalAtkMinusDef}`);
    }
  });
}

test('C3 힌트 재현: 흑영 평타만 일정하게 낮음 (소장품 차지 배율 표시 9.47 반올림 추정), 스킬은 오차 ≈ 0', () => {
  for (const m of MEASUREMENTS.filter((x) => x.subject === MVP.흑영)) {
    for (const phase of m.phases) {
      for (const h of phase.hits) {
        const diff = computeDamage(contextFor(m, phase, h), hitSpecFor(h)).damage / h.measured - 1;
        if (h.attack.kind === '평타') assert.ok(diff < 0 && diff > -0.00004, `${h.label}: ${diff}`);
        else assert.ok(Math.abs(diff) < 0.000005, `${h.label}: ${diff}`);
      }
    }
  }
});

// ── 2) 적용 규칙 ────────────────────────────────────

const HY = loadCharacter(MVP.흑영); // RL, 차지
const SS = loadCharacter(MVP.신살); // AR, 적정거리 25~45
const ctx = (attacker = HY, mods: Mod[] = [], fullBurst = false): DamageContext => ({ attacker, displayAtk: 200_000, targetDefense: 101, fullBurst, mods });
const 평타: HitSpec = { attack: { kind: '평타' }, core: true, crit: false, superior: false, inRange: null };
const AR평타: HitSpec = { ...평타, inRange: true };
const 스킬 = (over: Partial<Extract<HitSpec['attack'], { kind: '스킬' }>> = {}): HitSpec => ({
  attack: { kind: '스킬', coefficientPct: 100, splitHits: 1, distributed: false, projectile: false, ...over },
  core: false,
  crit: false,
  superior: false,
  inRange: null,
});
const dmg = (c: DamageContext, h: HitSpec) => computeDamage(c, h).damage;
const mod = (stat: Exclude<Mod['stat'], '공격력'>, pct = 50): Mod => ({ stat, pct, source: 'test' });

test('기본값: 흑영 평타 = (ATK−DEF) × 57.29% × 150% × 200%', () => {
  assert.ok(Math.abs(dmg(ctx(), 평타) - (200_000 - 101) * 0.5729 * 1.5 * 2) < 1e-6);
});

test('분배 대미지: 분배 스킬에만 붙음 (평타·일반 스킬은 그대로)', () => {
  const m = [mod('분배 대미지')];
  assert.equal(dmg(ctx(HY, m), 평타), dmg(ctx(), 평타));
  assert.equal(dmg(ctx(HY, m), 스킬()), dmg(ctx(), 스킬()));
  assert.ok(Math.abs(dmg(ctx(HY, m), 스킬({ distributed: true })) / dmg(ctx(), 스킬({ distributed: true })) - 1.5) < 1e-12);
});

test('받는·분배는 같은 합산 버킷, 공대와는 곱', () => {
  const both = dmg(ctx(HY, [mod('받는 대미지', 10), mod('분배 대미지', 20)]), 스킬({ distributed: true }));
  assert.ok(Math.abs(both / dmg(ctx(), 스킬({ distributed: true })) - 1.3) < 1e-12);
  const cross = dmg(ctx(HY, [mod('받는 대미지', 10), mod('공격 대미지', 20)]), 스킬());
  assert.ok(Math.abs(cross / dmg(ctx(), 스킬()) - 1.1 * 1.2) < 1e-12);
});

test('발사체 폭발 대미지: 런처 평타 + 발사체 스킬만 (AR 평타·일반 스킬 X), 공대와 합산', () => {
  const m = [mod('발사체 폭발 대미지', 30)];
  assert.ok(Math.abs(dmg(ctx(HY, m), 평타) / dmg(ctx(), 평타) - 1.3) < 1e-12);
  assert.equal(dmg(ctx(SS, m), AR평타), dmg(ctx(SS), AR평타));
  assert.equal(dmg(ctx(HY, m), 스킬()), dmg(ctx(), 스킬()));
  assert.ok(Math.abs(dmg(ctx(HY, m), 스킬({ projectile: true })) / dmg(ctx(), 스킬({ projectile: true })) - 1.3) < 1e-12);
  const sum = dmg(ctx(HY, [mod('발사체 폭발 대미지', 30), mod('공격 대미지', 20)]), 평타);
  assert.ok(Math.abs(sum / dmg(ctx(), 평타) - 1.5) < 1e-12, '합산 (곱이면 1.56)');
});

test('코어 대미지: 코어 명중 평타에만, 코어·크리 버킷 합산', () => {
  const m = [mod('코어 대미지', 25)];
  assert.ok(Math.abs(dmg(ctx(HY, m), 평타) / dmg(ctx(), 평타) - 225 / 200) < 1e-12);
  assert.equal(dmg(ctx(HY, m), { ...평타, core: false }), dmg(ctx(), { ...평타, core: false }));
  assert.equal(dmg(ctx(HY, m), 스킬()), dmg(ctx(), 스킬()));
});

test('크리 대미지: 크리 히트에만, 평타는 코어와 합산 / 스킬도 크리 버킷 합산', () => {
  const m = [mod('크리 대미지', 40)];
  assert.equal(dmg(ctx(HY, m), 평타), dmg(ctx(), 평타));
  assert.ok(Math.abs(dmg(ctx(HY, m), { ...평타, crit: true }) / dmg(ctx(), 평타) - 290 / 200) < 1e-12, '100 + 코어 100 + 크리 50 + 40');
  assert.ok(Math.abs(dmg(ctx(HY, m), { ...스킬(), crit: true }) / dmg(ctx(), 스킬()) - 1.9) < 1e-12);
});

test('풀버스트: 평타·스킬 모두 +50% 합산', () => {
  assert.ok(Math.abs(dmg(ctx(HY, [], true), 평타) / dmg(ctx(), 평타) - 250 / 200) < 1e-12);
  assert.ok(Math.abs(dmg(ctx(HY, [], true), 스킬()) / dmg(ctx(), 스킬()) - 1.5) < 1e-12);
});

test('적정거리: AR 평타 +30% 합산, RL에 적정거리 값을 주면 에러, 스킬에 주면 에러', () => {
  assert.ok(Math.abs(dmg(ctx(SS), AR평타) / dmg(ctx(SS), { ...AR평타, inRange: false }) - 230 / 200) < 1e-12);
  assert.throws(() => dmg(ctx(HY), { ...평타, inRange: true }), /적정거리/);
  assert.throws(() => dmg(ctx(SS), { ...AR평타, inRange: null }), /적정거리/);
  assert.throws(() => dmg(ctx(), { ...스킬(), inRange: false }), /적정거리/);
});

test('스킬에 코어 판정을 주면 에러', () => {
  assert.throws(() => dmg(ctx(), { ...스킬(), core: true }), /코어/);
});

test('차지 항: 배율은 풀차지에 곱, 증가는 합산. 차지 없는 무기(AR)엔 미적용', () => {
  const ratio = dmg(ctx(HY, [mod('차지 대미지 배율', 10)]), 평타);
  assert.ok(Math.abs(ratio / dmg(ctx(), 평타) - 165 / 150) < 1e-12);
  const add = dmg(ctx(HY, [mod('차지 대미지 배율', 10), mod('차지 대미지 증가', 100)]), 평타);
  assert.ok(Math.abs(add / dmg(ctx(), 평타) - 265 / 150) < 1e-12);
  assert.equal(dmg(ctx(SS, [mod('차지 대미지 증가', 100)]), AR평타), dmg(ctx(SS), AR평타));
  assert.equal(dmg(ctx(HY, [mod('차지 대미지 증가', 100)]), 스킬()), dmg(ctx(), 스킬()));
});

test('우월: 우월일 때만 110% + 우월코드 합산, 비우월이면 우월코드 무시', () => {
  const m = [mod('우월코드 대미지', 90)];
  assert.ok(Math.abs(dmg(ctx(HY, m), { ...평타, superior: true }) / dmg(ctx(), 평타) - 2.0) < 1e-12);
  assert.equal(dmg(ctx(HY, m), 평타), dmg(ctx(), 평타));
});

test('공격력: 자기 공증 = 표시 × %, 시전자 공증 = 시전자 표시 × %, 방어력은 그 뒤에 뺌', () => {
  const c = ctx(HY, [
    { stat: '공격력', scaleFrom: '대상', pct: 50, source: 't' },
    { stat: '공격력', scaleFrom: '시전자', pct: 10, casterAtk: 150_000, source: 't' },
  ]);
  assert.equal(computeDamage(c, 스킬()).log[0]!.value, 200_000 * 1.5 + 15_000 - 101);
});

test('무기 변경·스킬 분할·계수 곱', () => {
  assert.ok(Math.abs(dmg(ctx(SS), { ...AR평타, attack: { kind: '평타', weaponChangePct: 115 } }) / dmg(ctx(SS), AR평타) - 115 / SS.weapon.damagePct) < 1e-12);
  assert.ok(Math.abs(dmg(ctx(), 스킬({ splitHits: 3 })) * 3 - dmg(ctx(), 스킬())) < 1e-6);
  assert.ok(Math.abs(dmg(ctx(), 스킬({ coefficientMultiplier: 2 })) - 2 * dmg(ctx(), 스킬())) < 1e-6);
  assert.throws(() => dmg(ctx(), 스킬({ splitHits: 0 })));
});

test('미적용 효과는 버리지 않고 이유와 함께 로그에 남음', () => {
  const r = computeDamage(ctx(HY, [mod('분배 대미지'), mod('크리티컬 확률')]), 평타);
  assert.deepEqual(
    r.ignored.map((i) => i.mod.stat),
    ['분배 대미지', '크리티컬 확률'],
  );
  assert.ok(formatLog(r).some((l) => l.includes('(미적용) 분배 대미지')));
});
