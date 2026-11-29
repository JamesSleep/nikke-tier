// 데미지 공식 (docs/05 "확정된 구조") — 평타·스킬 1히트
//
// 원칙
// - 입력 = 최종 스탯에 필요한 것 + 그 순간 걸려 있는 효과 목록(Mod). 시간·사이클은 다루지 않음 (스쿼드 관통 단계)
// - 결과는 숫자 하나가 아니라 항목별 로그 (지난 프로젝트 규칙: 최종값만 내지 않기)
// - 어떤 효과가 어떤 공격에 붙는지는 05 공식 그대로 여기서 정함 (아래 "적용 규칙")
// - 모순된 입력(스킬에 코어, RL에 적정거리 등)은 조용히 무시하지 않고 에러

import type { Character } from '../data/character.ts';

// ── 입력 ────────────────────────────────────────────

/** 공식에 들어가는 효과 항목 (스킬 초안 schema.ts 이름 + OL·큐브·소장품) */
export type ModStat =
  /** SMG 소장품 "일반 공격 대미지 배율". 05 미측정 → 무기 계수에 곱으로 가정 (차지 배율과 같은 "배율" 단어) */
  | '일반 공격 대미지 배율'
  | '차지 대미지 배율'
  | '차지 대미지 증가'
  | '코어 대미지'
  | '크리 대미지'
  | '크리티컬 확률'
  | '공격 대미지'
  | '발사체 폭발 대미지'
  | '받는 대미지'
  | '분배 대미지'
  | '우월코드 대미지';

export type Mod =
  | { stat: ModStat; pct: number; source: string }
  /** 자기 공증: 자기 표시 공격력 × pct */
  | { stat: '공격력'; scaleFrom: '대상'; pct: number; source: string }
  /** 시전자 공증: 시전자 표시 공격력(큐브 포함) × pct */
  | { stat: '공격력'; scaleFrom: '시전자'; pct: number; casterAtk: number; source: string };

export interface DamageContext {
  attacker: Character;
  /** 블라링크 표시 공격력 (큐브 포함. 큐브를 뺐으면 뺀 값) */
  displayAtk: number;
  targetDefense: number;
  fullBurst: boolean;
  mods: readonly Mod[];
}

export type AttackSpec =
  | {
      kind: '평타';
      /** 무기 변경 버스트 중 교체된 계수 % (신살 만개 115) */
      weaponChangePct?: number;
    }
  | {
      kind: '스킬';
      /** 원문 계수 % (스킬 레벨 반영) */
      coefficientPct: number;
      /** 단일 대상에 계수를 나눠 맞는 히트 수. 결과는 그중 1히트 */
      splitHits: number;
      distributed: boolean;
      projectile: boolean;
      /** 다른 효과가 계수에 곱하는 값 (신살 거합 ×2) */
      coefficientMultiplier?: number;
    };

export interface HitSpec {
  attack: AttackSpec;
  core: boolean;
  crit: boolean;
  superior: boolean;
  /** 적정거리 안. 적정거리 없는 무기(RL)·스킬은 null */
  inRange: boolean | null;
}

// ── 결과 ────────────────────────────────────────────

export interface LogTerm {
  name: string;
  pct: number;
  source: string;
}

export interface LogLine {
  /** 항목 이름 (05 공식의 한 줄) */
  name: string;
  /** 이 항목의 값. 배수는 %, 기본 항은 공격력 숫자 */
  value: number;
  unit: '수치' | '%';
  /** 합산 버킷이면 들어간 것들 */
  terms: LogTerm[];
}

export interface DamageResult {
  damage: number;
  log: LogLine[];
  /** 걸려 있지만 이 히트에 적용 안 된 효과 (왜 안 들어갔는지) */
  ignored: { mod: Mod; reason: string }[];
}

// ── 공식 상수 (05) ──────────────────────────────────

/** 적정거리 보너스, 코어·크리 버킷 합산 (평타만) */
export const OPTIMAL_RANGE_PCT = 30;
/** 풀버스트 보너스, 평타는 코어·크리 버킷 / 스킬은 크리 버킷 합산 */
export const FULL_BURST_PCT = 50;
/** 우월 기본값. 우월 버킷 = 110% + OL 우월코드 + 안티코드 큐브 + 버프 */
export const SUPERIOR_BASE_PCT = 110;

// ── 계산 ────────────────────────────────────────────

const sumTerms = (terms: LogTerm[]) => terms.reduce((s, t) => s + t.pct, 0);

