// 스킬 변환 초안 검사: ① 원문·수치가 캐릭 JSON과 같은지 ② 버킷 이름 ③ 05 실측과 교차 확인
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { categoryOf } from './category.ts';
import { fireFullCharge } from './counter.ts';
import { CUSTOM_HANDLERS } from './handlers.ts';
import { BUCKET_STATS, CATEGORIES, DAMAGE_BUCKETS } from './schema.ts';
import type { CharacterSkillDraft, LevelValue, Num, SkillDraft, SupportedLine } from './schema.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const drafts: CharacterSkillDraft[] = readdirSync(new URL('../../data/skills-draft/', import.meta.url))
  .filter((f) => f.endsWith('.json'))
  .map((f) => read(`data/skills-draft/${f}`));

const DETAIL = { skill1: 'skill1_detail', skill2: 'skill2_detail', ulti: 'ulti_skill_detail' } as const;

/** 객체 안의 모든 { ref, levels } 찾기 */
function levelValues(node: unknown): LevelValue[] {
  if (node === null || typeof node !== 'object') return [];
  if ('ref' in node && 'levels' in node) return [node as LevelValue];
  return Object.values(node).flatMap(levelValues);
}

for (const draft of drafts) {
  const source = read(`data/characters/${draft.id}.json`);

  test(`${draft.name}: 원문·레벨 수치가 캐릭 JSON과 같음`, () => {
    for (const skill of draft.skills) {
      const detail = source[DETAIL[skill.slot]];
      assert.equal(skill.raw, detail.description_localkey);
      for (const { ref, levels } of levelValues(skill.effects)) {
        assert.equal(levels.length, 10);
        assert.deepEqual(levels, detail.description_value_list[ref - 1].description_value.map(Number));
      }
      for (const e of skill.effects) if (e.parse === 'unsupported') assert.ok(skill.raw.includes(e.raw));
    }
  });

  test(`${draft.name}: 원문의 모든 {description_value}를 효과 줄이 사용함`, () => {
    for (const skill of draft.skills) {
      const inText = new Set([...skill.raw.matchAll(/\{description_value_(\d+)\}/g)].map((m) => Number(m[1])));
      const used = new Set(levelValues(skill.effects).map((v) => v.ref));
      assert.deepEqual([...used].sort(), [...inText].sort(), skill.name);
    }
  });

  test(`${draft.name}: 버킷·항목 이름이 05 목록 안에 있음`, () => {
    for (const e of draft.skills.flatMap((s) => s.effects)) {
      if (e.parse === 'unsupported' || e.effect.kind !== 'buff') continue;
      const stats: readonly string[] | undefined = BUCKET_STATS[e.effect.bucket];
      assert.ok(stats?.includes(e.effect.stat), `${e.no}번: ${e.effect.bucket} / ${e.effect.stat}`);
      assert.equal('appliesTo' in e.effect, e.effect.bucket in DAMAGE_BUCKETS, `${e.no}번: appliesTo는 데미지 버킷에만`);
    }
  });

  test(`${draft.name}: 모든 효과 줄이 4분류 중 하나이고 규칙과 일치`, () => {
    for (const e of draft.skills.flatMap((s) => s.effects)) {
      assert.ok((CATEGORIES as readonly string[]).includes(e.category), `${e.no}번: 분류 없음`);
      if (e.parse === 'unsupported') continue;
      assert.equal(e.category, categoryOf(e.effect, e.target), `${e.no}번`);
    }
  });

  test(`${draft.name}: unsupported 줄은 시뮬 제외이거나 핸들러가 맡음`, () => {
    const handler = draft.handler === undefined ? undefined : CUSTOM_HANDLERS[draft.handler];
    if (draft.handler !== undefined) assert.equal(handler?.characterId, draft.id);
    const handled: number[] = [];
    for (const e of draft.skills.flatMap((s) => s.effects)) {
      if (e.parse !== 'unsupported') continue;
      if (e.excluded) assert.equal(e.category, '딜 무관');
      else if (handler) handled.push(e.no);
      else assert.fail(`${e.no}번: 제외도 핸들러도 아님`);
    }
    assert.deepEqual(handled, handler?.handles ?? []);
  });

  test(`${draft.name}: 줄 번호가 1부터 이어지고 modify·카운터 참조가 실재함`, () => {
    const lines = draft.skills.flatMap((s) => s.effects);
    assert.deepEqual(lines.map((e) => e.no), lines.map((_, i) => i + 1));
    const counters = new Set(draft.skills.flatMap((s) => s.counters ?? []).map((c) => c.id));
    for (const e of lines) {
      if (e.parse === 'unsupported') continue;
      if ('counter' in e.trigger) assert.ok(counters.has(e.trigger.counter));
      if (e.effect.kind !== 'modify') continue;
      for (const change of e.effect.changes) {
        if ('counter' in change) assert.ok(counters.has(change.counter));
        else assert.ok(lines.some((x) => x.no === change.no && x.parse !== 'unsupported'), `${change.no}번 없음`);
      }
    }
  });
}

