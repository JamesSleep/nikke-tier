// 스쿼드 시뮬 규칙 테스트 — 계정 원본(raw/, gitignore) 없이 돌도록 입력을 직접 만듦
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCharacter } from '../data/character.ts';
import { MVP } from '../data/mvp.ts';
import { simulateSquad, type MemberInput, type SimOptions } from './squad.ts';

const ALL10 = { skill1: 10, skill2: 10, ulti: 10 };
const member = (id: number, over: Partial<MemberInput> = {}): MemberInput => ({ id, displayAtk: 200_000, displayDef: 30_000, skillLevels: ALL10, mods: [], cycle: [], ...over });
const MAID = () => [
  member(MVP.리틀머메이드),
  member(MVP.마스트),
  member(MVP.앵커, { skillLevels: { skill1: 7, skill2: 10, ulti: 10 } }),
  member(MVP.흑영),
  member(MVP.리버렐리오),
];
const OPT: SimOptions = { seconds: 180, distance: null, targetDefense: 101, enemyElement: '전격' };

test('메이드 스쿼드: 오토 버스트 순서 = 측정 6 관찰 (FB1 마스트·흑영 / FB2 앵커·리버 / FB3 마스트·흑영, B1은 매번 세이렌)', () => {
  const r = simulateSquad(MAID(), OPT);
  const order = r.bursts.slice(0, 3).map((b) => b.users);
  assert.deepEqual(order, [
    [MVP.리틀머메이드, MVP.마스트, MVP.흑영],
    [MVP.리틀머메이드, MVP.앵커, MVP.리버렐리오],
    [MVP.리틀머메이드, MVP.마스트, MVP.흑영],
  ]);
});

test('메이드 스쿼드: 취기 1 → 2 → 3, FB3부터 앵커가 1 깎음 → 최대 중첩 종료 없음 → 마스트 기절 없음 (05 측정 6)', () => {
  const r = simulateSquad(MAID(), OPT);
  const drunk = r.events.filter((e) => e.text.includes('취기')).map((e) => e.text.replace(/^.*취기 /, ''));
  assert.deepEqual(drunk.slice(0, 5), ['1중첩', '2중첩', '3중첩', '−1 → 2 (앵커 : 이노센트 메이드)', '3중첩']);
  assert.ok(!r.events.some((e) => e.text.includes('기절')), '기절 이벤트 있음');
});

test('메이드 스쿼드: 버스트 쿨 = 세이렌 20초 − 7.48초 → FB 간격이 12.52초보다 짧을 수 없음', () => {
  const r = simulateSquad(MAID(), OPT);
  for (let i = 1; i < r.bursts.length; i++) assert.ok(r.bursts[i]!.start - r.bursts[i - 1]!.start >= 12.52 - 1e-6);
});

test('히트 합 = 니케별 합 = 총딜, 전격 허수아비면 전원 비우월 (우월 버킷 없음)', () => {
  const r = simulateSquad(MAID(), OPT);
  const sumHits = r.hits.reduce((a, h) => a + h.damage, 0);
  const sumNikke = [...r.byNikke.values()].reduce((a, n) => a + n.total, 0);
  assert.ok(Math.abs(sumHits - r.total) / r.total < 1e-9);
  assert.ok(Math.abs(sumNikke - r.total) / r.total < 1e-9);
  // 우월코드 대미지를 크게 줘도 총딜이 같아야 함
  const sup = MAID().map((m) => ({ ...m, mods: [{ stat: '우월코드 대미지' as const, pct: 500, source: 'test' }] }));
  assert.equal(simulateSquad(sup, OPT).total, r.total);
});

test('흑영 혼자: B1이 없으니 버스트 0회, 발사 간격 A2 = 차지 0.3 + 0.43 = 0.73초, 9발 후 재장전 2초', () => {
  const r = simulateSquad([member(MVP.흑영)], { ...OPT, seconds: 10 });
  assert.equal(r.bursts.length, 0);
  const t = r.hits.filter((h) => h.kind === '평타').map((h) => h.t);
  assert.ok(Math.abs(t[0]! - 0.73) < 1e-9, `첫 발 ${t[0]}`);
  assert.ok(Math.abs(t[1]! - t[0]! - 0.73) < 1e-9);
  assert.ok(Math.abs(t[9]! - t[8]! - (2 + 0.73)) < 1e-9, '재장전 2초 + 1발');
});

