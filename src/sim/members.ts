// 계정 데이터(raw/account) → 시뮬 입력 (MemberInput)
//
// - 표시 공격력: src/stats (C2, 블라링크 ±1). 큐브는 계정 값 대신 지정 가능 (동하가 측정 전에 바꿔 끼운 경우)
// - OL·큐브 스킬·소장품 1번 스킬 → 데미지 Mod / 사이클 효과
// - 큐브·소장품 스킬 이름을 모르면 에러 (조용히 빼지 않음)

import type { AccountNikke } from '../data/account.ts';
import { loadCharacter } from '../data/character.ts';
import type { Tables } from '../data/tables.ts';
import type { Mod } from '../damage/formula.ts';
import { displayStats } from '../stats/stats.ts';
import type { MemberInput } from './squad.ts';

/** 렐릭 베어 큐브 */
export const RELIC_BEAR = 1000303;

/** 소장품 레벨 → 스킬 레벨 (05: Lv15 = 스킬 4레벨). 다른 레벨은 아직 표 없음 */
const COLLECTION_SKILL_LEVEL: Record<number, number> = { 15: 4 };

export function memberFromAccount(n: AccountNikke, t: Tables, cube: { tid: number; lv: number } | null = n.growth.cube): MemberInput {
  const ch = loadCharacter(n.id);
  const growth = { ...n.growth, cube };
  const stats = displayStats(ch, growth, t);
  const mods: Mod[] = [];
  const cycle: MemberInput['cycle'] = [];

  // OL
  const ol = n.ol;
  if (ol.우월코드) mods.push({ stat: '우월코드 대미지', pct: ol.우월코드, source: 'OL 우월코드' });
  if (ol.공격력) mods.push({ stat: '공격력', scaleFrom: '대상', pct: ol.공격력, source: 'OL 공격력' });
  if (ol['크리 대미지']) mods.push({ stat: '크리 대미지', pct: ol['크리 대미지'], source: 'OL 크리 대미지' });
  if (ol['크리 확률']) mods.push({ stat: '크리티컬 확률', pct: ol['크리 확률'], source: 'OL 크리 확률' });
  if (ol['차지 대미지']) mods.push({ stat: '차지 대미지 증가', pct: ol['차지 대미지'], source: 'OL 차지 대미지 (A12)' });
  if (ol['차지 속도']) cycle.push({ stat: '차지 속도', pct: ol['차지 속도'], source: 'OL 차지 속도' });
  // 최대 장탄은 줄마다 따로 반올림 (squad.ts A5) → 줄별로 넣음
  for (const v of n.olValues['최대 장탄'] ?? []) cycle.push({ stat: '최대 장탄 수', pct: v, source: 'OL 최대 장탄' });
  // 방어력·명중률: 딜 무관 / 명중(보류)

  // 큐브 스킬
  if (cube) {
    const row = t.cube[cube.tid];
    if (!row) throw new Error(`${ch.name}: 큐브 ${cube.tid} 테이블에 없음`);
    row.skills.forEach((sk, i) => {
      const slv = row.skillLevels[i]?.[cube.lv - 1] ?? 0;
      if (slv === 0) return;
      const v = sk.values[0]?.[slv - 1];
      if (v === undefined) throw new Error(`${ch.name}: 큐브 ${sk.name} ${slv}레벨 값 없음`);
      const src = `${row.name} Lv${cube.lv} ${sk.name} ${slv}레벨`;
      if (sk.text.includes('재장전 속도')) cycle.push({ stat: '재장전 속도', pct: v, source: src });
      else if (sk.text.includes('우월 코드')) mods.push({ stat: '우월코드 대미지', pct: v, source: src });
      else throw new Error(`${ch.name}: 큐브 스킬 "${sk.name}" 해석 규칙 없음`);
    });
  }

  // 소장품 1번 스킬
  if (n.growth.collection) {
    const c = n.growth.collection;
    const row = t.collection[c.tid];
    if (!row) throw new Error(`${ch.name}: 소장품 ${c.tid} 테이블에 없음`);
    const slv = COLLECTION_SKILL_LEVEL[c.lv];
    if (slv === undefined) throw new Error(`${ch.name}: 소장품 Lv${c.lv} → 스킬 레벨 표 없음 (Lv15만 확인)`);
    const sk = row.skills[0]!;
    const v = sk.values[0]?.[slv - 1];
    if (v === undefined) throw new Error(`${ch.name}: 소장품 ${row.name} 스킬 ${slv}레벨 값 없음`);
    const src = `소장품 Lv${c.lv} ${sk.name}`;
    if (sk.text.includes('코어 대미지')) mods.push({ stat: '코어 대미지', pct: v, source: src });
    else if (sk.text.includes('차지 대미지')) mods.push({ stat: '차지 대미지 배율', pct: v, source: src });
    else if (sk.text.includes('일반 공격 대미지')) mods.push({ stat: '일반 공격 대미지 배율', pct: v, source: `${src} (A11)` });
    else if (sk.text.includes('최대 장탄 수')) cycle.push({ stat: '최대 장탄 수', pct: v, source: src });
    else throw new Error(`${ch.name}: 소장품 스킬 "${sk.text.slice(0, 30)}" 해석 규칙 없음`);
  }

  return { id: n.id, displayAtk: stats.total.atk, displayDef: stats.total.def, skillLevels: n.skillLevels, mods, cycle };
}
