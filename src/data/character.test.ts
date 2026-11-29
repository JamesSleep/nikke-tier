// 캐릭 로더 검사: ① 207명 전부 읽힘 ② 값이 docs/04·05 기록과 같음 ③ 깨진 데이터는 에러
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ELEMENTS, SUPERIOR_TO, levelStat, loadCharacter, loadIndex, parseCharacter } from './character.ts';
import { MVP } from './mvp.ts';

const rawJson = (id: number) => JSON.parse(readFileSync(new URL(`../../data/characters/${id}.json`, import.meta.url), 'utf8'));

// ── ① 전체 ──

test('index.json 207명 전원 로드, index 값과 상세 값이 같음', () => {
  const index = loadIndex();
  assert.equal(index.length, 207);
  for (const e of index) {
    const ch = loadCharacter(e.id);
    assert.deepEqual([ch.name, ch.burst, ch.weapon.type, ch.element], [e.name, e.burst, e.weapon, e.element], `${e.id}`);
  }
});

test('MVP 10명이 index에 있고 이름이 맞음', () => {
  const names = new Map(loadIndex().map((e) => [e.id, e.name]));
  assert.deepEqual(
    Object.values(MVP).map((id) => names.get(id)),
    ['홍련 : 흑영', '홍련 : 신살', '아니스 : 스타', '크라운', '나유타', '리틀 머메이드', '마스트 : 로망틱 메이드', '앵커 : 이노센트 메이드', '리버렐리오', '라피 : 레드 후드'],
  );
});

test('우월 관계 = JSON weak_element_id와 설명문 둘 다와 일치', () => {
  // weak_element_id = 자기가 약한 코드의 id → "A가 B에게 우월" ⇔ B.weak_element_id = A.id
  const byName = new Map<string, { id: number; weak: number; desc: string }>();
  for (const { id } of loadIndex()) {
    for (const e of rawJson(id).element_details) byName.set(e.element, { id: e.id, weak: e.weak_element_id, desc: e.element_desc_localekey });
  }
  assert.equal(byName.size, 5);
  for (const [en, ko] of Object.entries(ELEMENTS)) {
    const me = byName.get(en)!;
    const victimEn = [...byName].find(([, v]) => v.weak === me.id)![0] as keyof typeof ELEMENTS;
    assert.equal(SUPERIOR_TO[ko], ELEMENTS[victimEn], `${ko}`);
    assert.ok(me.desc.startsWith(`${SUPERIOR_TO[ko]} 코드가 내장된 적에게`), me.desc);
  }
});

// ── ② MVP 값 = docs 기록 ──

test('흑영 무기 = 05 측정 1 (57.29% / 차지 0.3초 / 풀차지 150% / 코어 200% / 장탄 9 / UP)', () => {
  const w = loadCharacter(MVP.흑영).weapon;
  assert.deepEqual(
    [w.type, w.damagePct, w.chargeSeconds, w.fullChargePct, w.coreDamagePct, w.maxAmmo, w.inputType, w.optimalRange],
    ['RL', 57.29, 0.3, 150, 200, 9, 'UP', null],
  );
  // 05 버스트 게이지: target 25,000 × 풀차지 150%
  assert.deepEqual([w.burstEnergy.targetPerShot, w.burstEnergy.fullChargePct], [25_000, 150]);
});

test('신살 무기 = 05 측정 4 (AR 107.57%, 적정거리 25~45, 차지 없음)', () => {
  const w = loadCharacter(MVP.신살).weapon;
  assert.deepEqual([w.type, w.damagePct, w.chargeSeconds, w.fullChargePct, w.optimalRange], ['AR', 107.57, 0, 100, { min: 25, max: 45 }]);
});

test('적정거리 = 05 (SMG 15~35 / AR 25~45 / MG 35~55 / RL 없음)', () => {
  const range = (id: number) => loadCharacter(id).weapon.optimalRange;
  assert.deepEqual(range(MVP.나유타), { min: 15, max: 35 });
  assert.deepEqual(range(MVP.리틀머메이드), { min: 15, max: 35 });
  assert.deepEqual(range(MVP.신살), { min: 25, max: 45 });
  assert.deepEqual(range(MVP.크라운), { min: 35, max: 55 });
  assert.deepEqual(range(MVP.마스트), { min: 35, max: 55 });
  assert.equal(range(MVP.흑영), null);
  assert.equal(range(MVP.앵커), null);
  assert.equal(range(MVP.아니스스타), null);
});

test('버스트 쿨 = 05 (아니스·크라운·나유타·세이렌 20초, 흑영·마스트·앵커·리버 40초)', () => {
  const cool = (id: number) => loadCharacter(id).burstCooldownSeconds;
  for (const id of [MVP.아니스스타, MVP.크라운, MVP.나유타, MVP.리틀머메이드]) assert.equal(cool(id), 20, `${id}`);
  for (const id of [MVP.흑영, MVP.마스트, MVP.앵커, MVP.리버렐리오]) assert.equal(cool(id), 40, `${id}`);
});

