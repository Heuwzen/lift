// bun test test/moves.test.js  (needs no content file)
import { test, expect } from 'bun:test';
await import('../logic.js');
const L = globalThis.LiftLogic;
const rev = { id: 'reverse-fly', name: 'Reverse pec deck', choices: ['Reverse pec deck', 'Face pull'], sets: 3, reps: [12, 20], step: 5 };
const face = { id: 'face-pull', name: 'Face pull, rope', sets: 3, reps: [15, 20], step: 2.5 };
const c = { plan: { sessions: { pullA: { ex: [rev] }, pullB: { ex: [face] } } }, logged: [],
  history: { 'reverse-fly': [{ date: '2026-11-24', choice: 'Reverse pec deck', sets: [{ w: 10, r: 15 }] }], 'face-pull': [{ date: '2026-12-04', sets: [{ w: 15, r: 20 }] }] },
  coach: { 'pullA:reverse-fly': { start: 10, reps: 20, choice: 'Reverse pec deck', coach: 'deck line' }, 'pullB:face-pull': { start: 17.5, reps: 15, coach: 'face line' } } };
const locals = [{ date: '2026-12-10', s: 'pullA', ex: { 'reverse-fly': { choice: 'Face pull', sets: [{ w: 17.5, r: 15, done: true }] } } }];
test('a choice shows its own move, from any day of the plan (10 Dec)', () => {
  const k = L.cardFor(c, [], 'pullA', rev, '2026-12-10', 'Face pull');
  expect([k.last.date, k.start, k.coach]).toEqual(['2026-12-04', 17.5, 'face line']);
  expect(L.cardFor(c, [], 'pullA', rev, '2026-12-10', 'Reverse pec deck').start).toBe(10);
});
test('a face pull done on Pull A shows on Pull B, and never under the pec deck', () => {
  expect(L.cardFor(c, locals, 'pullB', face, '2026-12-12').last.date).toBe('2026-12-10');
  expect(L.cardFor(c, locals, 'pullA', rev, '2026-12-17', 'Reverse pec deck').last.date).toBe('2026-11-24');
});
