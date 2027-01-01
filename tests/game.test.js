"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { createSolver } = require("../solver.js");
const G = require("../game.js"), D0 = { charges: 0, earned: 0, progress: 0 };
const st = id => G.STAGES[id - 1], video2 = { ...st(2), pieces: G.SETS[2][1] };

test("built-in stages are valid", () => G.STAGES.forEach(s => assert.ok(G.validStage(s))));
test("detector progress reproduces the first three recorded stages", () => {
  // Paid digs seen in the footage: 6 hits, 10 hits, 13 hits + 4 empties.
  // The video's ring after stage 4 (24%) fits a fourth need of 360. The live server's is 450.
  let d = { ...D0 };
  const add = v => { d.progress += v; while (d.progress >= G.need(d.earned)) { d.progress -= G.need(d.earned); d.earned++; d.charges++; } };
  const seen = [90, 150, 315].map(v => { add(v); return [d.charges, Math.round(100 * d.progress / G.need(d.earned))]; });
  assert.deepEqual(seen, [[0, 60], [1, 38], [2, 46]]);
});
test("detector progress matches the live ring from stage 6 to 16", () => {
  // Ring angles measured in fourteen screenshots. Uses are earned in stages 7, 8 and 10 to 16.
  const d = { charges: 0, earned: 4, progress: 45 }, turn = () => 360 * d.progress / G.need(d.earned), near = (a, b) => assert.ok(Math.abs(a - b) < 1.2, `${a} vs ${b}`);
  near(turn(), 26.25); d.progress += 340; near(turn(), 231.25); d.progress += 225; assert.ok(d.progress >= G.need(4)); d.progress -= G.need(4); d.earned++; near(turn(), 4.5); d.progress += 200; near(turn(), 107.5);
  d.progress += 75; near(turn(), 146.25); d.progress += 450 + 25; d.progress -= G.need(d.earned++); near(turn(), 26.25);
  d.progress += 475 + 4 * 25; near(turn(), 285.75); d.progress += 665 + 35; d.progress -= G.need(d.earned++); d.progress += 35; near(turn(), 228.75);
  d.progress += 735 + 35; d.progress -= G.need(d.earned++); near(turn(), 158.5); d.progress += 910 + 35; d.progress -= G.need(d.earned++); near(turn(), 125.75);
  d.progress += 1120; d.progress -= G.need(d.earned++); near(turn(), 121.5); d.progress += 1050 + 70; d.progress -= G.need(d.earned++); near(turn(), 97.25);
  d.progress += 1330 + 70; d.progress -= G.need(d.earned++); near(turn(), 125.75); d.progress += 1900 + 100; d.progress -= G.need(d.earned++); near(turn(), 246.5);
});
test("empty digs count double and bomb or teammate digs are free", () => {
  const s = G.replay(st(1), [{ t: "empty", i: 10 }, { t: "bomb", n: 1 }, { t: "empty", i: 24, free: true }], D0);
  assert.deepEqual([s.spent, s.det.progress, s.bombs], [15, 30, 0]);
});
test("a treasure can be found from its middle tile", () => {
  const s = G.replay(video2, [{ t: "found", i: 9, a: 8, b: 10 }], D0);
  assert.deepEqual([s.cell[8], s.cell[9], s.cell[10], s.buried], [2, 3, 2, 2]);
});
test("a bomb count needs a paid empty dig, and can be skipped", () => {
  const e = { t: "empty", i: 10 }, b = { t: "bomb", n: 1 }, r = ev => G.replay(st(1), ev, D0);
  assert.equal(r([e]).askBomb, true); assert.equal(r([e, b]).bombs, 1);
  assert.equal(r([e, { t: "empty", i: 24 }]).spent, 30);
  assert.equal(r([b]), null); assert.equal(r([{ ...e, free: true }, b]), null); assert.ok(r([e, { t: "bomb", n: 0 }]), "older saves"); assert.equal(r([e, { t: "bomb", n: 5 }]), null);
});
test("impossible logs are rejected", () => {
  for (const ev of [[{ t: "empty", i: 0 }], [{ t: "dig", i: 24 }], [{ t: "found", i: 24, a: 23, b: 25 }], [{ t: "mark", i: 24 }], [null], [{ t: "x", i: 24 }]])
    assert.equal(G.replay(st(1), ev, D0), null, JSON.stringify(ev));
});
test("shared boards round-trip, cost the receiver nothing, and reject junk", () => {
  const ev = [{ t: "empty", i: 10 }, { t: "bomb", n: 1 }, { t: "found", i: 24, a: 24, b: 25, free: true }, { t: "use", n: 1 }, { t: "mark", i: 25 }];
  const r = G.unshare(G.share(st(1), ev)), s = G.replay(r.stage, r.events, D0);
  assert.equal(s.spent, 0); assert.deepEqual([s.cell[10], s.cell[24], s.cell[25], s.marks.has(25)], [1, 3, 2, true]);
  for (const junk of ["", "%%%", "e30", btoa('{"s":{"id":1,"pick":15,"mask":"<img>","pieces":[[1,2,3]]},"e":[]}')]) assert.equal(G.unshare(junk), null);
});
test("a link moves every record to another device, and a damaged one is refused", () => {
  const det = { charges: 2, earned: 6, progress: 165 }, run = [[16, 17], [25, 32], [31, 38]].map(([a, b]) => ({ t: "found", i: a, a, b }));
  const recs = [
    { stage: st(1), events: [...run, { t: "dig", i: 17, run: 3 }, { t: "dig", i: 32, run: 3 }, { t: "dig", i: 38, free: true, mate: true }], det, from: undefined },
    { stage: st(2), events: [{ t: "empty", i: 8 }, { t: "bomb", n: 1 }, { t: "empty", i: 9, free: true }, { t: "use", n: 1 }, { t: "mark", i: 10 }, { t: "det", charges: 9999, earned: 9999, progress: 1499 }], det: D0, from: 1 },
    { stage: { id: 24, pick: 999, mask: "#".repeat(49), pieces: [[3, 3, 1]] }, events: [], det, from: null }];
  const text = G.packAll(recs, 16);
  assert.deepEqual(G.unpackAll(text), { goal: 16, records: recs });
  for (let n = 0; n < text.length; n++) assert.equal(G.unpackAll(text.slice(0, n)), null, "cut at " + n);
  for (let n = 0; n < text.length; n++) assert.equal(G.unpackAll(text.slice(0, n) + (text[n] === "1" ? "2" : "1") + text.slice(n + 1)), null, "changed at " + n);
});
const O = (plan, save) => ({ plan, save, mean: 18 - save }), free = () => 0;
test("the advice picks the best plan, and needs a real gain", () => {
  const d = (opts, c = 1, carry = free) => G.decide(opts, c, 20, carry);
  assert.equal(d([O([], 0)], 0).kind, "none");
  assert.equal(d([O([], 0), O([0], 0.05), O([1], 0.02)]).kind, "skip");
  assert.equal(d([O([], 0), O([0], 1), O([1], 0.8)]).kind, "now");
  const w = d([O([], 0), O([0], 1), O([1], 2)]); assert.deepEqual([w.kind, w.plan.plan], ["wait", [1]]);
  const two = [O([], 0), O([1], 1.5), O([0, 2], 2.4)];
  assert.deepEqual(d(two, 2).plan.plan, [0, 2]); assert.deepEqual(d(two, 1).plan.plan, [1], "cannot spend more than there is");
  assert.deepEqual(d(two, 2, j => 25 * j).plan.plan, [1], "the second use is worth more later");
  const k = d(two, 1, j => 40 * j); assert.deepEqual([k.kind, k.later], ["keep", 40]);
});
test("the third and fourth Detector needs fit two teams recorded from stage 1", () => {
  // Stages 1 to 3 cost 510, then 120 of the third fill 120 degrees. Stages 4 to 6 cost 20 a dig and end at 490 of the fifth.
  assert.equal(G.need(0) + G.need(1), 390); assert.equal(120 / G.need(2) * 360, 120);
  assert.equal((390 + G.need(2) + G.need(3) + 490 - 510) % 20, 0);
  // The other team: 1115, then three hits at 20 in stage 5.
  assert.ok(Math.abs((1115 + 60 - 390 - G.need(2)) / G.need(3) * 360 - 339.75) < 0.5);
});
test("keys and average cost for four teams match the players' table", () => {
  for (const [id, keys, cost] of [[3, 4, 2020], [6, 8, 6100], [9, 12, 12150], [12, 16, 21950]]) { assert.equal(G.keysBy(id), keys); assert.ok(Math.abs(G.costTo(id) / cost - 1) < 0.01, `${id}: ${G.costTo(id)}`); }
  assert.equal(G.keysBy(16), 20); assert.equal(G.costTo(18), null);
});
test("what a kept detector is worth follows the goal and the supply", () => {
  const v = (id, goal, c, det = { charges: c, earned: 1, progress: 0 }) => { const f = G.carryValue(G.STAGES[id - 1] || { id, pick: G.PICKS[id - 1] }, { closed: 15, det }, goal); return f(c) - f(c - 1); };
  assert.equal(v(4, 4, 1), 0, "nothing after the goal"); assert.ok(v(1, 4, 1) > 6, "stage 1 is the worst place to use it"); assert.ok(v(3, 12, 1) > 0);
  assert.ok(v(20, 24, 12) < 1, "late stages earn more than they can use"); assert.equal(G.carryValue({ ...st(1), id: 0 }, { closed: 6, det: D0 }, 24)(3), 0);
});
test("boards too rich to simulate follow the rule of thirds", () => {
  const T = { id: 0, pick: 35, mask: "#".repeat(49), pieces: [[1, 2, 2], [1, 3, 2], [2, 2, 2]] }, r = (charges, toFind, used, s = T) => G.decideByRule(s, { det: { charges }, toFind }, used, free);
  assert.equal(r(0, 6, 0).kind, "none"); assert.deepEqual(r(1, 6, 0), { kind: "wait", k: 4 }); assert.deepEqual(r(2, 6, 0), { kind: "wait", k: 2 }); assert.equal(r(3, 6, 0).kind, "now");
  assert.deepEqual(r(2, 6, 1), { kind: "wait", k: 2 }); assert.equal(r(1, 2, 0).kind, "now"); assert.equal(r(5, 1, 3).kind, "keep");
  assert.equal(G.decideByRule({ ...T, id: 11 }, { det: { charges: 1 }, toFind: 6 }, 0, j => 500 * j).kind, "keep");
});
test("correcting the detector changes nothing else", () => {
  const ev = [{ t: "found", i: 24, a: 24, b: 25 }, { t: "empty", i: 10 }], a = G.replay(st(1), ev, D0), b = G.replay(st(1), [...ev, { t: "det", charges: 3, earned: 0, progress: 10 }], D0);
  assert.deepEqual(b.det, { charges: 3, earned: 0, progress: 10 });
  assert.deepEqual([b.spent, b.askBomb, b.cell], [a.spent, true, a.cell]);
  assert.equal(G.replay(st(1), [{ t: "det", charges: 0, earned: 0, progress: 150 }], D0), null);
});
test("a second detector may mark the same tiles again", () => {
  const M = [8, 9, 10].map(i => ({ t: "mark", i })), U = { t: "use", n: 3 };
  assert.equal(G.replay(st(2), [U, ...M, U, ...M], D0).marking, 0);
  assert.equal(G.replay(st(2), [U, M[0], M[0]], D0), null, "but one use marks different tiles");
  assert.equal(G.replay(st(2), [U, U], D0), null);
});
test("a teammate's dig leaves the bomb prompt and bomb tiles alone", () => {
  const E = { t: "empty", i: 10 }, B = { t: "bomb", n: 1 }, F = { t: "found", i: 24, a: 24, b: 25, free: true, mate: true }, r = ev => G.replay(st(1), ev, D0);
  assert.equal(r([E, F]).askBomb, true); assert.equal(r([E, F, B]).bombs, 1); assert.equal(r([E, F, B]).askBomb, false);
  assert.equal(r([E, B, F]).bombs, 1); assert.equal(r([E, B, { ...F, mate: undefined }]).bombs, 0);
  assert.deepEqual(G.clearTile(st(1), [E, F, B], D0, 10), [F]);
});
test("a damaged log keeps its good beginning", () => {
  const E = { t: "empty", i: 10 };
  assert.deepEqual(G.salvage(st(1), [E, { t: "x" }, { t: "empty", i: 24 }], D0), [E]);
  assert.deepEqual(G.salvage(st(1), [E], D0), [E]);
});
test("a changed board is told apart from the built-in one, and links cannot hold too many treasures", () => {
  const s = { id: 1, pick: 35, mask: "#".repeat(49), pieces: [[2, 2, 3]] };
  assert.equal(G.builtIn(G.unshare(G.share(s, [])).stage), false); assert.equal(G.builtIn(G.unshare(G.share(st(1), [])).stage), true);
  assert.equal(G.PICKS.length, 24); assert.deepEqual(G.STAGES.map(q => q.pick), G.PICKS.slice(0, G.STAGES.length)); assert.ok(G.unshare(G.share({ ...s, id: 24 }, []))); assert.equal(G.unshare(G.share({ ...s, id: 25 }, [])), null);
  assert.equal(G.unshare(G.share({ ...s, pieces: [[3, 3, 9]] }, [])), null);
});
test("a certain tile gets the full colour despite rounding", () => {
  for (const th of ["dark", "light"]) assert.equal(G.tileCss(1.0000000000000002, th), G.tileCss(1, th));
});
test("both languages have the same strings and placeholders", () => {
  const I = require("../i18n.js"), ph = s => (s.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.keys(I.en).sort(), Object.keys(I["zh-Hant"]).sort());
  for (const k in I.en) assert.equal(ph(I.en[k]), ph(I["zh-Hant"][k]), k);
});
test("tile text is readable at every chance in both themes", () => {
  for (const theme of ["dark", "light"]) for (let i = 0; i <= 100; i++) {
    const [, c, ink] = G.tileCss(i / 100, theme).match(/rgb\(([\d,]+)\);color:(#\w+)/), l = G.luminance(c.split(",").map(Number)), r = ink === "#fff" ? 1.05 / (l + 0.05) : (l + 0.05) / 0.05;
    assert.ok(r >= 4.5, `${theme} ${i}% ${r.toFixed(2)}`);
  }
});
test("clearing a tile removes only what was recorded there", () => {
  const T = video2, E = (i, x = {}) => ({ t: "empty", i, ...x }), F = { t: "found", i: 9, a: 8, b: 10 }, D = { t: "dig", i: 8 }, clear = (ev, x) => G.clearTile(T, ev, D0, x);
  assert.deepEqual(clear([E(16), F, E(18)], 16), [F, E(18)]);
  assert.deepEqual(clear([E(16), { t: "bomb", n: 1 }, E(18, { free: true }), F], 16), [E(18, { free: true }), F]);
  assert.deepEqual(clear([F, D, E(18)], 8), [F, E(18)], "dug out later goes back to buried");
  for (const x of [9, 10]) assert.deepEqual(clear([F, D, E(18)], x), [E(18)]);
  assert.equal(clear([F], 40), null);
  const M = [{ t: "use", n: 2 }, { t: "mark", i: 8 }, { t: "mark", i: 12 }], U = { t: "use", n: 1 }, K = { t: "mark", i: 40 };
  assert.equal(G.replay(T, clear([...M, E(18)], 8), D0).marking, 1, "the mark can be placed again");
  assert.deepEqual(clear([...M, U, K], 8), [U, M[2], U, K]);
  assert.deepEqual(clear([U, M[1], U, K], 8), [U, K]);
});
test("every known treasure set counts as built in", () => {
  for (const [id, sets] of Object.entries(G.SETS)) for (const pieces of sets) { const s = { ...st(+id), pieces }; assert.ok(G.validStage(s)); assert.ok(G.builtIn(s)); }
  assert.deepEqual(st(2).pieces, G.SETS[2][0]); assert.ok(!G.builtIn({ ...st(2), pieces: [[1, 2, 3]] }));
});
test("a recorded tile can change between dug by the player and opened by a bomb", () => {
  const E = (i, x = {}) => ({ t: "empty", i, ...x }), F = { t: "found", i: 9, a: 8, b: 10 }, at = ev => { const s = G.replay(video2, ev, D0); return [s.spent, s.det.progress]; }, flip = (ev, x) => G.flipBomb(video2, ev, D0, x);
  const log = [E(16), F, { t: "dig", i: 8 }]; assert.deepEqual(at(log), [45, 60]);
  assert.deepEqual(at(flip(log, 9)), [30, 45]); assert.deepEqual(at(flip(log, 8)), [30, 45]); assert.deepEqual(at(flip(log, 16)), [30, 30]);
  assert.deepEqual(at(flip(flip(log, 16), 16)), at(log), "and back");
  const bombed = [E(16), { t: "bomb", n: 1 }, E(18, { free: true })]; assert.deepEqual(flip(bombed, 16).map(e => e.t), ["empty", "empty"]); assert.deepEqual(at(flip(bombed, 16)), [0, 0]); assert.deepEqual(at(flip(bombed, 18)), [30, 60]);
  assert.equal(flip(log, 10), null, "still buried"); assert.equal(flip(log, 40), null); assert.equal(flip([E(16, { free: true, mate: true })], 16), null, "the teammate's dig");
});
test("two marks of one use may share a treasure, as seen on stage 11", () => {
  const F = (i, a, b) => [{ t: "found", i, a, b }, ...G.rect(a, b).cells.filter(x => x !== i).map(x => ({ t: "dig", i: x }))];
  const s = G.replay(st(11), [...F(24, 10, 26), ...F(29, 29, 43), { t: "use", n: 3 }, ...[0, 15, 22].map(i => ({ t: "mark", i }))], { charges: 1, earned: 7, progress: 535 });
  const h = createSolver().heat(G.query(s)); assert.ok(h.total > 0);
  for (const x of [0, 7, 14, 8, 15, 22]) assert.ok(h.h[x] > 1 - 1e-9, `tile ${x} is certain`);
});
test("the count earned by a stage matches a live player", () => assert.deepEqual([1, 9, 12, 13, 14, 15, 16].map(G.earnedBy), [0, 6, 8, 9, 10, 11, 12]));
