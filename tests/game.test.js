"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const G = require("../game.js"), D0 = { charges: 0, earned: 0, progress: 0 };
const st = id => G.STAGES[id - 1];

test("built-in stages are valid", () => G.STAGES.forEach(s => assert.ok(G.validStage(s))));
test("detector progress reproduces the four recorded stages", () => {
  // Paid digs seen in the footage: 6 hits, 10 hits, 13 hits + 4 empties, 14 hits at 20 each.
  let d = { ...D0 };
  const add = v => { d.progress += v; while (d.progress >= G.need(d.earned)) { d.progress -= G.need(d.earned); d.earned++; d.charges++; } };
  const seen = [90, 150, 315, 280].map(v => { add(v); return [d.charges, Math.round(100 * d.progress / G.need(d.earned))]; });
  assert.deepEqual(seen, [[0, 60], [1, 38], [2, 46], [3, 24]]);
});
test("empty digs count double and bomb or teammate digs are free", () => {
  const s = G.replay(st(1), [{ t: "empty", i: 10 }, { t: "bomb", n: 1 }, { t: "empty", i: 24, free: true }], D0);
  assert.deepEqual([s.spent, s.det.progress, s.bombs], [15, 30, 0]);
});
test("a treasure can be found from its middle tile", () => {
  const s = G.replay(st(2), [{ t: "found", i: 9, a: 8, b: 10 }], D0);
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
test("verdict waits only when waiting is clearly better", () => {
  const o = (when, mean) => ({ when, mean }), I = Infinity;
  assert.equal(G.verdict([o(I, 18)]).kind, "none");
  assert.equal(G.verdict([o(I, 18), o(0, 17.9), o(1, 17.95)]).kind, "skip");
  assert.equal(G.verdict([o(I, 18), o(0, 17), o(1, 16.9)]).kind, "now");
  assert.equal(G.verdict([o(I, 18), o(0, 17), o(1, 16)]).plan.when, 1);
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
  assert.equal(G.PICKS.length, 24); assert.deepEqual(G.STAGES.map(q => q.pick), G.PICKS.slice(0, 5)); assert.ok(G.unshare(G.share({ ...s, id: 24 }, []))); assert.equal(G.unshare(G.share({ ...s, id: 25 }, [])), null);
  assert.equal(G.unshare(G.share({ ...s, pieces: [[3, 3, 9]] }, [])), null);
});
test("a certain tile gets the full colour despite rounding", () => {
  for (const th of ["dark", "light"]) assert.equal(G.tileCss(1.0000000000000002, th), G.tileCss(1, th));
});
test("a detector is kept while enough later stages save more", () => {
  const k = (id, charges, s) => (G.keepFor(st(id), charges, s) || {}).id;
  assert.deepEqual([k(1, 1, 4), k(1, 4, 4), k(1, 5, 4), k(4, 1, 21), k(4, 2, 21), k(5, 1, 37)], [5, 5, undefined, 5, undefined, undefined]);
  assert.equal(G.keepFor({ ...st(1), id: 0 }, 1, 4), null);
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
  const T = st(2), E = (i, x = {}) => ({ t: "empty", i, ...x }), F = { t: "found", i: 9, a: 8, b: 10 }, D = { t: "dig", i: 8 }, clear = (ev, x) => G.clearTile(T, ev, D0, x);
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
