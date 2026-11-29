// 5인 스쿼드 시간 기준 시뮬 (스쿼드 관통 단계) — 훈련장 오토 재현
//
// 범위
// - 시간축: 발사 사이클·재장전·버스트 게이지·버스트 체인·버프 지속·중첩 상태
// - 1히트 데미지는 src/damage/formula.ts (05 확정 공식) 그대로
// - 스킬 효과는 data/skills-draft 초안을 그대로 해석. 못 다루는 조합은 조용히 넘기지 않고 에러
// - 오토 버스트 순서 = 각 단계에서 슬롯 순서상 첫 번째 사용 가능 니케 (최적 탐색은 C5)
//
// 아직 측정으로 확인 안 된 가정은 전부 ASSUMPTIONS에 모아 둠 (결과 출력에 같이 찍힘)

import { readFileSync } from 'node:fs';
import { loadCharacter, SUPERIOR_TO, type Character, type Element } from '../data/character.ts';
import { computeDamage, type AttackSpec, type HitSpec, type Mod, type ModStat } from '../damage/formula.ts';
import type { CharacterSkillDraft, Condition, Effect, LevelValue, Num, SupportedLine, Target, Trigger } from '../skills/schema.ts';

// ── 가정 (훈련장 3분으로 검증할 것) ─────────────────

export const ASSUMPTIONS = [
  'A1 발사 간격: DOWN = 60 / rpm (MG는 발마다 rpm += change_pershot, end까지. 발사 공백 ≥ reset_time이면 처음 rpm으로)',
  'A2 발사 간격: UP(매 발 차지) = 차지 시간 + 0.43초 고정 — 흑영·앵커 혼자 3분에 맞춤 (11-29). JSON 필드(spot_first_delay + maintain_fire_stance)는 앵커 +17%로 기각',
  'A3 발사 간격: DOWN_Charge = max(차지 시간, 60 / rpm) (아니스 1.0초 = 실측)',
  'A4 차지 시간 = 기본 × (1 − 차지 속도 합), 0 밑으로 안 감. 재장전 시간 = 기본 ÷ (1 + 재장전 속도 합) — 11-29 메이드 스쿼드 실측으로 (1 − 합) 기각 (마스트 +73% → +10%)',
  'A5 최대 장탄 = 반올림(기본 × (1 + 장탄 % 합)) — 앵커 6 × 1.2784 = 7.67 → 8발 (동하 확인 11-29). 탄환 충전 % = floor(최대 장탄 × %)',
  'A6 평타 코어 명중률 = MemberInput.coreHitPct (기본 100%, 훈련장 코어 상시). 크리는 기대값 (크리 확률 합, 최대 100%)',
  'A7 버스트 게이지: 평타 1발 = target 충전량 × (차지 무기면 풀차지 배율), 스킬 1히트 = 시전자 target 충전량. 풀버스트 중엔 안 참',
  'A8 버스트 1회 사용 → 다음 단계까지 burstStepSeconds (메이드 스쿼드 FB 시각 실측에 맞춰 0.5초, 연출 중에도 사격·버프 시간 흐름). 다음 단계 사용 가능 니케가 없으면 그 단계에서 대기',
  'A9 "주기" 트리거는 전투 시작 기준 N초마다',
  'A10 같은 출처(니케·효과 줄) 버프가 다시 걸리면 갱신 (중첩 아님)',
  'A11 SMG 소장품 "일반 공격 대미지 배율" = 무기 계수에 곱',
  'A12 OL "차지 대미지" = 차지 항의 "차지 대미지 증가"(합산)',
  'A13 "시전자 기준 차지 속도 X%" (리버 차분한 수심) = 시전자 기본 차지 시간 × X% 만큼 대상 차지 시간 감소 (리버 1.5초 × 12.74% = 0.19초). 대상 선택에서 시전자 제외 — 동하 관측(흑영이 모든 FB에서 17발 소진) 11-29',
  'A15 B3(다음 단계 = 풀버스트) 버스트 스킬의 데미지는 풀버스트 시작 효과 다음에 들어감 (풀버스트 보너스·FB 시작 버프 적용) — 리버 925% 실측 52.5M 11-29. B1·B2 버스트 데미지는 미확인 → 즉시',
  'A14 허수아비 점프 중엔 전원 평타 안 나감 (차지·연사 진행분은 버리고 착지 후 다시 시작). 재장전·버프 시간은 계속 흐름',
] as const;

// ── 입력 ────────────────────────────────────────────

export type CycleStat = '차지 속도' | '최대 장탄 수' | '재장전 속도';

export interface MemberInput {
  id: number;
  /** 표시 공격력 (큐브 포함) */
  displayAtk: number;
  skillLevels: { skill1: number; skill2: number; ulti: number };
  /** 상시 데미지 효과 (OL·큐브 안티 코드·소장품) */
  mods: Mod[];
  /** 상시 사이클 효과 (OL·큐브 퀵 리로드·소장품 장탄) */
  cycle: { stat: CycleStat; pct: number; source: string }[];
  /** 평타 코어 명중률 % (기본 100). 탄 퍼짐·보스 코어 크기 연구 전까지 혼자 3분 실측으로 역산 */
  coreHitPct?: number;
}