test('흑영 혼자: 파죽 3·6·9발째에 스킬 (6타는 단일 대상 3히트), 스킬 히트 수 = 9발당 5', () => {
  const r = simulateSquad([member(MVP.흑영)], { ...OPT, seconds: 30 });
  const shots = r.hits.filter((h) => h.kind === '평타').length;
  const skills = r.hits.filter((h) => h.kind === '스킬').length;
  const full = Math.floor(shots / 9);
  assert.ok(skills >= full * 5 && skills <= full * 5 + 4, `평타 ${shots}발, 스킬 ${skills}히트`);
});

test('사이클 효과: 재장전 속도 ▲면 같은 시간에 발수가 늘고, 100% 넘어도 0초가 안 됨 (÷(1+합), 11-29 실측)', () => {
  const base = simulateSquad([member(MVP.흑영)], { ...OPT, seconds: 60 }).byNikke.get(MVP.흑영)!.shots;
  const fast = simulateSquad([member(MVP.흑영, { cycle: [{ stat: '재장전 속도', pct: 50, source: 't' }] })], { ...OPT, seconds: 60 }).byNikke.get(MVP.흑영)!.shots;
  const over = simulateSquad([member(MVP.흑영, { cycle: [{ stat: '재장전 속도', pct: 150, source: 't' }] })], { ...OPT, seconds: 60 }).byNikke.get(MVP.흑영)!.shots;
  assert.ok(fast > base);
  assert.ok(over >= fast && Number.isFinite(over));
});

test('적정거리: 거리 안이면 해당 무기 평타만 늘어남 (RL은 그대로)', () => {
  const far = simulateSquad(MAID(), { ...OPT, distance: null });
  const sr = simulateSquad(MAID(), { ...OPT, distance: 60 }); // SR 45~100만 안
  const g = (r: typeof far, id: number) => r.byNikke.get(id)!.byKind.평타;
  assert.ok(g(sr, MVP.리버렐리오) > g(far, MVP.리버렐리오));
  assert.equal(g(sr, MVP.앵커), g(far, MVP.앵커));
  assert.equal(g(sr, MVP.리틀머메이드), g(far, MVP.리틀머메이드), 'SMG 15~35 밖');
});

test('전용 핸들러가 필요한 니케(라피 : 레드 후드)는 조용히 넘기지 않고 에러', () => {
  assert.throws(() => simulateSquad([member(MVP.라피레드후드)], OPT), /핸들러/);
  assert.ok(loadCharacter(MVP.라피레드후드));
});

test('코어 명중률: 0%면 평타 코어 보너스 빠짐 (마스트 혼자 평타 = 코어 100%일 때의 100/200), 범위 밖 값은 에러', () => {
  const o = { ...OPT, seconds: 30 };
  const full = simulateSquad([member(MVP.마스트)], o).byNikke.get(MVP.마스트)!.byKind.평타;
  const none = simulateSquad([member(MVP.마스트, { coreHitPct: 0 })], o).byNikke.get(MVP.마스트)!.byKind.평타;
  const half = simulateSquad([member(MVP.마스트, { coreHitPct: 50 })], o).byNikke.get(MVP.마스트)!.byKind.평타;
  assert.ok(none < full && Math.abs(half - (full + none) / 2) / half < 1e-9);
  assert.throws(() => simulateSquad([member(MVP.마스트, { coreHitPct: 120 })], o), /코어 명중률/);
});

test('재장전 시간 = 기본 ÷ (1 + 재장전 속도 합): 흑영 50% → 2 / 1.5초', () => {
  const r = simulateSquad([member(MVP.흑영, { cycle: [{ stat: '재장전 속도', pct: 50, source: 't' }] })], { ...OPT, seconds: 12 });
  const t = r.hits.filter((h) => h.kind === '평타').map((h) => h.t);
  assert.ok(Math.abs(t[9]! - t[8]! - (2 / 1.5 + 0.73)) < 1e-9, `${t[9]! - t[8]!}`);
});

test('점프: 점프 중엔 평타 없음, 착지 후 거리가 바뀌면 적정거리 보너스도 바뀜 (A14)', () => {
  const o = { ...OPT, seconds: 40, distance: 40, jumps: [{ at: 10, seconds: 1.5, distanceAfter: 20 }] };
  const r = simulateSquad([member(MVP.마스트)], o);
  assert.ok(!r.hits.some((h) => h.kind === '평타' && h.t >= 10 && h.t < 11.5), '점프 중 평타 있음');
  const per = (from: number, to: number) => {
    const hs = r.hits.filter((h) => h.kind === '평타' && h.t >= from && h.t < to);
    return hs.reduce((a, h) => a + h.damage, 0) / hs.length;
  };
  // MG 35~55: 40이면 안, 20이면 밖 → 착지 후 한 발 평균이 줄어듦
  assert.ok(per(12, 40) < per(0, 10));
});

