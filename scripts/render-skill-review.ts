// 스킬 초안 JSON → 검토용 문서
//
// 사용법 (레포 루트에서):
//   node scripts/render-skill-review.ts
//
// 입력:  data/skills-draft/{캐릭id}.json
// 출력:  data/skills-draft/REVIEW.md  (자동 생성, 손으로 고치지 않음)

import { readFileSync, writeFileSync } from 'node:fs';
import { CATEGORIES } from '../src/skills/schema.ts';
import type { CharacterSkillDraft, Condition, Effect, EffectLine, Num, Target, Trigger } from '../src/skills/schema.ts';

const ORDER = [422501, 447201, 301701, 433001, 422301, 451301, 235401, 235501, 426201, 201601];
const DIR = 'data/skills-draft';

const n = (v: Num) => (typeof v === 'number' ? v : v.levels[9]!);

function trigger(t: Trigger): string {
  switch (t.on) {
    case '일반 공격 횟수': return `일반 ${t.kind} ${n(t.count)}회`;
    case '풀 차지 공격': return 'counter' in t ? `풀 차지, ${t.counter} ${t.count}회째` : '풀 차지 공격';
    case '풀 차지 공격 명중': return t.core ? '풀 차지 코어 명중' : t.on;
    case '버스트 단계 진입': return `버스트 ${t.step}단계 진입`;
    case '주기': return `${n(t.seconds)}초마다`;
    case '아군 소비 탄 합': return `아군 소비 탄 ${n(t.shots)}발마다`;
    case '효과 적용': return `${t.name} 적용 시`;
    case '여러 시점': return t.of.map(trigger).join(' / ');
    default: return t.on;
  }
}

function condition(c: Condition): string {
  switch (c.if) {
    case '자신 상태': return `${c.name} ${c.has ? '상태' : '아님'}`;
    case '자신 상태 최대 중첩': return `${c.name} 최대 중첩`;
    case '자신 상태 중첩 이상': return `${c.name} ${n(c.stacks)}중첩 이상`;
    case '아군 버스트 단계': return `${c.excludeSelf ? '자신 제외 ' : ''}Step ${n(c.step)} 아군 ${c.exists ? '있음' : '없음'}`;
    case '사용 횟수 이상': return `${c.count}번째 발동부터`;
    case '대상이 타겟': return c.is ? '대상이 타겟' : '대상이 타겟 아님';
    case '대상 상태': return `대상이 ${c.name} 상태`;
    case '버스트를 이 단계로 사용': return `Step ${c.step}로 사용`;
    default: return c.if;
  }
}

function target(t: Target): string {
  if (t.scope === '자신') return '자신';
  const count = t.count === undefined ? '' : ` ${n(t.count)}기`;
  return `${t.scope}(${t.select})${count}`;
}

function effect(e: Effect): string {
  switch (e.kind) {
    case 'buff': {
      const from = e.scaleFrom === '시전자' ? '시전자 기준 ' : '';
      const stacks = e.perStackOf ? ` × ${e.perStackOf} 중첩` : '';
      const where = 'appliesTo' in e ? ` → ${e.appliesTo.join('·')}` : '';
      return `${from}${e.stat} ${n(e.value)}%${stacks} ${e.down ? '▼' : '▲'} \`${e.bucket}\`${where}`;
    }
    case 'damage': {
      const extra = [
        e.distributed ? '분배' : '',
        e.sequentialHits === undefined ? '' : `${n(e.sequentialHits)}히트`,
        e.everySeconds ? `${e.everySeconds}초 간격` : '',
        e.singleTargetHits ? `단일 대상 ${e.singleTargetHits.hits}분할` : '',
        e.projectile === 'unknown' ? '발사체 여부 모름' : e.projectile ? '발사체' : '',
      ].filter(Boolean).join(', ');
      return `대미지 ${n(e.value)}%${extra ? ` (${extra})` : ''}`;
    }
    case 'instant':
      if (e.stat === '상태 해제') return `${e.name} 해제`;
      return `${e.stat} ${n(e.value)}${e.unit}${'everySeconds' in e && e.everySeconds ? ` (${e.everySeconds}초마다)` : ''}`;
    case 'status': return e.name;
    case 'weaponChange':
      return `무기 변경: 계수 ${n(e.damage)}%${e.chargeSeconds ? `, 차지 ${e.chargeSeconds}초` : ''}${e.fullChargeDamage ? `, 풀차지 ${e.fullChargeDamage}%` : ''}`;
    case 'fixChargeTime': return `차지 시간 ${n(e.seconds)}초 고정`;
    case 'burstStep': return `버스트 ${e.mode === '재진입' ? '재진입 ' : ''}${n(e.step)}단계로 변경`;
    case 'modify':
      return '덮어쓰기: ' + e.changes
        .map((c) => ('counter' in c ? `${c.counter} 최대 ${c.max}` : c.param === 'trigger.count' ? `${c.no}번 → ${c.set}회째` : `${c.no}번 계수 ×${c.multiply}`))
        .join(', ');
  }
}

