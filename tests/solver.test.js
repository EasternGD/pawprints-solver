"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { createSolver } = require("../solver.js"), Game = require("../game.js");
const S = createSolver(), D0 = { charges: 0, earned: 0, progress: 0 };
const q = (id, ev = []) => { const s = Game.replay(Game.STAGES[id - 1], ev, D0); assert.ok(s, "valid events"); return Game.query(s); };
const video3 = Game.query(Game.replay({ ...Game.STAGES[2], pieces: Game.SETS[3][1] }, [], D0));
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
  assert.deepEqual([1, 2, 3, 4, 5].map(i => S.heat(q(i)).total), [184, 960, 5388, 74248, 472704]);
  assert.equal(S.heat(video2).total, 1060); assert.equal(S.heat(video3).total, 7442);
});
test("opening odds match the independent Python enumeration", () => {
  assert.equal(pct(S.heat(video2), 2 * 7 + 2), 52);
  assert.deepEqual([8, 9, 10, 16, 17].map(x => pct(S.heat(q(2)), x)), [25, 43, 40, 59, 39]);
  assert.equal(pct(S.heat(video3), 3 * 7 + 2), 81);
  assert.deepEqual([9, 16, 23, 24, 35].map(x => pct(S.heat(q(3)), x)), [36, 42, 71, 70, 47]);
  assert.equal(pct(S.heat(q(4)), 2 * 7 + 3), 65);
  const other4 = S.heat(Game.query(Game.replay({ ...Game.STAGES[3], pieces: Game.SETS[4][1] }, [], D0)));
  assert.equal(other4.total, 1444); assert.deepEqual([3, 15, 17, 21, 29, 31, 38].map(x => pct(other4, x)), [4, 20, 70, 34, 75, 57, 44]);
  const other6 = S.heat(Game.query(Game.replay({ ...Game.STAGES[5], pieces: Game.SETS[6][1] }, [], D0)));
  const other11 = S.heat(Game.query(Game.replay({ ...Game.STAGES[10], pieces: Game.SETS[11][1] }, [], D0)));
  assert.equal(other11.total, 159176); assert.deepEqual([0, 1, 8, 10, 16, 17, 24].map(x => pct(other11, x)), [31, 24, 64, 50, 64, 62, 72]);
  const other9 = S.heat(Game.query(Game.replay({ ...Game.STAGES[8], pieces: Game.SETS[9][1] }, [], D0)));
  assert.equal(other9.total, 33876); assert.deepEqual([3, 9, 10, 16, 23, 24, 36].map(x => pct(other9, x)), [53, 60, 72, 72, 61, 69, 40]);
  const other7 = S.heat(Game.query(Game.replay({ ...Game.STAGES[6], pieces: Game.SETS[7][1] }, [], D0)));
  assert.equal(other7.total, 13798); assert.deepEqual([0, 8, 16, 24, 25, 32].map(x => pct(other7, x)), [36, 59, 57, 59, 56, 57]);
  assert.equal(other6.total, 28260); assert.deepEqual([2, 3, 9, 10, 16, 17, 24].map(x => pct(other6, x)), [31, 51, 44, 72, 52, 60, 58]);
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
test("simulated costs match an independent simulation", () => {
  const run = (id, when, n) => { const query = id === 3 ? video3 : q(id), h = S.heat(query), e = S.enumerate(query, h.total); let t = 0; for (let i = 0; i < n; i++) t += S.simulate(e, h.h, when === Infinity ? [] : [when], Math.random); return t / n; };
  for (const [id, when, want] of [[1, Infinity, 6.41], [2, Infinity, 11.32], [2, 0, 10.70], [2, 1, 10.50], [3, Infinity, 16.40], [3, 0, 16.14], [3, 1, 15.82], [3, 2, 15.41]]) {
    const got = run(id, when, 4000);
    assert.ok(Math.abs(got - want) < 0.2, `stage ${id} when ${when}: ${got.toFixed(2)} vs ${want}`);
  }
});
test("advice on stage 5: one use waits, two are split, and both match an independent simulation", () => {
  const query = q(5), h = S.heat(query), ask = c => { const a = S.advisor(query, h, c), t0 = performance.now(); while (!a.step(100) && performance.now() - t0 < 8000); return Game.decide(a.opts, c, 20, () => 0); };
  const one = ask(1), two = ask(2);
  assert.deepEqual([one.kind, one.plan.plan], ["wait", [3]]); assert.ok(Math.abs(one.save * 20 - 39) < 10, `saves ${(one.save * 20).toFixed(0)}`);
  assert.equal(two.plan.plan.length, 2); assert.ok(two.plan.plan[0] < two.plan.plan[1]); assert.ok(Math.abs(two.plan.mean - 15.4) < 0.4, `${two.plan.mean.toFixed(2)} digs`);
});
test("a treasure in the same place in every layout counts as located, a certain tile alone does not", () => {
  const at = (id, ev) => { const query = Game.query(Game.replay(Game.STAGES[id - 1], ev, D0)), h = S.heat(query); return { h, ...S.settle(query, h) }; };
  const F = (i, a, b) => ({ t: "found", i, a, b }), marked = at(11, [F(24, 10, 26), F(29, 29, 43), { t: "use", n: 3 }, ...[0, 15, 22].map(i => ({ t: "mark", i }))]);
  assert.deepEqual(marked.placed, [[0, 14], [8, 22]]); assert.deepEqual(marked.q.rem, [[1, 3, 1], [3, 3, 0]]); assert.deepEqual(marked.q.marks, []);
  assert.equal(S.heat(marked.q).total, marked.h.total); S.heat(marked.q).h.forEach((v, x) => { if (marked.q.cell[x] === 0) assert.ok(Math.abs(v - marked.h.h[x]) < 1e-9); });
  const middle = at(11, []); assert.ok(middle.h.h[24] > 1 - 1e-9); assert.deepEqual(middle.placed, [], "the middle of stage 11 still tells which treasure it is");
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
test("odds after marks follow the detector rule, checked against every way to mark", () => {
  // Three random tiles among those of every treasure not dug yet. Order does not matter.
  const outcomes = ts => {
    const all = ts.flat().sort((a, b) => a - b), out = new Map(), sets = [];
    (function go(from, on) { if (on.length === Math.min(3, all.length)) return void sets.push(on.join()); for (let i = from; i < all.length; i++) go(i + 1, [...on, all[i]]); })(0, []);
    for (const k of sets) out.set(k, 1 / sets.length);
    return out;
  };
  const D = { charges: 1, earned: 1, progress: 0 }, F = { t: "found", i: 16, a: 16, b: 9 };
  for (const [stage, pre] of [[Game.STAGES[0], []], [Game.STAGES[1], []], [Game.STAGES[1], [F]], [Game.STAGES[1], [F, { t: "dig", i: 9 }]], [{ id: 0, pick: 20, mask: Game.STAGES[0].mask, pieces: [[1, 2, 2], [1, 3, 2]] }, []]]) {
    const s = Game.replay(stage, pre, D), e = S.enumerate({ cell: s.cell, rem: s.rem, marks: [] }, S.heat({ cell: s.cell, rem: s.rem, marks: [] }).total), known = s.found.map(c => c.filter(x => s.cell[x] === 2)).filter(c => c.length);
    const all = Array.from({ length: e.n }, (_, i) => Array.from({ length: e.T }, (_, j) => e.pl[e.L[i * e.T + j]])), ways = all.map(l => outcomes([...known, ...l]));
    for (const at of [0, 0.3, 0.7]) {
      const from = ways[Math.floor(at * all.length)], key = [...from.keys()][Math.floor(at * from.size)], h = new Float64Array(49); let sum = 0, n = 0;
      all.forEach((l, i) => { const p = ways[i].get(key) || 0; if (p) { sum += p; n++; for (const x of l.flat()) h[x] += p; } });
      const ms = key.split(",").map(Number), query = Game.query(Game.replay(stage, [...pre, { t: "use", n: ms.length }, ...ms.map(i => ({ t: "mark", i }))], D)), got = S.heat(query);
      assert.equal(got.total, n); assert.equal(S.enumerate(query, got.total).n, n); got.h.forEach((v, x) => assert.ok(Math.abs(v - h[x] / sum) < 1e-9, `cell ${x}`));
    }
  }
});