test('장탄 반올림: 앵커 6발 × (1 + 27.84%) = 7.67 → 8발 (동하 확인)', () => {
  const r = simulateSquad([member(MVP.앵커, { cycle: [{ stat: '최대 장탄 수', pct: 27.84, source: 'OL' }] })], { ...OPT, seconds: 20 });
  const t = r.hits.filter((h) => h.kind === '평타').map((h) => h.t);
  const gap = t.findIndex((x, i) => i > 0 && x - t[i - 1]! > 2);
  assert.equal(gap, 8, '첫 재장전 전 발수');
});

test('버스트 연출 시간: 0.5초면 FB 시작이 B1 사용 + 1.0초 (B1·B2·B3 → 풀버스트), 3분 FB 횟수 감소', () => {
  const r0 = simulateSquad(MAID(), OPT);
  const r5 = simulateSquad(MAID(), { ...OPT, burstStepSeconds: 0.5 });
  assert.ok(r5.bursts.length < r0.bursts.length);
  assert.ok(Math.abs(r5.bursts[0]!.start - r0.bursts[0]!.start - 1.5) < 0.02, `${r5.bursts[0]!.start} vs ${r0.bursts[0]!.start}`);
});

test('리버 차분한 수심: 흑영 버스트 FB에서도 대상 = 흑영 (시전자 제외), 차지 시간 −1.5 × 12.74% = 0.191초 (A13)', () => {
  const r = simulateSquad(MAID(), OPT);
  const fb1 = r.bursts[0]!;
  assert.ok(fb1.users.includes(MVP.흑영));
  const e = r.events.find((x) => Math.abs(x.t - fb1.start) < 1e-9 && x.text.includes('차지 시간'));
  assert.ok(e, 'FB1 시작에 차지 시간 감소 없음');
  assert.match(e.text, /홍련 : 흑영 차지 시간 −0\.191초 \(리버렐리오\)/);
});

test('리버 버스트 925%는 풀버스트 시작 뒤 (풀버스트 보너스·차분한 수심 160% 적용, A15) — FB 시작 시각과 같고 버스트 사용 시각보다 늦음', () => {
  const r = simulateSquad(MAID(), { ...OPT, burstStepSeconds: 0.5 });
  const fb = r.bursts.find((b) => b.users.includes(MVP.리버렐리오))!;
  const hit = r.hits.find((h) => h.who === MVP.리버렐리오 && h.kind === '버스트')!;
  assert.ok(Math.abs(hit.t - fb.start) < 1e-9, `${hit.t} vs FB ${fb.start}`);
});

// ── 블라인드 1차 스쿼드 메커니즘 (11-29) ──
const BLIND = () => [member(MVP.아니스스타), member(MVP.나유타), member(MVP.크라운), member(MVP.신살), member(MVP.흑영)];

test('아니스 나만의 별: 다른 B1 없으면 전투 시작·FB 종료마다 버스트 쿨 7.48초 ▼ (여러 시점 + 아군 버스트 단계 조건)', () => {
  const r = simulateSquad(BLIND(), { ...OPT, enemyElement: '작열', burstStepSeconds: 0.5 });
  const cd = r.events.filter((e) => e.text.includes('버스트 쿨 7.48초 ▼ (아니스 : 스타)'));
  assert.ok(Math.abs(cd[0]!.t) < 1e-9, '전투 시작');
  const ends = r.events.filter((e) => /^FB\d+ 종료$/.test(e.text)).map((e) => e.t);
  for (const t of ends) assert.ok(cd.some((e) => Math.abs(e.t - t) < 1e-9), `FB 종료 ${t}`);
});

test('B2 쿨이 같으면 슬롯 앞쪽이 매번 버스트 (나유타 2번 슬롯 → 크라운 미사용)', () => {
  const r = simulateSquad(BLIND(), { ...OPT, enemyElement: '작열', burstStepSeconds: 0.5 });
  assert.ok(r.bursts.every((b) => b.users[1] === MVP.나유타));
});