// ── 흑영 카운터 ──
const draftOf = (id: number) => {
  const found = drafts.find((d) => d.id === id);
  assert.ok(found, `초안 없음: ${id}`);
  return found;
};
const heugyeong = draftOf(422501);

test('흑영 평시 풀 차지 9발 = 3·6·9타 각 1회, 이후 순환', () => {
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 2 }]), []);
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 9 }]), [1, 2, 3]);
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 12 }]), [1, 2, 3, 1]);
});

test('흑영 만개 중 풀 차지 3발 = 1·2·3타 각 1회', () => {
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 1, modifyNo: 6 }]), [1]);
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 3, modifyNo: 6 }]), [1, 2, 3]);
});

// 아래 둘은 훈련장 검산 필요 (docs/05 남은 것)
test('흑영 만개 시작: 카운트 유지, 새 최대치 이상이면 순환', () => {
  // 평시 2발(카운트 2) → 만개 첫 발 = 3타
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 2 }, { shots: 1, modifyNo: 6 }]), [3]);
  // 평시 4발(카운트 4 → 4 % 3 = 1) → 만개 첫 발 = 2타
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 4 }, { shots: 1, modifyNo: 6 }]), [1, 2]);
});

test('흑영 만개 종료: 카운트 유지', () => {
  // 만개 2발(1타·2타, 카운트 2) → 평시 첫 발 = 3회째 = 1번
  assert.deepEqual(fireFullCharge(heugyeong, '파죽', [{ shots: 2, modifyNo: 6 }, { shots: 1 }]), [1, 2, 1]);
});

test('흑영 수라: 장탄 ▲ 다음에 탄환 충전', () => {
  const order = draftOf(422501).skills[1]!.effects.map((e) => (e.parse === 'unsupported' ? undefined : e.order));
  assert.deepEqual(order, [1, 2]);
});

// ── 05 실측 교차 확인 ──
const lv10 = (v: Num) => (typeof v === 'number' ? v : v.levels[9]!);

/** 조건에 맞는 지원 효과 줄이 정확히 1개 */
function line(id: number, slot: SkillDraft['slot'], match: (e: SupportedLine) => boolean): SupportedLine {
  const found = draftOf(id)
    .skills.find((s) => s.slot === slot)!
    .effects.filter((e): e is SupportedLine => e.parse !== 'unsupported' && match(e));
  assert.equal(found.length, 1, `${id} ${slot}: ${found.length}개`);
  return found[0]!;
}

const buffOf = (id: number, slot: SkillDraft['slot'], stat: string, scaleFrom?: '대상' | '시전자') => {
  const e = line(id, slot, (x) => x.effect.kind === 'buff' && x.effect.stat === stat && (!scaleFrom || x.effect.scaleFrom === scaleFrom));
  assert.ok(e.effect.kind === 'buff');
  return e.effect;
};
const buff = (...args: Parameters<typeof buffOf>) => lv10(buffOf(...args).value);

const damages = (id: number, slot: SkillDraft['slot']) =>
  draftOf(id)
    .skills.find((s) => s.slot === slot)!
    .effects.flatMap((e) => (e.parse !== 'unsupported' && e.effect.kind === 'damage' ? [lv10(e.effect.value)] : []));

const HY = 422501, SS = 447201, AN = 301701, CR = 433001, NY = 422301, LM = 451301, MS = 235401, AC = 235501;

test('흑영 Lv10 = 05 측정 1·2', () => {
  assert.deepEqual(damages(HY, 'skill1'), [283.03, 565, 848.03]);
  assert.equal(buff(HY, 'ulti', '공격력'), 115.12);
  assert.equal(buff(HY, 'ulti', '차지 대미지 증가'), 169.63);
  assert.equal((150 * 1.0947 + buff(HY, 'ulti', '차지 대미지 증가')).toFixed(2), '333.84');
});

