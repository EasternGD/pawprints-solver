"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { createSolver } = require("../solver.js"), Game = require("../game.js");
const S = createSolver(), D0 = { charges: 0, earned: 0, progress: 0 };
const q = (id, ev = []) => { const s = Game.replay(Game.STAGES[id - 1], ev, D0); assert.ok(s, "valid events"); return Game.query(s); };
const video2 = Game.query(Game.replay({ ...Game.STAGES[1], pieces: Game.SETS[2][1] }, [], D0));
const pct = (h, x) => Math.round(100 * h.h[x]);
// Chance per cell by counting the full list, independent of the DP.
function brute(query, total) {
  const e = S.enumerate(query, total), h = new Float64Array(49);
  for (let i = 0; i < e.n; i++) for (let j = 0; j < e.T; j++) for (const x of e.pl[e.L[i * e.T + j]]) h[x] += 1 / e.n;
  return { n: e.n, h };
}
const same = query => { const a = S.heat(query), b = brute(query, a.total); assert.equal(a.total, b.n); a.h.forEach((v, x) => assert.ok(Math.abs(v - b.h[x]) < 1e-6, `cell ${x}`)); return a; };

test("layout counts match the independent Python enumeration", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(i => S.heat(q(i)).total), [184, 960, 7442, 74248, 472704]);
  assert.equal(S.heat(video2).total, 1060);
});
test("opening odds match the independent Python enumeration", () => {
  assert.equal(pct(S.heat(video2), 2 * 7 + 2), 52);
  assert.deepEqual([8, 9, 10, 16, 17].map(x => pct(S.heat(q(2)), x)), [25, 43, 40, 59, 39]);
  assert.equal(pct(S.heat(q(3)), 3 * 7 + 2), 81);
  assert.equal(pct(S.heat(q(4)), 2 * 7 + 3), 65);
  assert.deepEqual([0, 1, 8].map(x => pct(S.heat(q(5)), x)), [32, 45, 66]);
});
test("chances equal a full count, with digs and detector marks", () => {
  for (const id of [1, 2, 3, 4]) same(q(id));
  same(q(4, [{ t: "empty", i: 17 }, { t: "found", i: 25, a: 25, b: 34 }, { t: "use", n: 3 }, { t: "mark", i: 26 }, { t: "mark", i: 22 }, { t: "mark", i: 15 }]));
  const m = same(q(2, [{ t: "use", n: 3 }, { t: "mark", i: 8 }, { t: "mark", i: 12 }, { t: "mark", i: 40 }]));
  assert.ok([8, 12, 40].every(x => Math.abs(m.h[x] - 1) < 1e-9), "marked cells are certain");
});
test("a contradiction has no layouts", () => {
  const empties = [17, 23].map(i => ({ t: "empty", i }));
  assert.equal(S.heat(q(1, empties)).total, 0);
});
test("simulated costs match the Python simulation", () => {
  const run = (id, when, n) => { const query = q(id), h = S.heat(query), e = S.enumerate(query, h.total); let t = 0; for (let i = 0; i < n; i++) t += S.simulate(e, h.h, when === Infinity ? [] : [when], Math.random); return t / n; };
  for (const [id, when, want] of [[1, Infinity, 6.455], [2, Infinity, 11.15], [2, 0, 10.5], [2, 1, 10.43], [3, Infinity, 16.4], [3, 2, 15.4]]) {
    const got = run(id, when, 4000);
    assert.ok(Math.abs(got - want) < 0.2, `stage ${id} when ${when}: ${got.toFixed(2)} vs ${want}`);
  }
});
test("advice on stage 5: one use waits, two are split, and both match the Python simulation", () => {
  const query = q(5), h = S.heat(query), ask = c => { const a = S.advisor(query, h, c), t0 = performance.now(); while (!a.step(100) && performance.now() - t0 < 8000); return Game.decide(a.opts, c, 20, () => 0); };
  const one = ask(1), two = ask(2);
  assert.deepEqual([one.kind, one.plan.plan], ["wait", [3]]); assert.ok(Math.abs(one.save * 20 - 37) < 12, `saves ${(one.save * 20).toFixed(0)}`);
  assert.equal(two.plan.plan.length, 2); assert.ok(two.plan.plan[0] < two.plan.plan[1]); assert.ok(two.save > one.save + 0.3, `${two.save.toFixed(2)} vs ${one.save.toFixed(2)}`);
});
test("plans never use more detectors than allowed", () => {
  for (const T of [1, 2, 3, 7]) for (const c of [0, 1, 2, 3]) for (const p of S.plans(T, c)) { assert.ok(p.length <= c); assert.ok(p.every((k, i) => k >= 0 && k < T && (!i || k >= p[i - 1])), JSON.stringify([T, c, p])); }
});
test("marks on a big board stay quick", () => {
  const query = { cell: new Array(49).fill(0), rem: [[1, 2, 2], [1, 3, 2], [2, 2, 2], [2, 3, 1]], marks: [0, 3, 6, 21, 24, 27, 42, 45, 48].slice(0, 7) }, t0 = performance.now();
  const h = S.heat(query), a = S.advisor(query, h, 1), ms = performance.now() - t0;
  assert.ok(h.total > 0); assert.ok(ms < 5000, `${ms.toFixed(0)} ms`);
  if (a) assert.equal(S.enumerate(query, h.total).n, h.total);
});