test('나유타 기억 연소: 무기 변경(차지 1.8초) 중 발사 간격 1.8초, 장탄 안 줄어듦, 풀차지 스킬 발동 (A17)', () => {
  const r = simulateSquad(BLIND(), { ...OPT, enemyElement: '작열', burstStepSeconds: 0.5 });
  const ev = r.events.find((e) => e.text.startsWith('나유타 무기 변경'))!;
  const shots = r.hits.filter((h) => h.who === MVP.나유타 && h.kind === '평타' && h.t > ev.t && h.t <= ev.t + 10).map((h) => h.t);
  assert.ok(shots.length >= 4 && shots.length <= 6, `${shots.length}발`);
  for (let i = 1; i < shots.length; i++) assert.ok(Math.abs(shots[i]! - shots[i - 1]! - 1.8) < 0.02, `간격 ${shots[i]! - shots[i - 1]!}`);
  const skills = r.hits.filter((h) => h.who === MVP.나유타 && h.kind === '스킬' && h.t > ev.t && h.t <= ev.t + 10);
  assert.equal(skills.length, shots.length * 2, '풀차지마다 150% + 380.46%');
});

test('아니스 슈팅 스타: 버스트 후 10초 동안 0.25초마다 = 40히트', () => {
  const r = simulateSquad(BLIND(), { ...OPT, enemyElement: '작열', burstStepSeconds: 0.5, seconds: 30 });
  const first = r.bursts[0]!;
  const n = r.hits.filter((h) => h.who === MVP.아니스스타 && h.kind === '버스트' && h.t > first.start - 2 && h.t < first.start + 12).length;
  assert.equal(n, 40);
});

test('블라인드 스쿼드: B3 신살·흑영 교대', () => {
  const r = simulateSquad(BLIND(), { ...OPT, enemyElement: '작열', burstStepSeconds: 0.5, seconds: 40 });
  assert.ok(r.bursts.length >= 2);
  const users = r.bursts.map((b) => b.users);
  assert.ok(users[0]!.includes(MVP.신살) !== users[1]!.includes(MVP.신살), 'B3 교대');
});

test('크라운 릴렉스: 43발마다 1중첩, 20중첩이면 해제 + 회복 → 회복 효과 적용 공대 (A18)', () => {
  // 크라운 혼자: 860발 쏘면 회복 1번
  const r = simulateSquad([member(MVP.크라운)], { ...OPT, seconds: 60 });
  const shots = r.byNikke.get(MVP.크라운)!.shots;
  assert.ok(shots > 860, `${shots}발`);
  const per = (from: number, to: number) => {
    const hs = r.hits.filter((h) => h.kind === '평타' && h.t >= from && h.t < to);
    return hs.reduce((a, h) => a + h.damage, 0) / hs.length;
  };
  const t860 = r.hits.filter((h) => h.kind === '평타')[859]!.t;
  assert.ok(per(t860 + 0.1, t860 + 6) > per(t860 - 6, t860 - 0.1) * 1.15, '회복 후 공대 20.99% 없음');
});

test('장탄 줄별 반올림: 아니스 6 + 반올림(6×40.17%) + 반올림(6×52.5%) = 11발 (합계 반올림이면 12, 동하 실측 11)', () => {
  const ol = [40.17, 52.5].map((pct) => ({ stat: '최대 장탄 수' as const, pct, source: 'OL' }));
  const r = simulateSquad([member(MVP.아니스스타, { cycle: ol })], { ...OPT, seconds: 30 });
  const t = r.hits.filter((h) => h.kind === '평타').map((h) => h.t);
  assert.equal(t.findIndex((x, i) => i > 0 && x - t[i - 1]! > 1.5), 11);
});

test('버스트 2단계 대기 시간 초과 → 체인 리셋 (A19): 아니스 혼자면 버스트를 여러 번, 없으면 1번', () => {
  const once = simulateSquad([member(MVP.아니스스타)], { ...OPT, burstStepSeconds: 0.5 });
  const again = simulateSquad([member(MVP.아니스스타)], { ...OPT, burstStepSeconds: 0.5, burstStageTimeoutSeconds: 8 });
  const n = (r: typeof once) => r.hits.filter((h) => h.kind === '버스트').length / 40;
  assert.equal(n(once), 1);
  assert.ok(n(again) >= 5, `${n(again)}회`);
  // 1단계는 리셋 없음: 마스트 혼자 취기 1중첩만
  const mast = simulateSquad([member(MVP.마스트)], { ...OPT, burstStageTimeoutSeconds: 8 });
  assert.equal(mast.events.filter((e) => e.text.includes('취기')).length, 1);
});