test('크라운·아니스 Lv10 = 05 측정 2', () => {
  assert.equal(buff(CR, 'ulti', '공격 대미지'), 36.24);
  assert.equal(buff(CR, 'skill1', '공격력', '시전자'), 64.51);
  assert.equal(buff(AN, 'skill2', '공격 대미지'), 34);
  assert.equal(buff(AN, 'skill2', '발사체 폭발 대미지'), 92.03);
  assert.equal(buff(AN, 'skill2', '공격력', '시전자'), 35.01);
});

test('나유타 Lv10 = 05 측정 3', () => {
  assert.equal(buff(NY, 'skill1', '코어 대미지'), 25.15);
  assert.equal(buff(NY, 'skill1', '공격력', '시전자'), 30.16);
  assert.equal(buff(NY, 'ulti', '공격 대미지'), 35.45);
});

test('신살 Lv10 = 05 측정 4·5', () => {
  assert.deepEqual(damages(SS, 'skill1'), [109]);
  assert.equal(lv10((buffOf(SS, 'ulti', '공격력').value)), 120);
  const change = line(SS, 'ulti', (x) => x.effect.kind === 'weaponChange').effect;
  assert.ok(change.kind === 'weaponChange');
  assert.equal(lv10(change.damage), 115);
  const double = line(SS, 'skill2', (x) => x.effect.kind === 'modify').effect;
  assert.ok(double.kind === 'modify');
  assert.deepEqual(double.changes, [{ no: 3, param: 'effect.value', multiply: 2 }]);
});

test('메이드 스쿼드 = 05 측정 6', () => {
  const taken = draftOf(LM).skills[1]!.effects.flatMap((e) =>
    e.parse !== 'unsupported' && e.effect.kind === 'buff' && e.effect.stat === '받는 대미지' ? [lv10(e.effect.value)] : []);
  assert.deepEqual(taken, [5.05, 5.05]);
  assert.equal(buff(LM, 'skill1', '공격 대미지'), 4);
  assert.equal(buff(LM, 'ulti', '공격 대미지'), 10.13);
  assert.equal(buff(MS, 'skill1', '크리티컬 확률'), 20.05);
  assert.equal(buff(MS, 'skill1', '공격력'), 35.02);
  assert.equal(buff(MS, 'skill2', '분배 대미지'), 15.03);
  assert.equal(buff(MS, 'ulti', '크리 대미지'), 40.04);
  assert.equal(buff(MS, 'ulti', '공격 대미지'), 15.04);
  assert.equal(buff(MS, 'ulti', '공격력'), 20.06);
  // 앵커 스킬1은 계정에서 Lv7
  const anchor = buffOf(AC, 'skill1', '분배 대미지').value;
  assert.ok(typeof anchor !== 'number');
  assert.equal(anchor.levels[6], 26.25);
  assert.equal(buff(AC, 'skill2', '공격력'), 35.02);
  assert.equal(buff(AC, 'ulti', '공격력'), 30.09);
});

test('05 측정 2의 (최종 공격력 − DEF) = 806,248', () => {
  assert.equal(buffOf(HY, 'ulti', '공격력').scaleFrom, '대상');
  const atk =
    251_794 * (1 + (buff(HY, 'ulti', '공격력') + 40.91) / 100) + // 40.91 = OL 공격력
    161_738 * (buff(CR, 'skill1', '공격력', '시전자') / 100) +
    163_792 * (buff(AN, 'skill2', '공격력', '시전자') / 100);
  assert.equal(Math.round(atk - 101), 806_248);
});

test('05 측정 5의 공대 185.45%, (최종 공격력 − DEF) 372,884 / 706,311', () => {
  const sum = buff(AN, 'skill2', '공격 대미지') + buff(NY, 'ulti', '공격 대미지') + buff(SS, 'skill2', '공격 대미지');
  assert.equal(sum.toFixed(2), '185.45');
  const ol = 36.14;
  const nayuta = 198_168 * (buff(NY, 'skill1', '공격력', '시전자') / 100);
  const normal = 230_070 * (1 + ol / 100) + nayuta;
  assert.equal(Math.round(normal - 101), 372_884);
  const fullBurst =
    230_070 * (1 + (ol + buff(SS, 'ulti', '공격력')) / 100) + nayuta + 163_792 * (buff(AN, 'skill2', '공격력', '시전자') / 100);
  assert.equal(Math.round(fullBurst - 101), 706_311);
});
