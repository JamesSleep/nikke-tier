// 메이드 스쿼드 훈련장 3분 오토 시뮬 (스쿼드 관통)
// 사용: node scripts/sim-maid.ts [--distance N] [--seconds 180] [--log]
//   --distance: 훈련장 거리 (없으면 적정거리 전부 밖)
//   --log: 히트별 로그 전부 출력 (기본은 요약 + 버스트 + 이벤트)
// 전제: 5명 렐릭 베어 Lv15 (동하 2026-11-29), 전격 허수아비, 슬롯 = 측정 6 순서
import { loadAccount } from '../src/data/account.ts';
import { loadCharacter } from '../src/data/character.ts';
import { MVP } from '../src/data/mvp.ts';
import { loadTables } from '../src/data/tables.ts';
import { memberFromAccount, RELIC_BEAR } from '../src/sim/members.ts';
import { simulateSquad } from '../src/sim/squad.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const distance = arg('distance') === undefined ? null : Number(arg('distance'));
const seconds = Number(arg('seconds') ?? 180);

const SLOTS = [MVP.리틀머메이드, MVP.마스트, MVP.앵커, MVP.흑영, MVP.리버렐리오];
const account = loadAccount();
const tables = loadTables();
const members = SLOTS.map((id) => {
  const n = account.nikkes.get(id);
  if (!n) throw new Error(`계정에 ${id} 없음`);
  return memberFromAccount(n, tables, { tid: RELIC_BEAR, lv: 15 });
});

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
console.log(`계정 ${account.date} / 싱크로 ${account.synchroLevel} / 거리 ${distance ?? '적정거리 밖'} / ${seconds}초 / 전격 허수아비\n`);
for (const m of members) {
  const ch = loadCharacter(m.id);
  console.log(`· ${ch.name} (${ch.burst}, ${ch.weapon.type} ${ch.weapon.inputType}) ATK ${fmt(m.displayAtk)} 스킬 ${m.skillLevels.skill1}/${m.skillLevels.skill2}/${m.skillLevels.ulti}`);
  console.log(`    데미지: ${m.mods.map((x) => `${x.source} ${x.pct}%`).join(', ') || '-'}`);
  console.log(`    사이클: ${m.cycle.map((x) => `${x.source} ${x.pct}%`).join(', ') || '-'}`);
}

const r = simulateSquad(members, { seconds, distance, targetDefense: 101, enemyElement: '전격' });

console.log(`\n━━ 총딜 ${fmt(r.total)}`);
for (const [, n] of r.byNikke) {
  const pct = ((n.total / r.total) * 100).toFixed(1);
  console.log(
    `  ${n.name.padEnd(14)} ${fmt(n.total).padStart(14)} (${pct}%)  평타 ${fmt(n.byKind.평타)} / 스킬 ${fmt(n.byKind.스킬)} / 버스트 ${fmt(n.byKind.버스트)}  [${n.shots}발, 재장전 ${n.reloads}회]`,
  );
}
console.log(`\n━━ 풀버스트 ${r.bursts.length}회`);
for (const b of r.bursts) console.log(`  FB${b.fb} ${b.start.toFixed(2)}초  ${b.users.map((id) => loadCharacter(id).name).join(' → ')}`);

console.log('\n━━ 이벤트');
for (const e of r.events) console.log(`  ${e.t.toFixed(2).padStart(6)}  ${e.text}`);

if (process.argv.includes('--log')) {
  console.log('\n━━ 히트 로그');
  for (const h of r.hits) console.log(`  ${h.t.toFixed(3).padStart(7)}  ${loadCharacter(h.who).name.padEnd(14)} ${h.kind} ${h.label.padEnd(20)} ${fmt(h.damage)}`);
}

console.log('\n━━ 가정 (훈련장으로 검증할 것)');
for (const a of r.assumptions) console.log(`  ${a}`);
