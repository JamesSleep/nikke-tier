// 05 측정 케이스(src/fixtures) → 데미지 공식 입력
//
// - 조종 니케 상시 효과: OL(우월코드·공격력·크리 대미지), 큐브 안티 코드, 소장품 1번 스킬
// - 구간 버프: 시공증은 시전자 표시 공격력(큐브 포함), 중첩 버프는 적용 시점 중첩 × 값 (05)
// - cube: false 히트 = 표시 공격력 −2,780, 안티 코드 없음

import { loadCharacter } from '../data/character.ts';
import type { Hit, Measurement, Phase, UnitState } from '../fixtures/types.ts';
import type { DamageContext, HitSpec, Mod } from './formula.ts';

const unitOf = (m: Measurement, id: number): UnitState => {
  const u = m.squad.find((x) => x.id === id);
  if (!u) throw new Error(`측정 ${m.no}: 스쿼드에 ${id} 없음`);
  return u;
};

/** 조종 니케의 상시 효과 (구간 무관) */
export function permanentMods(u: UnitState, cubeOn: boolean): Mod[] {
  const mods: Mod[] = [];
  const ol = u.ol ?? {};
  if (ol.우월코드 !== undefined) mods.push({ stat: '우월코드 대미지', pct: ol.우월코드, source: 'OL 우월코드' });
  if (ol.공격력 !== undefined) mods.push({ stat: '공격력', scaleFrom: '대상', pct: ol.공격력, source: 'OL 공격력' });
  if (ol['크리 대미지'] !== undefined) mods.push({ stat: '크리 대미지', pct: ol['크리 대미지'], source: 'OL 크리 대미지' });
  if (ol['크리 확률'] !== undefined) mods.push({ stat: '크리티컬 확률', pct: ol['크리 확률'], source: 'OL 크리 확률' });
  // 차지 속도·최대 장탄은 사이클 항목 → 1히트 계산엔 없음
  if (cubeOn && u.cube?.antiCodePct !== undefined) mods.push({ stat: '우월코드 대미지', pct: u.cube.antiCodePct, source: '렐릭 베어 안티 코드' });
  if (u.collection) mods.push({ stat: u.collection.stat, pct: u.collection.valuePct, source: `소장품 Lv${u.collection.level}` });
  return mods;
}

/** 구간 버프 → Mod (시전자 공증은 시전자 표시 공격력, 중첩은 곱) */
export function phaseMods(m: Measurement, phase: Phase): Mod[] {
  return phase.buffs.map((b): Mod => {
    const stacks = b.stacks ?? 1;
    const pct = b.valuePct * stacks;
    const caster = loadCharacter(b.from).name;
    const source = `${caster} ${b.slot}${stacks > 1 ? ` ×${stacks}중첩` : ''}`;
    if (b.stat === '공격력') {
      if (b.scaleFrom === undefined) throw new Error(`측정 ${m.no} ${phase.label}: 공격력 버프에 scaleFrom 없음 (${source})`);
      if (b.scaleFrom === '대상') return { stat: '공격력', scaleFrom: '대상', pct, source };
      return { stat: '공격력', scaleFrom: '시전자', pct, casterAtk: unitOf(m, b.from).displayAtk, source };
    }
    return { stat: b.stat, pct, source };
  });
}

export function contextFor(m: Measurement, phase: Phase, hit: Hit): DamageContext {
  const u = unitOf(m, m.subject);
  if (!hit.cube && !u.cube) throw new Error(`측정 ${m.no} ${hit.label}: 큐브를 뺐다는데 원래 큐브 없음`);
  const displayAtk = hit.cube ? u.displayAtk : u.displayAtk - (u.cube?.atk ?? 0);
  return {
    attacker: loadCharacter(m.subject),
    displayAtk,
    targetDefense: m.targetDefense,
    fullBurst: phase.fullBurst,
    mods: [...permanentMods(u, hit.cube), ...phaseMods(m, phase)],
  };
}

export function hitSpecFor(hit: Hit): HitSpec {
  const a = hit.attack;
  return {
    attack:
      a.kind === '평타'
        ? a.weaponChangePct === undefined
          ? { kind: '평타' }
          : { kind: '평타', weaponChangePct: a.weaponChangePct }
        : {
            kind: '스킬',
            coefficientPct: a.coefficientPct,
            splitHits: a.splitHits,
            distributed: a.distributed,
            projectile: a.projectile,
            ...(a.coefficientMultiplier === undefined ? {} : { coefficientMultiplier: a.coefficientMultiplier }),
          },
    core: hit.core,
    crit: hit.crit,
    superior: hit.superior,
    inRange: hit.inRange,
  };
}