const plain = (s: string) => s.replace(/<\/?(color|word_group)[^>]*>/g, '').replace(/\n/g, ' ');

function line(e: EffectLine): string {
  if (e.parse === 'unsupported') {
    const filled = plain(e.raw).replace(/\{description_value_(\d+)\}/g, (m, ref: string) => String(e.refs.find((r) => r.ref === Number(ref))?.levels[9] ?? m));
    const sim = e.excluded ? '시뮬 제외' : '핸들러 (미구현)';
    return `${e.no}. 〔${e.category}〕 **[unsupported · ${sim}]** ${filled}${e.note ? ` — ${e.note}` : ''}`;
  }
  const when = [trigger(e.trigger), ...(e.conditions ?? []).map(condition)].join(' & ');
  const tail = [
    e.duration === undefined ? '' : e.duration === '지속' ? '지속' : `${n(e.duration.seconds)}초`,
    e.stack ? `최대 ${n(e.stack.max)}중첩` : '',
    e.state ? `상태 "${e.state.name}"${e.state.harmful ? '(해로움)' : ''}` : '',
    e.order ? `순서 ${e.order}` : '',
    e.maxActivations === undefined ? '' : `전투 중 ${n(e.maxActivations)}회`,
    e.unremovable ? '해제 불가' : '',
  ].filter(Boolean).join(', ');
  const mark = e.parse === 'manual' ? '**[manual]** ' : '';
  return `${e.no}. 〔${e.category}〕 ${mark}${when} → ${target(e.target)}: ${effect(e.effect)}${tail ? ` [${tail}]` : ''}${e.note ? ` — ${e.note}` : ''}`;
}

const SLOT = { skill1: '스킬1', skill2: '스킬2', ulti: '버스트' };
const out = ['# 스킬 변환 검토 (자동 생성)', '', '수치는 Lv10. 레벨 1~10 배열은 같은 폴더의 JSON. 표시 없는 줄 = pattern.'];
const totals = { pattern: 0, manual: 0, unsupported: 0 };
const rows: string[] = [];
const categories = new Map<string, number>(CATEGORIES.map((c) => [c, 0]));

for (const id of ORDER) {
  const d = JSON.parse(readFileSync(`${DIR}/${id}.json`, 'utf8')) as CharacterSkillDraft;
  const count = { pattern: 0, manual: 0, unsupported: 0 };
  out.push('', `## ${d.name} (${id})`);
  for (const skill of d.skills) {
    out.push('', `**${SLOT[skill.slot]} · ${skill.name}**${skill.cooltimeSeconds ? ` (쿨 ${skill.cooltimeSeconds}초)` : ''}`);
    for (const c of skill.counters ?? []) {
      out.push(`카운터 "${c.id}": ${c.on}, 최대 ${c.max}, 리셋(최대치 ${c.reset.atMax} / 버스트 시작 ${c.reset.onBurstStart} / 종료 ${c.reset.onBurstEnd})${c.note ? ` — ${c.note}` : ''}`);
    }
    out.push('', ...skill.effects.map(line));
    for (const e of skill.effects) {
      count[e.parse]++;
      totals[e.parse]++;
      categories.set(e.category, categories.get(e.category)! + 1);
    }
  }
  rows.push(`| ${d.name} | ${count.pattern + count.manual + count.unsupported} | ${count.pattern} | ${count.manual} | ${count.unsupported} |`);
}

const total = totals.pattern + totals.manual + totals.unsupported;
const pct = (x: number) => `${x} (${((x / total) * 100).toFixed(1)}%)`;
out.push('', '## 요약', '', '| 니케 | 줄 | pattern | manual | unsupported |', '|---|---|---|---|---|', ...rows,
  `| **합계** | **${total}** | **${pct(totals.pattern)}** | **${pct(totals.manual)}** | **${pct(totals.unsupported)}** |`,
  '', '| 분류 | 줄 |', '|---|---|', ...[...categories].map(([c, x]) => `| ${c} | ${x} |`));

writeFileSync(`${DIR}/REVIEW.md`, out.join('\n') + '\n');
console.log(`${DIR}/REVIEW.md: ${total}줄`, totals);
