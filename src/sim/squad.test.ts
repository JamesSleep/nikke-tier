// 스쿼드 시뮬 규칙 테스트 — 계정 원본(raw/, gitignore) 없이 돌도록 입력을 직접 만듦
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCharacter } from '../data/character.ts';
import { MVP } from '../data/mvp.ts';
import { simulateSquad, type MemberInput, type SimOptions } from './squad.ts';

const ALL10 = { skill1: 10, skill2: 10, ulti: 10 };
const member = (id: number, over: Partial<MemberInput> = {}): MemberInput => ({ id, displayAtk: 200_000, skillLevels: ALL10, mods: [], cycle: [], ...over });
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
