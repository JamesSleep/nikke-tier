// 05 측정 히트별 데미지 계산 로그 (동하 검토용)
// 사용: node scripts/print-damage.ts [측정번호…]   (없으면 1~6 전부)
import { contextFor, hitSpecFor } from '../src/damage/fixture.ts';
import { computeDamage, formatLog } from '../src/damage/formula.ts';
import { MEASUREMENTS } from '../src/fixtures/measurements.ts';

const want = process.argv.slice(2).map(Number);
let worst = 0;

for (const m of MEASUREMENTS) {
  if (want.length && !want.includes(m.no)) continue;
  console.log(`\n━━ 측정 ${m.no}: ${m.title}`);
  for (const phase of m.phases) {
    console.log(`\n── ${phase.label}${phase.fullBurst ? ' [풀버스트]' : ''}`);
    for (const h of phase.hits) {
      const r = computeDamage(contextFor(m, phase, h), hitSpecFor(h));
      const diff = (r.damage / h.measured - 1) * 100;
      worst = Math.max(worst, Math.abs(diff));
      console.log(`\n▶ ${h.label}: 계산 ${Math.round(r.damage).toLocaleString()} / 실측 ${h.measured.toLocaleString()} (${diff >= 0 ? '+' : ''}${diff.toFixed(4)}%)`);
      for (const line of formatLog(r)) console.log(line);
    }
  }
}
console.log(`\n최대 오차 ${worst.toFixed(4)}% (기준 ±0.01%)`);