export function computeDamage(ctx: DamageContext, hit: HitSpec): DamageResult {
  const { attacker, attack } = { attacker: ctx.attacker, attack: hit.attack };
  const w = attacker.weapon;
  const who = attacker.name;
  const isBasic = attack.kind === '평타';
  const isCharge = w.chargeSeconds > 0;
  /** 발사체 폭발 대미지 대상: 런처 평타 + "발사체" 스킬 (05) */
  const isProjectile = isBasic ? w.type === 'RL' : attack.projectile;
  const isDistributed = !isBasic && attack.distributed;

  // 입력 모순 검사
  if (!isBasic && hit.core) throw new Error(`${who}: 스킬은 코어 판정 없음 (05)`);
  if (!isBasic && hit.inRange !== null) throw new Error(`${who}: 스킬은 적정거리 없음 (05)`);
  if (isBasic && (hit.inRange === null) !== (w.optimalRange === null))
    throw new Error(`${who}: 적정거리 ${hit.inRange} vs 무기 ${w.type} 적정거리 ${JSON.stringify(w.optimalRange)}`);
  if (!isBasic && (!Number.isInteger(attack.splitHits) || attack.splitHits < 1)) throw new Error(`${who}: splitHits ${attack.splitHits}`);
  if (ctx.targetDefense < 0) throw new Error(`${who}: 방어력 ${ctx.targetDefense}`);

  const ignored: DamageResult['ignored'] = [];
  const bucket = {
    selfAtk: [] as LogTerm[],
    casterAtk: [] as LogTerm[],
    basicRatio: [] as LogTerm[],
    chargeRatio: [] as LogTerm[],
    chargeAdd: [] as LogTerm[],
    coreCrit: [] as LogTerm[],
    atkDmg: [] as LogTerm[],
    taken: [] as LogTerm[],
    superior: [] as LogTerm[],
  };

  // ── 적용 규칙 (05) ──
  for (const mod of ctx.mods) {
    const term = (name: string = mod.stat): LogTerm => ({ name, pct: mod.pct, source: mod.source });
    const skip = (reason: string) => ignored.push({ mod, reason });
    switch (mod.stat) {
      case '공격력':
        if (mod.scaleFrom === '대상') bucket.selfAtk.push(term('자기 공증'));
        else bucket.casterAtk.push({ name: '시전자 공증', pct: (mod.casterAtk * mod.pct) / 100, source: `${mod.source} (${mod.casterAtk.toLocaleString()} × ${mod.pct}%)` });
        break;
      case '일반 공격 대미지 배율':
        if (!isBasic) skip('평타만');
        else bucket.basicRatio.push(term());
        break;
      case '차지 대미지 배율':
        if (!isBasic || !isCharge) skip('차지 무기 평타만');
        else bucket.chargeRatio.push(term());
        break;
      case '차지 대미지 증가':
        if (!isBasic || !isCharge) skip('차지 무기 평타만');
        else bucket.chargeAdd.push(term());
        break;
      case '코어 대미지':
        if (!isBasic || !hit.core) skip('코어 명중 평타만');
        else bucket.coreCrit.push(term());
        break;
      case '크리 대미지':
        if (!hit.crit) skip('크리 히트만');
        else bucket.coreCrit.push(term());
        break;
      case '크리티컬 확률':
        skip('1히트 계산엔 크리 여부가 입력으로 주어짐 (기대값은 사이클 단계)');
        break;
      case '공격 대미지':
        bucket.atkDmg.push(term());
        break;
      case '발사체 폭발 대미지':
        if (!isProjectile) skip('런처 평타 + 발사체 스킬만');
        else bucket.atkDmg.push(term());
        break;
      case '받는 대미지':
        bucket.taken.push(term());
        break;
      case '분배 대미지':
        if (!isDistributed) skip('분배 대미지 스킬만');
        else bucket.taken.push(term());
        break;
      case '우월코드 대미지':
        if (!hit.superior) skip('우월일 때만');
        else bucket.superior.push(term());
        break;
      default: {
        const never: never = mod;
        throw new Error(`모르는 효과 ${JSON.stringify(never)}`);
      }
    }
  }

  const log: LogLine[] = [];

  // 최종 공격력 − 방어력
  const selfPct = sumTerms(bucket.selfAtk);
  const casterFlat = sumTerms(bucket.casterAtk);
  const finalAtk = ctx.displayAtk * (1 + selfPct / 100) + casterFlat;
  const base = finalAtk - ctx.targetDefense;
  log.push({
    name: '최종 공격력 − 방어력',
    value: base,
    unit: '수치',
    terms: [
      { name: '표시 공격력', pct: ctx.displayAtk, source: '' },
      ...bucket.selfAtk,
      ...bucket.casterAtk,
      { name: '방어력', pct: -ctx.targetDefense, source: '' },
    ],
  });

  let damage = base;
  const mul = (line: LogLine) => {
    log.push(line);
    damage *= line.value / 100;
  };

  if (attack.kind === '평타') {
    const rawPct = attack.weaponChangePct ?? w.damagePct;
    const weaponPct = rawPct * (1 + sumTerms(bucket.basicRatio) / 100);
    mul({
      name: '무기 계수',
      value: weaponPct,
      unit: '%',
      terms: [
        { name: attack.weaponChangePct === undefined ? `${w.type} damage` : '무기 변경', pct: rawPct, source: '' },
        ...bucket.basicRatio.map((t) => ({ ...t, name: `× (100% + ${t.name} ${t.pct}%)`, pct: 0 })),
      ],
    });

    // 차지 항 = 풀차지 배율 × (100% + 차지 배율) + 차지 대미지 증가. 오토 = 항상 풀차지
    const charge = isCharge ? (w.fullChargePct * (100 + sumTerms(bucket.chargeRatio))) / 100 + sumTerms(bucket.chargeAdd) : 100;
    mul({
      name: '차지 항',
      value: charge,
      unit: '%',
      terms: isCharge
        ? [
            {
              name: `풀차지 ${w.fullChargePct}% × (100% + 배율 ${bucket.chargeRatio.map((t) => `${t.pct}% [${t.source}]`).join(' + ') || '0%'})`,
              pct: charge - sumTerms(bucket.chargeAdd),
              source: '',
            },
            ...bucket.chargeAdd,
          ]
        : [],
    });

    const terms: LogTerm[] = [{ name: '기본', pct: 100, source: '' }];
    if (hit.core) terms.push({ name: '코어', pct: w.coreDamagePct - 100, source: 'JSON core_damage_rate' });
    if (hit.crit) terms.push({ name: '크리', pct: attacker.critDamagePct - 100, source: 'JSON critical_damage' });
    if (hit.inRange) terms.push({ name: '적정거리', pct: OPTIMAL_RANGE_PCT, source: '' });
    if (ctx.fullBurst) terms.push({ name: '풀버스트', pct: FULL_BURST_PCT, source: '' });
    terms.push(...bucket.coreCrit);
    mul({ name: '코어·크리 버킷', value: sumTerms(terms), unit: '%', terms });
  } else {
    const coef = (attack.coefficientPct / attack.splitHits) * (attack.coefficientMultiplier ?? 1);
    mul({
      name: '스킬 계수',
      value: coef,
      unit: '%',
      terms: [
        { name: '원문 계수', pct: attack.coefficientPct, source: '' },
        ...(attack.splitHits > 1 ? [{ name: `÷ ${attack.splitHits}히트`, pct: 0, source: '단일 대상 분할' }] : []),
        ...(attack.coefficientMultiplier === undefined ? [] : [{ name: `× ${attack.coefficientMultiplier}`, pct: 0, source: '계수 곱' }]),
      ],
    });

    const terms: LogTerm[] = [{ name: '기본', pct: 100, source: '' }];
    if (hit.crit) terms.push({ name: '크리', pct: attacker.critDamagePct - 100, source: 'JSON critical_damage' });
    if (ctx.fullBurst) terms.push({ name: '풀버스트', pct: FULL_BURST_PCT, source: '' });
    terms.push(...bucket.coreCrit); // 스킬엔 크리 대미지만 들어옴 (코어 대미지는 위에서 걸러짐)
    mul({ name: '크리 버킷', value: sumTerms(terms), unit: '%', terms });
  }

  const atkTerms: LogTerm[] = [{ name: '기본', pct: 100, source: '' }, ...bucket.atkDmg];
  mul({ name: '공대 버킷', value: sumTerms(atkTerms), unit: '%', terms: atkTerms });

  const takenTerms: LogTerm[] = [{ name: '기본', pct: 100, source: '' }, ...bucket.taken];
  mul({ name: '받는·분배 버킷', value: sumTerms(takenTerms), unit: '%', terms: takenTerms });

  if (hit.superior) {
    const supTerms: LogTerm[] = [{ name: '기본', pct: SUPERIOR_BASE_PCT, source: '' }, ...bucket.superior];
    mul({ name: '우월 버킷', value: sumTerms(supTerms), unit: '%', terms: supTerms });
  }

  return { damage, log, ignored };
}