export interface SimOptions {
  seconds: number;
  /** 훈련장 거리. 무기 적정거리 범위 안이면 적정거리 보너스. null = 적정거리 전부 밖 */
  distance: number | null;
  /** 버스트 1회 사용 후 다음 단계(또는 풀버스트 시작)까지 걸리는 시간 (연출). 기본 0 (A8) */
  burstStepSeconds?: number;
  /** true면 버스트 연출 동안 전투 정지 (사격·재장전·버프·쿨·상태 시간 전부 밀림, 타이머만 흐름) */
  burstFreeze?: boolean;
  /** 허수아비 점프: at초부터 seconds 동안 사격 멈춤, 착지 후 거리 = distanceAfter (A14) */
  jumps?: { at: number; seconds: number; distanceAfter: number | null }[];
  targetDefense: number;
  /** 허수아비 코드. 우월 판정용 */
  enemyElement: Element;
  /** 크리 판정. 없으면 기대값(A6). seed를 주면 히트마다 무작위 (훈련장 1회 측정의 흔들림 보기용) */
  critSeed?: number;
  /** 시간 간격 (초). 발사는 정확한 시각으로 처리, 이 값은 버프 만료·주기 확인 단위 */
  dt?: number;
}

// ── 결과 ────────────────────────────────────────────

export type DamageKind = '평타' | '스킬' | '버스트';

export interface HitLog {
  t: number;
  who: number;
  kind: DamageKind;
  label: string;
  damage: number;
}

export interface EventLog {
  t: number;
  text: string;
}

export interface SimResult {
  total: number;
  byNikke: Map<number, { name: string; total: number; byKind: Record<DamageKind, number>; shots: number; reloads: number }>;
  bursts: { fb: number; start: number; users: number[] }[];
  hits: HitLog[];
  events: EventLog[];
  assumptions: readonly string[];
}

// ── 내부 상태 ───────────────────────────────────────

interface ActiveBuff {
  key: string;
  stat: ModStat | '공격력' | CycleStat;
  mod: Mod | null;
  cyclePct: number;
  expiresAt: number;
  /** 이 상태가 없어지면 같이 없어짐 */
  stateName?: string;
}

interface NamedStateInst {
  name: string;
  stacks: number;
  max: number;
  harmful: boolean;
  expiresAt: number;
}

interface Unit {
  slot: number;
  input: MemberInput;
  ch: Character;
  lines: SupportedLine[];
  counters: Map<string, { count: number; max: number }>;
  buffs: ActiveBuff[];
  states: Map<string, NamedStateInst>;
  statuses: Map<string, number>;
  /** 효과 줄 no → 트리거 발생 횟수 */
  occurrences: Map<number, number>;
  /** 효과 줄 no → 스킬 슬롯 (스킬 레벨 찾기용) */
  slotOf: Map<number, 'skill1' | 'skill2' | 'ulti'>;
  /** modify 효과: 줄 no → 덮어쓴 trigger.count / 계수 곱, 카운터 → 최대치 */
  modifies: { expiresAt: number; changes: Extract<Effect, { kind: 'modify' }>['changes'] }[];
  ammo: number;
  reloadingUntil: number | null;
  nextShotAt: number;
  lastShotAt: number;
  rampShots: number;
  hitCount: number;
  burstReadyAt: number;
  stunnedUntil: number;
  shots: number;
  reloads: number;
}

const SCHEMA_ID = (id: number) => new URL(`../../data/skills-draft/${id}.json`, import.meta.url);
const GAUGE_MAX = 1_000_000;
const FULL_BURST_SECONDS = 10;
/** UP 무기 차지 후 다음 차지까지 (A2) */
export const UP_AFTER_FIRE_SECONDS = 0.43;

function loadDraft(id: number): CharacterSkillDraft {
  return JSON.parse(readFileSync(SCHEMA_ID(id), 'utf8')) as CharacterSkillDraft;
}

// ── 시뮬 ────────────────────────────────────────────

