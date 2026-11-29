// 계정 상태로 MVP 니케 표시 스탯 예측 + 항목별 계산 로그
//
// 사용법 (레포 루트에서):
//   node scripts/print-stats.ts          MVP 10명
//   node scripts/print-stats.ts 422501   특정 캐릭 id만
//
// 블라링크 니케 상세의 HP·공격력·방어력과 비교 (OL은 표시 스탯에 안 들어감)

import { loadAccount } from '../src/data/account.ts';
import { loadCharacter } from '../src/data/character.ts';
import { MVP } from '../src/data/mvp.ts';
import { loadTables } from '../src/data/tables.ts';
import { displayStats, formatStats } from '../src/stats/stats.ts';

const account = loadAccount();
const tables = loadTables();
const ids = process.argv.length > 2 ? process.argv.slice(2).map(Number) : Object.values(MVP);

console.log(`계정 ${account.date} / 싱크로 ${account.synchroLevel}\n`);
for (const id of ids) {
  const n = account.nikkes.get(id);
  if (!n) {
    console.log(`${id}: 미보유\n`);
    continue;
  }
  const g = n.growth;
  const head = `${n.name} — 한돌 ${g.grade} / 코강 ${g.core} / 호감도 ${g.attractive} / 큐브 ${g.cube ? `${g.cube.tid} Lv${g.cube.lv}` : '없음'}`;
  console.log(formatStats(head, displayStats(loadCharacter(id), g, tables)));
  for (const w of n.warnings) console.log(`  ⚠ ${w}`);
  console.log();
}