// ── 로그 출력 ───────────────────────────────────────

const fmt = (n: number, digits = 2) => n.toLocaleString('en-US', { maximumFractionDigits: digits });

/** 사람이 읽는 항목별 로그 (scripts/print-damage.ts) */
export function formatLog(r: DamageResult): string[] {
  const out: string[] = [];
  for (const line of r.log) {
    const head = line.unit === '%' ? `× ${fmt(line.value, 4)}%` : fmt(line.value);
    const parts = line.terms
      .filter((t) => !(t.name === '기본' && line.terms.length === 1))
      .map((t) => {
        // 수치 줄(최종 공격력)의 자기 공증만 %, 나머지는 숫자. 계수 줄의 ÷N히트·×N은 숫자 없이
        const isPct = line.unit === '%' || t.name === '자기 공증';
        const num = t.pct === 0 && line.unit === '%' ? '' : ` ${fmt(t.pct, 4)}${isPct ? '%' : ''}`;
        return `${t.name}${num}${t.source ? ` [${t.source}]` : ''}`;
      });
    out.push(`  ${line.name.padEnd(12)} ${head}${parts.length ? `  = ${parts.join(' + ')}` : ''}`);
  }
  out.push(`  ${'= 데미지'.padEnd(12)} ${fmt(r.damage, 1)}`);
  for (const i of r.ignored) out.push(`  (미적용) ${i.mod.stat} ${i.mod.pct}% [${i.mod.source}] — ${i.reason}`);
  return out;
}