export function simulateSquad(members: MemberInput[], opt: SimOptions): SimResult {
  if (members.length < 1 || members.length > 5) throw new Error(`스쿼드 ${members.length}명`);
  const dt = opt.dt ?? 0.01;
  const hits: HitLog[] = [];
  const events: EventLog[] = [];
  const bursts: SimResult['bursts'] = [];
  const log = (t: number, text: string) => events.push({ t, text });
  // mulberry32 — 같은 seed면 같은 결과
  let rs = (opt.critSeed ?? 0) >>> 0;
  const rand = () => {
    rs = (rs + 0x6d2b79f5) >>> 0;
    let x = rs;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  // 적(허수아비) 상태: 디버프 = 받는 대미지 등
  const enemy = { buffs: [] as ActiveBuff[], states: new Map<string, NamedStateInst>() };

  const units: Unit[] = members.map((input, slot) => {
    const ch = loadCharacter(input.id);
    const draft = loadDraft(input.id);
    if (draft.handler) throw new Error(`${ch.name}: 전용 핸들러(${draft.handler}) 필요 — 시뮬 미지원`);
    const lines: SupportedLine[] = [];
    const slotOf = new Map<number, 'skill1' | 'skill2' | 'ulti'>();
    const counters = new Map<string, { count: number; max: number }>();
    for (const s of draft.skills) {
      for (const c of s.counters ?? []) counters.set(c.id, { count: 0, max: c.max });
      for (const e of s.effects) {
        slotOf.set(e.no, s.slot);
        if (e.parse === 'unsupported') {
          if (!e.excluded && e.category !== '딜 무관') throw new Error(`${ch.name} ${e.no}번: 고유 메커니즘 미반영 (${e.raw.slice(0, 40)}…)`);
          continue;
        }
        lines.push(e);
      }
    }
    const u: Unit = {
      slot,
      input,
      ch,
      lines,
      counters,
      buffs: [],
      states: new Map(),
      statuses: new Map(),
      occurrences: new Map(),
      slotOf,
      modifies: [],
      ammo: 0,
      reloadingUntil: null,
      nextShotAt: 0,
      lastShotAt: -Infinity,
      rampShots: 0,
      hitCount: 0,
      burstReadyAt: 0,
      stunnedUntil: -Infinity,
      shots: 0,
      reloads: 0,
    };
    return u;
  });
  const slotOfLine = (u: Unit, no: number) => {
    const s = u.slotOf.get(no);
    if (!s) throw new Error(`${u.ch.name}: 효과 줄 ${no}번 없음`);
    return s;
  };
  const lv = (u: Unit, no: number) => u.input.skillLevels[slotOfLine(u, no)];
  const val = (u: Unit, no: number, v: Num) => (typeof v === 'number' ? v : (v as LevelValue).levels[lv(u, no) - 1]!);

  // ── 상태 조회 ──
  const now = { t: 0 };
  const alive = (b: { expiresAt: number }) => b.expiresAt > now.t;
  const cycleSum = (u: Unit, stat: CycleStat) => {
    let s = u.input.cycle.filter((c) => c.stat === stat).reduce((a, c) => a + c.pct, 0);
    for (const b of u.buffs) if (alive(b) && b.stat === stat) s += b.cyclePct;
    return s;
  };
  const immune = (u: Unit, name: string) => (u.statuses.get(name) ?? -Infinity) > now.t;
  const maxAmmo = (u: Unit) => Math.round(u.ch.weapon.maxAmmo * (1 + cycleSum(u, '최대 장탄 수') / 100)); // A5
  const chargeTime = (u: Unit) => {
    const fixed = u.buffs.find((b) => alive(b) && b.key.endsWith('#fixCharge'));
    if (fixed) return fixed.cyclePct;
    let pct = cycleSum(u, '차지 속도') - u.buffs.filter((b) => alive(b) && b.key.endsWith('#chargeMinus')).reduce((a, b) => a + b.cyclePct, 0);
    let minus = u.buffs.filter((b) => alive(b) && b.key.endsWith('#chargeMinus')).reduce((a, b) => a + b.cyclePct, 0);
    if (immune(u, '차지 속도 증가 효과 면역')) {
      pct = Math.min(pct, 0);
      minus = 0;
    }
    if (immune(u, '차지 속도 감소 효과 면역')) pct = Math.max(pct, 0);
    return Math.max(0, u.ch.weapon.chargeSeconds * (1 - pct / 100) - minus);
  };
  const reloadTime = (u: Unit) => u.ch.weapon.reloadSeconds / (1 + Math.max(0, cycleSum(u, '재장전 속도')) / 100); // A4
  const isCharge = (u: Unit) => u.ch.weapon.chargeSeconds > 0;
  const shotInterval = (u: Unit): number => {
    const w = u.ch.weapon;
    const raw = w.timingRaw;
    if (w.inputType === 'UP') return chargeTime(u) + UP_AFTER_FIRE_SECONDS; // A2
    if (w.inputType === 'DOWN_Charge') return Math.max(chargeTime(u), 60 / raw.rate_of_fire); // A3
    const rpm = Math.min(raw.end_rate_of_fire, raw.rate_of_fire + raw.rate_of_fire_change_pershot * u.rampShots); // A1
    return 60 / rpm;
  };
  const jumps = [...(opt.jumps ?? [])].sort((a, b) => a.at - b.at);
  const jumpAt = (t: number) => jumps.find((j) => t >= j.at && t < j.at + j.seconds);
  const distanceAt = (t: number): number | null => {
    let d = opt.distance;
    for (const j of jumps) if (t >= j.at + j.seconds) d = j.distanceAfter;
    return d;
  };
  const inRange = (u: Unit): boolean | null => {
    const r = u.ch.weapon.optimalRange;
    if (r === null) return null;
    const d = distanceAt(now.t);
    return d !== null && d >= r.min && d <= r.max;
  };

  // ── 효과 적용 ──
  const stateOf = (u: Unit, name: string) => {
    const s = u.states.get(name);
    return s && s.expiresAt > now.t ? s : undefined;
  };
  const removeState = (holder: { states: Map<string, NamedStateInst>; buffs: ActiveBuff[] }, name: string) => {
    holder.states.delete(name);
    holder.buffs = holder.buffs.filter((b) => b.stateName !== name);
  };

  let fbCount = 0;
  let fbEndCount = 0;
  let fullBurstUntil = -Infinity;
  const inFullBurst = () => fullBurstUntil > now.t;
  let gauge = 0;
  let consumed = 0;

  const condOk = (u: Unit, c: Condition, no: number): boolean => {
    switch (c.if) {
      case '자신 상태':
        return (stateOf(u, c.name) !== undefined) === c.has;
      case '자신 상태 최대 중첩': {
        const s = stateOf(u, c.name);
        return s !== undefined && s.stacks >= s.max;
      }
      case '자신 상태 중첩 이상': {
        const s = stateOf(u, c.name);
        return s !== undefined && s.stacks >= val(u, no, c.stacks);
      }
      case '자신 생존':
      case '동일 스쿼드 아군 있음':
        return true;
      case '풀 버스트 중':
        return inFullBurst();
      case '사용 횟수 이상':
        return (u.occurrences.get(no) ?? 0) >= c.count;
      case '대상이 타겟':
        return c.is === true; // 훈련장 허수아비 = 타겟 (05)
      case '대상 상태':
        return enemy.states.has(c.name);
      default:
        throw new Error(`${u.ch.name} ${no}번: 조건 "${c.if}" 미지원`);
    }
  };

  const targetsOf = (u: Unit, t: Target, no: number): (Unit | 'enemy')[] => {
    if (t.scope === '자신') return [u];
    if (t.scope === '적') return ['enemy'];
    switch (t.select) {
      case '전체':
        return units;
      case '최종 공격력 최저 Step 3': {
        // 시전자 제외 (A13)
        const b3 = units.filter((x) => x !== u && (x.ch.burst === 'Step3' || x.ch.burst === 'AllStep'));
        if (!b3.length) return [];
        const fa = (x: Unit) => {
          const mods = modsOf(x);
          let self = 0;
          let flat = 0;
          for (const m of mods) if (m.stat === '공격력') m.scaleFrom === '대상' ? (self += m.pct) : (flat += (m.casterAtk * m.pct) / 100);
          return x.input.displayAtk * (1 + self / 100) + flat;
        };
        return [b3.reduce((a, b) => (fa(b) < fa(a) ? b : a))];
      }
      default:
        throw new Error(`${u.ch.name} ${no}번: 대상 "${t.select}" 미지원`);
    }
  };

  const durationEnd = (u: Unit, line: SupportedLine) =>
    line.duration === undefined ? now.t : line.duration === '지속' ? Infinity : now.t + val(u, line.no, line.duration.seconds);

  /** 효과 줄 1개 발동 (조건 통과 후) */
  const apply = (u: Unit, line: SupportedLine) => {
    const eff = line.effect;
    const tgts = targetsOf(u, line.target, line.no);
    const key = `${u.ch.id}#${line.no}`;
    const end = durationEnd(u, line);

    // 이름 붙은 상태 (중첩) — 분류와 무관하게 처리
    if (line.state) {
      for (const tg of tgts) {
        const holder = tg === 'enemy' ? enemy : tg;
        const prev = holder.states.get(line.state.name);
        const max = line.stack ? val(u, line.no, line.stack.max) : 1;
        const stacks = Math.min(max, (prev && prev.expiresAt > now.t ? prev.stacks : 0) + 1);
        holder.states.set(line.state.name, { name: line.state.name, stacks, max, harmful: line.state.harmful === true, expiresAt: end });
        if (line.state.harmful && tg !== 'enemy') log(now.t, `${tg.ch.name} ${line.state.name} ${stacks}중첩`);
      }
    }
    if (line.category === '딜 무관' || line.category === '명중(보류)') return;

    switch (eff.kind) {
      case 'buff': {
        const v = val(u, line.no, eff.value) * (eff.down ? -1 : 1);
        for (const tg of tgts) {
          const holder = tg === 'enemy' ? enemy : tg;
          const stacks = eff.perStackOf ? (stateOf(u, eff.perStackOf)?.stacks ?? 0) : 1;
          const pct = v * stacks;
          let b: ActiveBuff;
          if (eff.bucket === '사이클') {
            if (eff.stat !== '차지 속도' && eff.stat !== '최대 장탄 수' && eff.stat !== '재장전 속도') throw new Error(`${u.ch.name} ${line.no}번: 사이클 "${eff.stat}" 미지원`);
            if (eff.stat === '차지 속도' && eff.scaleFrom === '시전자') {
              // A13: 시전자 기본 차지 시간 × pct → 대상 차지 시간에서 뺌 (초)
              if (tg === 'enemy') throw new Error(`${u.ch.name} ${line.no}번: 적에게 차지 속도`);
              const sec = (u.ch.weapon.chargeSeconds * pct) / 100;
              b = { key: `${key}#chargeMinus`, stat: '차지 속도', mod: null, cyclePct: sec, expiresAt: end };
              tg.buffs = tg.buffs.filter((x) => x.key !== b.key);
              tg.buffs.push(b);
              log(now.t, `${tg.ch.name} 차지 시간 −${sec.toFixed(3)}초 (${u.ch.name})`);
              continue;
            }
            b = { key, stat: eff.stat, mod: null, cyclePct: pct, expiresAt: end };
          } else if (eff.stat === '공격력') {
            const src = `${u.ch.name} ${line.no}번${stacks > 1 ? ` ×${stacks}` : ''}`;
            const mod: Mod =
              eff.scaleFrom === '시전자'
                ? { stat: '공격력', scaleFrom: '시전자', pct, casterAtk: u.input.displayAtk, source: src }
                : { stat: '공격력', scaleFrom: '대상', pct, source: src };
            b = { key, stat: '공격력', mod, cyclePct: 0, expiresAt: end };
          } else {
            const stat = eff.stat as ModStat;
            b = { key, stat, mod: { stat, pct, source: `${u.ch.name} ${line.no}번${stacks > 1 ? ` ×${stacks}` : ''}` }, cyclePct: 0, expiresAt: end };
          }
          if (line.state && line.duration === '지속') b.stateName = line.state.name;
          holder.buffs = holder.buffs.filter((x) => x.key !== key); // A10
          holder.buffs.push(b);
          if (tg !== 'enemy' && eff.stat === '최대 장탄 수') tg.ammo = Math.min(tg.ammo, maxAmmo(tg));
        }
        return;
      }
      case 'damage': {
        if (eff.projectile === 'unknown') throw new Error(`${u.ch.name} ${line.no}번: 발사체 여부 미확인`);
        const seq = eff.sequentialHits === undefined ? 1 : val(u, line.no, eff.sequentialHits);
        const split = eff.singleTargetHits?.hits ?? 1;
        const mult = coefMultiplier(u, line.no);
        const attack: AttackSpec = {
          kind: '스킬',
          coefficientPct: val(u, line.no, eff.value),
          splitHits: split,
          distributed: eff.distributed,
          projectile: eff.projectile,
          ...(mult === 1 ? {} : { coefficientMultiplier: mult }),
        };
        const kind: DamageKind = slotOfLine(u, line.no) === 'ulti' ? '버스트' : '스킬';
        for (let i = 0; i < seq * split; i++) dealHit(u, attack, kind, `${line.no}번 ${attack.coefficientPct}%${split > 1 ? `÷${split}` : ''}${mult !== 1 ? `×${mult}` : ''}`);
        return;
      }
      case 'instant': {
        const v = 'value' in eff ? val(u, line.no, eff.value) : 0;
        switch (eff.stat) {
          case '탄환 충전':
            for (const tg of tgts) {
              if (tg === 'enemy') continue;
              const m = maxAmmo(tg);
              tg.ammo = Math.min(m, tg.ammo + (eff.unit === '%' ? Math.floor((m * v) / 100) : v)); // A5
              if (tg.ammo > 0 && tg.reloadingUntil !== null) {
                tg.reloadingUntil = null;
                tg.nextShotAt = now.t + shotInterval(tg);
              }
            }
            return;
          case '버스트 게이지 충전':
            if (!inFullBurst() && !chain.active) gauge = Math.min(GAUGE_MAX, gauge + (GAUGE_MAX * v) / 100);
            return;
          case '버스트 재사용 시간 감소':
            for (const tg of tgts) if (tg !== 'enemy') tg.burstReadyAt -= v;
            log(now.t, `버스트 쿨 ${v}초 ▼ (${u.ch.name})`);
            return;
          case '해로운 효과 중첩 감소':
            for (const tg of tgts) {
              if (tg === 'enemy') continue;
              for (const s of tg.states.values()) {
                if (!s.harmful || s.expiresAt <= now.t) continue;
                s.stacks -= v;
                log(now.t, `${tg.ch.name} ${s.name} −${v} → ${Math.max(0, s.stacks)} (${u.ch.name})`);
                if (s.stacks <= 0) removeState(tg, s.name);
              }
            }
            return;
          case '상태 해제':
            for (const tg of tgts) removeState(tg === 'enemy' ? enemy : tg, eff.name);
            return;
          case '회복':
          case '보호막':
            return;
        }
        return;
      }
      case 'status':
        for (const tg of tgts) {
          if (tg === 'enemy') continue;
          tg.statuses.set(eff.name, end);
          if (eff.name === '기절') {
            tg.stunnedUntil = end;
            log(now.t, `${tg.ch.name} 기절 ${(end - now.t).toFixed(1)}초`);
          }
        }
        return;
      case 'modify':
        u.modifies.push({ expiresAt: end, changes: eff.changes });
        for (const c of eff.changes) {
          if ('counter' in c) {
            const ctr = u.counters.get(c.counter);
            if (!ctr) throw new Error(`${u.ch.name}: 카운터 ${c.counter} 없음`);
          }
        }
        return;
      case 'fixChargeTime':
        u.buffs = u.buffs.filter((b) => !b.key.endsWith('#fixCharge'));
        u.buffs.push({ key: `${key}#fixCharge`, stat: '차지 속도', mod: null, cyclePct: val(u, line.no, eff.seconds), expiresAt: end, ...(line.state ? { stateName: line.state.name } : {}) });
        return;
      case 'weaponChange':
      case 'burstStep':
        throw new Error(`${u.ch.name} ${line.no}번: ${eff.kind} 미지원 (메이드 스쿼드엔 없음)`);
    }
  };

  const activeModifies = (u: Unit) => u.modifies.filter((m) => m.expiresAt > now.t).flatMap((m) => m.changes);
  const coefMultiplier = (u: Unit, no: number) =>
    activeModifies(u).reduce((a, c) => ('no' in c && c.no === no && c.param === 'effect.value' ? a * c.multiply : a), 1);
  const triggerCount = (u: Unit, line: SupportedLine): number | null => {
    const tr = line.trigger;
    if (!('counter' in tr)) return null;
    let n = tr.count;
    for (const c of activeModifies(u)) if ('no' in c && c.no === line.no && c.param === 'trigger.count') n = c.set;
    return n;
  };
  const counterMax = (u: Unit, id: string) => {
    let m = u.counters.get(id)!.max;
    for (const c of activeModifies(u)) if ('counter' in c && c.counter === id) m = c.max;
    return m;
  };

  /** 트리거 이름으로 해당 줄 발동. match가 있으면 추가 필터 */
  const fire = (u: Unit, on: Trigger['on'], match: (tr: Trigger, no: number) => boolean = () => true) => {
    const ls = u.lines.filter((l) => l.trigger.on === on && match(l.trigger, l.no)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const l of ls) {
      u.occurrences.set(l.no, (u.occurrences.get(l.no) ?? 0) + 1);
      if ((l.conditions ?? []).every((c) => condOk(u, c, l.no))) apply(u, l);
    }
  };
  const fireAll = (on: Trigger['on'], match?: (tr: Trigger, no: number) => boolean) => {
    for (const u of units) fire(u, on, match);
  };

  // ── 데미지 ──
  /** 상시(조건부) 효과 → Mod */
  const auraMods = (): { target: Unit | 'all'; mod: Mod }[] => {
    const out: { target: Unit | 'all'; mod: Mod }[] = [];
    for (const u of units) {
      for (const l of u.lines) {
        if (l.trigger.on !== '상시' || l.effect.kind !== 'buff') continue;
        if (!(l.conditions ?? []).every((c) => condOk(u, c, l.no))) continue;
        const eff = l.effect;
        const v = val(u, l.no, eff.value);
        const src = `${u.ch.name} ${l.no}번`;
        const mod: Mod =
          eff.stat === '공격력'
            ? eff.scaleFrom === '시전자'
              ? { stat: '공격력', scaleFrom: '시전자', pct: v, casterAtk: u.input.displayAtk, source: src }
              : { stat: '공격력', scaleFrom: '대상', pct: v, source: src }
            : { stat: eff.stat as ModStat, pct: v, source: src };
        const tgs = targetsOf(u, l.target, l.no);
        for (const tg of tgs) if (tg !== 'enemy') out.push({ target: tg, mod });
      }
    }
    return out;
  };

  const modsOf = (u: Unit): Mod[] => [
    ...u.input.mods,
    ...u.buffs.filter((b) => alive(b) && b.mod !== null).map((b) => b.mod!),
    ...enemy.buffs.filter((b) => alive(b) && b.mod !== null).map((b) => b.mod!),
    ...auraMods()
      .filter((a) => a.target === u)
      .map((a) => a.mod),
  ];

  const byNikke: SimResult['byNikke'] = new Map(
    units.map((u) => [u.ch.id, { name: u.ch.name, total: 0, byKind: { 평타: 0, 스킬: 0, 버스트: 0 }, shots: 0, reloads: 0 }]),
  );

  const dealHit = (u: Unit, attack: AttackSpec, kind: DamageKind, label: string) => {
    const mods = modsOf(u);
    const critRate = Math.min(100, u.ch.critRatePct + mods.filter((m) => m.stat === '크리티컬 확률').reduce((a, m) => a + m.pct, 0)) / 100; // A6
    const ctx = { attacker: u.ch, displayAtk: u.input.displayAtk, targetDefense: opt.targetDefense, fullBurst: inFullBurst(), mods };
    const base: Omit<HitSpec, 'crit'> = {
      attack,
      core: attack.kind === '평타',
      superior: SUPERIOR_TO[u.ch.element] === opt.enemyElement,
      inRange: attack.kind === '평타' ? inRange(u) : null,
    };
    const coreRate = attack.kind === '평타' ? (u.input.coreHitPct ?? 100) / 100 : 0;
    if (coreRate < 0 || coreRate > 1) throw new Error(`${u.ch.name}: 코어 명중률 ${u.input.coreHitPct}%`);
    const dmg = (core: boolean, crit: boolean) => computeDamage(ctx, { ...base, core, crit }).damage;
    let damage: number;
    if (opt.critSeed === undefined) {
      damage = 0;
      for (const [core, pc] of [[true, coreRate], [false, 1 - coreRate]] as const) {
        if (pc === 0) continue;
        if (critRate < 1) damage += pc * (1 - critRate) * dmg(core, false);
        if (critRate > 0) damage += pc * critRate * dmg(core, true);
      }
    } else {
      damage = dmg(rand() < coreRate, rand() < critRate);
    }
    hits.push({ t: now.t, who: u.ch.id, kind, label, damage });
    const r = byNikke.get(u.ch.id)!;
    r.total += damage;
    r.byKind[kind] += damage;
    // 게이지 (A7)
    if (!inFullBurst() && !chain.active) {
      const w = u.ch.weapon.burstEnergy;
      const add = attack.kind === '평타' ? w.targetPerShot * (isCharge(u) ? w.fullChargePct / 100 : 1) : w.targetPerShot;
      gauge = Math.min(GAUGE_MAX, gauge + add);
    }
  };

  // ── 평타 1발 ──
  const shoot = (u: Unit) => {
    u.ammo -= 1;
    u.shots += 1;
    u.lastShotAt = now.t;
    u.rampShots += 1;
    consumed += 1;
    dealHit(u, { kind: '평타' }, '평타', '평타');
    u.hitCount += 1;

    fire(u, '일반 공격');
    fire(u, '일반 공격 횟수', (tr, no) => tr.on === '일반 공격 횟수' && u.hitCount % val(u, no, tr.count) === 0);
    if (isCharge(u)) {
      // 카운터 (흑영 파죽)
      for (const [id, ctr] of u.counters) {
        const max = counterMax(u, id);
        ctr.count += 1;
        if (ctr.count > max) ctr.count = ((ctr.count - 1) % max) + 1;
        const c = ctr.count;
        for (const l of u.lines) {
          if (!('counter' in l.trigger) || l.trigger.counter !== id) continue;
          if (triggerCount(u, l) !== c) continue;
          u.occurrences.set(l.no, (u.occurrences.get(l.no) ?? 0) + 1);
          if ((l.conditions ?? []).every((x) => condOk(u, x, l.no))) apply(u, l);
        }
        if (c >= max) ctr.count = 0;
      }
      fire(u, '풀 차지 공격', (tr) => !('counter' in tr));
      fire(u, '풀 차지 공격 명중'); // A6 전탄 코어
    }
    // 아군 소비 탄 합 (세이렌)
    for (const v of units) fire(v, '아군 소비 탄 합', (tr, no) => tr.on === '아군 소비 탄 합' && consumed % val(v, no, tr.shots) === 0);

    if (u.ammo <= 0) {
      u.reloadingUntil = now.t + reloadTime(u);
      u.reloads += 1;
    } else {
      u.nextShotAt = now.t + shotInterval(u);
    }
  };

  // ── 버스트 체인 ──
  const chain = { active: false, stage: 0 as 0 | 1 | 2 | 3, users: [] as number[], readyAt: 0, pending: null as null | (() => void) };
  /** 연출 정지: now 이후의 모든 예정 시각을 d초 뒤로 */
  const freeze = (d: number) => {
    const push = (x: number) => (x > now.t && Number.isFinite(x) ? x + d : x);
    for (const u of units) {
      u.nextShotAt = push(u.nextShotAt);
      if (u.reloadingUntil !== null) u.reloadingUntil = push(u.reloadingUntil);
      u.burstReadyAt = push(u.burstReadyAt);
      u.stunnedUntil = push(u.stunnedUntil);
      for (const b of u.buffs) b.expiresAt = push(b.expiresAt);
      for (const st of u.states.values()) st.expiresAt = push(st.expiresAt);
      for (const m of u.modifies) m.expiresAt = push(m.expiresAt);
      for (const [k, v] of u.statuses) u.statuses.set(k, push(v));
    }
    for (const b of enemy.buffs) b.expiresAt = push(b.expiresAt);
    for (const st of enemy.states.values()) st.expiresAt = push(st.expiresAt);
    fullBurstUntil = push(fullBurstUntil);
    frozenUntil = now.t + d;
  };
  let frozenUntil = -Infinity;
  const canBurst = (u: Unit, step: 1 | 2 | 3) =>
    (u.ch.burst === `Step${step}` || u.ch.burst === 'AllStep') && u.burstReadyAt <= now.t + 1e-9 && u.stunnedUntil <= now.t;

  const enterStage = (step: 1 | 2 | 3) => {
    chain.stage = step;
    fireAll('버스트 단계 진입', (tr) => tr.on === '버스트 단계 진입' && tr.step === step);
  };

  const stepChain = () => {
    if (!chain.active) {
      if (gauge < GAUGE_MAX || inFullBurst()) return;
      chain.active = true;
      chain.users = [];
      gauge = 0;
      enterStage(1);
    }
    // 단계마다 슬롯 순서 첫 번째 사용 가능 니케 (A8)
    while (chain.active) {
      if (chain.pending) {
        if (now.t + 1e-9 < chain.readyAt) return; // 연출 중
        const go = chain.pending;
        chain.pending = null;
        go();
        if (!chain.active) return;
        continue;
      }
      const step = chain.stage as 1 | 2 | 3;
      const user = units.find((u) => canBurst(u, step));
      if (!user) return; // 대기
      user.burstReadyAt = now.t + user.ch.burstCooldownSeconds;
      chain.users.push(user.ch.id);
      const next = user.ch.burstNext;
      // A15: 풀버스트로 넘어가는 버스트의 데미지 줄은 풀버스트 시작 뒤로 미룸
      const deferDamage = next === 'StepFull';
      fire(user, '버스트 사용', (tr, no) => !(deferDamage && user.lines.find((l) => l.no === no)?.effect.kind === 'damage'));
      const advance = () => {
        if (next === 'StepFull') {
          chain.active = false;
          fbCount += 1;
          fullBurstUntil = now.t + FULL_BURST_SECONDS;
          bursts.push({ fb: fbCount, start: now.t, users: [...chain.users] });
          log(now.t, `FB${fbCount} 시작: ${chain.users.map((id) => loadCharacter(id).name).join(' → ')}`);
          fireAll('풀 버스트 타임 시작');
          if (deferDamage) fire(user, '버스트 사용', (tr, no) => user.lines.find((l) => l.no === no)?.effect.kind === 'damage');
          return;
        }
        if (next === 'Step2') enterStage(2);
        else if (next === 'Step3') enterStage(3);
        else throw new Error(`${user.ch.name}: 버스트 다음 단계 ${next} 미지원`);
      };
      const delay = opt.burstStepSeconds ?? 0;
      if (delay > 0) {
        if (opt.burstFreeze) freeze(delay);
        chain.pending = advance;
        chain.readyAt = now.t + delay;
        return;
      }
      advance();
      if (!chain.active) return;
    }
  };

  // ── 전투 시작 ──
  for (const u of units) {
    u.ammo = maxAmmo(u);
    u.nextShotAt = shotInterval(u);
  }
  fireAll('전투 시작');
  fireAll('적 등장');

  let fbEnded = true;
  let nextTick = 1;
  const steps = Math.round(opt.seconds / dt);
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;

    // 풀버스트 종료
    if (!fbEnded && fullBurstUntil <= t) {
      now.t = fullBurstUntil;
      fbEnded = true;
      fbEndCount += 1;
      log(now.t, `FB${fbCount} 종료`);
      fireAll('풀 버스트 타임 종료');
    }

    // 주기 (A9)
    while (nextTick <= t) {
      if (nextTick < frozenUntil) {
        nextTick += 1;
        continue;
      }
      now.t = nextTick;
      for (const u of units) fire(u, '주기', (tr, no) => tr.on === '주기' && nextTick % val(u, no, tr.seconds) === 0);
      nextTick += 1;
    }

    // 발사·재장전 (정확한 시각 순서대로)
    for (;;) {
      let first: Unit | null = null;
      let at = Infinity;
      for (const u of units) {
        const ev = u.reloadingUntil ?? u.nextShotAt;
        if (ev < at) {
          at = ev;
          first = u;
        }
      }
      if (!first || at > t || at > opt.seconds) break;
      now.t = at;
      const jump = jumpAt(at);
      if (jump && first.reloadingUntil === null) {
        now.t = jump.at + jump.seconds;
        first.nextShotAt = now.t + shotInterval(first); // A14
        continue;
      }
      if (first.stunnedUntil > at) {
        first.nextShotAt = first.stunnedUntil + shotInterval(first);
        first.reloadingUntil = null;
        continue;
      }
      if (first.reloadingUntil !== null) {
        first.reloadingUntil = null;
        first.ammo = maxAmmo(first);
        const raw = first.ch.weapon.timingRaw;
        if (now.t - first.lastShotAt >= raw.rate_of_fire_reset_time / 100) first.rampShots = 0; // A1
        first.nextShotAt = now.t + shotInterval(first);
        continue;
      }
      shoot(first);
      stepChain();
    }

    now.t = t;
    for (const u of units) u.ammo = Math.min(u.ammo, maxAmmo(u)); // 장탄 버프 만료
    stepChain();
    if (inFullBurst()) fbEnded = false;
  }

  for (const u of units) {
    const r = byNikke.get(u.ch.id)!;
    r.shots = u.shots;
    r.reloads = u.reloads;
  }
  const total = [...byNikke.values()].reduce((a, r) => a + r.total, 0);
  return { total, byNikke, bursts, hits, events, assumptions: ASSUMPTIONS };
}
