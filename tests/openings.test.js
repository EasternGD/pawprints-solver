"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { createSolver } = require("../solver.js"), Game = require("../game.js"), OPENINGS = require("../openings.js");
const S = createSolver(), D0 = { charges: 0, earned: 0, progress: 0 };
const listable = s => S.heat(query(s)).total <= 5e6;   // the same limit as in tools/openings.js
const boards = Object.entries(Game.SETS).flatMap(([id, sets]) => sets.map(pieces => ({ ...Game.STAGES.find(s => s.id === +id), pieces })));
const query = (s, ev = []) => Game.query(Game.replay(s, ev, D0)), look = (q, uses) => Game.opening(OPENINGS.boards, S.plans, q, uses);

test("openings.js matches the solver and every built-in board that can be listed. If not, run: node tools/openings.js", () => {
  assert.equal(OPENINGS.rules, Game.rules(createSolver));
  assert.deepEqual(Object.keys(OPENINGS.boards).sort(), boards.filter(listable).map(s => Game.openingKey(query(s))).sort());
  for (const s of boards.filter(listable)) { const T = s.pieces.reduce((a, p) => a + p[2], 0), row = OPENINGS.boards[Game.openingKey(query(s))]; assert.equal(row.length, S.plans(T, 3).length); assert.ok(row.every(v => v > 0 && v <= row[0] + 0.1)); }
});
test("openings.js agrees with a fresh simulation", () => {
  for (const id of [1, 2, 4]) {
    const q = query(Game.STAGES[id - 1]), h = S.heat(q), e = S.enumerate(q, h.total);
    for (const o of look(q, 1)) { let t = 0; for (let i = 0; i < 1500; i++) t += S.simulate(e, h.h, o.plan, Math.random); assert.ok(Math.abs(t / 1500 - o.mean) < 0.35, `stage ${id} [${o.plan}]: ${(t / 1500).toFixed(2)} vs ${o.mean}`); }
  }
});
test("a stored opening fits the uses at hand, and only an untouched built-in board has one", () => {
  const s = Game.STAGES[4];
  for (const uses of [0, 1, 2, 3]) assert.deepEqual(look(query(s), uses).map(o => o.plan), S.plans(5, uses));
  assert.ok(look(query({ ...s, pick: 99 }), 1), "the cost does not matter");
  assert.equal(look(query(s, [{ t: "empty", i: 0 }]), 1), null); assert.equal(look(query(s, [{ t: "use", n: 3 }, { t: "mark", i: 0 }]), 1), null); assert.equal(look(query({ ...s, mask: "#".repeat(49) }), 1), null);
});
test("the fingerprint ignores comments and spacing, not rules", () => {
  const f = Game.rules("a + 1; // x"); assert.equal(Game.rules("a+1; /* y\n */"), f); assert.notEqual(Game.rules("a+2;"), f);
});