test('무기 동작 = 05 (흑영 UP / 아니스·리버 DOWN_Charge / AR·MG·SMG DOWN)', () => {
  const input = (id: number) => loadCharacter(id).weapon.inputType;
  assert.equal(input(MVP.흑영), 'UP');
  assert.equal(input(MVP.아니스스타), 'DOWN_Charge');
  assert.equal(input(MVP.리버렐리오), 'DOWN_Charge');
  for (const id of [MVP.신살, MVP.크라운, MVP.마스트, MVP.나유타, MVP.리틀머메이드]) assert.equal(input(id), 'DOWN', `${id}`);
});

test('기본 크리 = 확률 15% / 배율 150% (207명 공통, 05 크리 = 50% + …)', () => {
  for (const { id } of loadIndex()) {
    const ch = loadCharacter(id);
    assert.deepEqual([ch.critRatePct, ch.critDamagePct], [15, 150], `${id}`);
  }
});

test('흑영(풍압) → 철갑에 우월, 신살(작열) → 풍압에 우월', () => {
  assert.deepEqual([loadCharacter(MVP.흑영).element, loadCharacter(MVP.흑영).superiorTo], ['풍압', '철갑']);
  assert.deepEqual([loadCharacter(MVP.신살).element, loadCharacter(MVP.신살).superiorTo], ['작열', '풍압']);
});

test('04: HP·ATK 레벨 스탯은 등급×클래스 공통, DEF는 캐릭마다 다름', () => {
  const [lapi, sinsal, anis, crown] = [MVP.라피레드후드, MVP.신살, MVP.아니스스타, MVP.크라운].map(loadCharacter) as [
    ReturnType<typeof loadCharacter>, ReturnType<typeof loadCharacter>, ReturnType<typeof loadCharacter>, ReturnType<typeof loadCharacter>,
  ];
  assert.deepEqual(lapi.levelStats.hp, sinsal.levelStats.hp);
  assert.deepEqual(lapi.levelStats.atk, sinsal.levelStats.atk);
  assert.deepEqual(anis.levelStats.hp, crown.levelStats.hp);
  assert.deepEqual(anis.levelStats.atk, crown.levelStats.atk);
  assert.equal(levelStat(lapi, 1).def, 75);
  assert.equal(levelStat(sinsal, 1).def, 90);
});

test('04: 한돌 2% + 고정 (SSR HP 3000 / ATK 20 / DEF 100)', () => {
  const e = loadCharacter(MVP.흑영).statEnhance;
  assert.deepEqual([e.gradeRatioPct, e.grade], [2, { hp: 3000, atk: 20, def: 100 }]);
});

test('오버스펙 판별 (04): 흑영 O, 마스트·앵커 X', () => {
  assert.equal(loadCharacter(MVP.흑영).isOverspec, true);
  assert.equal(loadCharacter(MVP.마스트).isOverspec, false);
  assert.equal(loadCharacter(MVP.앵커).isOverspec, false);
});

// ── ③ 깨진 데이터 ──

const heugyeong = () => structuredClone(rawJson(MVP.흑영));

test('필드가 없으면 캐릭 id와 필드 이름을 담은 에러', () => {
  const json = heugyeong();
  delete json.shot_detail.damage;
  assert.throws(() => parseCharacter(json), /422501\)\.shot_detail\.damage: 숫자가 아님/);
});

test('모르는 값이면 에러 (새 무기·버스트 종류가 생기면 여기서 걸림)', () => {
  const json = heugyeong();
  json.shot_detail.weapon_type = 'BOW';
  assert.throws(() => parseCharacter(json), /weapon_type: 모르는 값 "BOW"/);
  const json2 = heugyeong();
  json2.use_burst_skill = 'Step4';
  assert.throws(() => parseCharacter(json2), /use_burst_skill: 모르는 값/);
});

test('레벨 스탯 표 길이가 1400이 아니거나 빈 값이 섞이면 에러', () => {
  const json = heugyeong();
  json.character_level_attack_list.pop();
  assert.throws(() => parseCharacter(json), /character_level_attack_list: 길이 1399/);
  const json2 = heugyeong();
  json2.character_level_hp_list[10] = null;
  assert.throws(() => parseCharacter(json2), /character_level_hp_list\[10\]: 양의 정수가 아님/);
});

test('적정거리 min > max면 에러', () => {
  const json = heugyeong();
  json.bonusrange_min = 50;
  json.bonusrange_max = 10;
  assert.throws(() => parseCharacter(json), /적정거리 min 50 > max 10/);
});

test('레벨 범위 밖이면 에러', () => {
  const ch = loadCharacter(MVP.흑영);
  assert.throws(() => levelStat(ch, 0));
  assert.throws(() => levelStat(ch, 1401));
  assert.throws(() => levelStat(ch, 1.5));
  assert.deepEqual(levelStat(ch, 1), { hp: 13_500, atk: 600, def: 88 });
});

test('없는 캐릭 id면 파일 이름을 담은 에러', () => {
  assert.throws(() => loadCharacter(999999), /data\/characters\/999999\.json 없음/);
});
