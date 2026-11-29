// 메이드 스쿼드 시뮬 — scripts/sim-squad.ts --squad maid 로 옮김 (옵션 같음)
process.argv.push('--squad', 'maid');
await import('./sim-squad.ts');
