"use strict";
/* Works out the Detector advice for the untouched board of every built-in stage and writes it to
   openings.js, so no phone has to. Everyone opens the same boards, and those are the slowest.
   Run it after adding a stage or changing solver.js: node tools/openings.js
   Boards already worked out with the same solver are kept. The seeds are fixed. A board takes up
   to a minute. Boards over the page's layout limit work too, up to LIST layouts. */
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { createSolver } = require("../solver.js"), Game = require("../game.js");
const FILE = path.join(__dirname, "..", "openings.js"), D0 = { charges: 0, earned: 0, progress: 0 };
// Enough to be surer than the page, which stops at 0.2 digs either way.
const LIST = 5e6, rounds = total => total > 1e6 ? 600 : total > 4e5 ? 1200 : 3000;
const boards = Object.entries(Game.SETS).flatMap(([id, sets]) => sets.map(pieces => ({ ...Game.STAGES.find(s => s.id === +id), pieces })));

if (isMainThread) {
  const old = fs.existsSync(FILE) ? require(FILE) : {}, rules = Game.rules(createSolver), out = {}, W = Math.max(1, Math.min(12, os.availableParallelism() - 2));
  const save = () => fs.writeFileSync(FILE, `"use strict";
/* Written by tools/openings.js. Do not edit. For each built-in board: the average digs of every
   plan, in the order of plans(T, 3). rules tells which version of the solver worked them out. */
const OPENINGS = ${JSON.stringify({ rules, boards: out }, null, 1).replace(/\[[^\]]*\]/g, m => m.replace(/\s+/g, " "))};
if (typeof module !== "undefined") module.exports = OPENINGS;
`);
  (async () => {
    for (const s of boards) {
      const key = Game.openingKey(Game.query(Game.replay(s, [], D0)));
      if (old.rules === rules && old.boards[key]) { out[key] = old.boards[key]; continue; }
      const t0 = Date.now(), parts = await Promise.all(Array.from({ length: W }, (_, w) => new Promise((ok, bad) => new Worker(__filename, { workerData: { s, w, W } }).on("message", ok).on("error", bad))));
      if (parts.some(p => !p)) { console.log(`stage ${s.id}: too many layouts, left out`); continue; }
      const sum = parts[0].sum.map((_, j) => parts.reduce((a, p) => a + p.sum[j], 0) / parts[0].n);
      out[key] = sum.map(v => +v.toFixed(3));
      save();
      console.log(`stage ${s.id}: ${sum.length} plans, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    save();
  })();
} else {
  const { s, w, W } = workerData, S = createSolver(), q = Game.query(Game.replay(s, [], D0)), h = S.heat(q), e = h && h.total <= LIST && S.enumerate(q, h.total);
  const seeded = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  if (!e) parentPort.postMessage(null);
  else {
    const n = rounds(h.total), plans = S.plans(e.T, 3), sum = plans.map(() => 0);
    for (let i = w; i < n; i += W) plans.forEach((p, j) => { sum[j] += S.simulate(e, h.h, p, seeded(i * 7919)); });
    parentPort.postMessage({ sum, n });
  }
}
