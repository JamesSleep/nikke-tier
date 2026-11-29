// 풀 차지 카운터: 쏘는 동안 어느 효과 줄이 발동하는지
import type { CharacterSkillDraft, Counter, SupportedLine } from './schema.ts';

/** 같은 modify 상태로 이어서 쏘는 구간. modifyNo를 주면 그 modify 줄이 켜져 있음 */
export interface Segment {
  shots: number;
  modifyNo?: number;
}

function rule(counter: Counter, key: keyof Counter['reset']): boolean {
  const value = counter.reset[key];
  if (value === 'unknown') throw new Error(`${counter.id}: ${key} 리셋 규칙 미확인`);
  return value;
}

/**
 * 카운터 0에서 시작해 구간 순서대로 풀 차지 공격. 발동한 효과 줄 번호를 순서대로 돌려줌.
 * 최대치가 바뀌어도 카운트는 유지, 새 최대치 이상이면 순환 (count % max) — 훈련장 검산 필요.
 */
export function fireFullCharge(draft: CharacterSkillDraft, counterId: string, segments: Segment[]): number[] {
  const counter = draft.skills.flatMap((s) => s.counters ?? []).find((c) => c.id === counterId);
  if (!counter) throw new Error(`카운터 없음: ${counterId}`);
  const lines = draft.skills.flatMap((s) => s.effects).filter((e): e is SupportedLine => e.parse !== 'unsupported');

  const fired: number[] = [];
  let count = 0;
  let active: number | undefined;
  for (const { shots, modifyNo } of segments) {
    if (modifyNo !== active) {
      if (active !== undefined && rule(counter, 'onBurstEnd')) count = 0;
      if (modifyNo !== undefined && rule(counter, 'onBurstStart')) count = 0;
      active = modifyNo;
    }

    let max = counter.max;
    const countOf = new Map<number, number>();
    for (const line of lines) {
      if ('counter' in line.trigger && line.trigger.counter === counterId) countOf.set(line.no, line.trigger.count);
    }
    if (modifyNo !== undefined) {
      const modify = lines.find((l) => l.no === modifyNo)?.effect;
      if (modify?.kind !== 'modify') throw new Error(`${modifyNo}번은 modify가 아님`);
      for (const change of modify.changes) {
        if ('counter' in change) {
          if (change.counter === counterId) max = change.max;
        } else if (change.param === 'trigger.count' && countOf.has(change.no)) {
          countOf.set(change.no, change.set);
        }
      }
    }

    for (let shot = 0; shot < shots; shot++) {
      if (count >= max) count = rule(counter, 'atMax') ? count % max : count;
      count++;
      for (const [no, at] of countOf) if (at === count) fired.push(no);
    }
  }
  return fired;
}
