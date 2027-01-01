"use strict";
/* Stage data, and the event log every screen is derived from. No DOM. */
const Game = (() => {
  const SHAPES = [[1, 2], [1, 3], [1, 4], [2, 2], [2, 3], [2, 4], [3, 3]];
  // Pioneer Server footage.
  const STAGES = [
    { id: 1, pick: 15, mask: ".......|...#...|..###..|.#####.|..###..|...#...|.......", pieces: [[1, 2, 3]] },
    { id: 2, pick: 15, mask: ".......|.#####.|.#####.|.##.##.|.#####.|.#####.|.......", pieces: [[1, 2, 1], [2, 2, 2]] },
    { id: 3, pick: 15, mask: ".......|..#####|..#####|#######|#####..|#####..|.......", pieces: [[1, 3, 3], [2, 3, 1]] },
    { id: 4, pick: 20, mask: "...#...|..###..|.#####.|#######|#######|#######|.......", pieces: [[1, 2, 1], [1, 3, 2], [2, 3, 1]] },
    { id: 5, pick: 20, mask: "###.###|###.###|###.###|.......|###.###|###.###|###.###", pieces: [[1, 2, 2], [1, 3, 1], [2, 2, 2]] },
    { id: 6, pick: 20, mask: "..###..|..###..|#######|#######|#######|..###..|..###..", pieces: [[1, 3, 2], [2, 2, 1], [2, 3, 1]] },
    { id: 7, pick: 25, mask: "####...|#####..|######.|#######|.######|..#####|...####", pieces: [[1, 3, 2], [1, 4, 1], [2, 3, 1]] },
    { id: 8, pick: 25, mask: "#######|#######|###.###|##...##|###.###|#######|#######", pieces: [[1, 2, 2], [1, 3, 2], [3, 3, 1]] },
    { id: 9, pick: 25, mask: "..#####|#######|#####..|#######|..#####|#######|#####..", pieces: [[1, 2, 4], [2, 4, 1]] },
    { id: 10, pick: 35, mask: "..###..|.#####.|.#####.|#######|#######|#######|..###..", pieces: [[1, 2, 2], [1, 4, 2], [2, 3, 1]] },
    { id: 11, pick: 35, mask: "##...##|#######|#######|.#####.|#######|#######|##...##", pieces: [[1, 3, 4], [3, 3, 1]] },
    { id: 12, pick: 35, mask: "######.|#######|#######|#######|#######|#######|.######", pieces: [[1, 2, 2], [1, 3, 2], [2, 3, 1], [3, 3, 1]] },
    { id: 13, pick: 70, mask: ".......|.##.##.|#######|#######|.#####.|..###..|...#...", pieces: [[2, 2, 2], [2, 4, 1]] },
    { id: 14, pick: 70, mask: "#######|#.....#|#######|#.....#|#######|#.....#|#######", pieces: [[1, 3, 2], [1, 4, 2]] },
    { id: 15, pick: 70, mask: "###.###|#######|#######|###.###|#######|#######|###.###", pieces: [[1, 2, 1], [2, 2, 2], [3, 3, 1]] },
    { id: 16, pick: 100, mask: "..###..|.#####.|#######|#######|#######|.#####.|..###..", pieces: [[1, 2, 3], [1, 4, 1], [3, 3, 1]] },
    { id: 17, pick: 100, mask: "..#####|#######|#######|###.###|#######|#######|#####..", pieces: [[1, 2, 2], [1, 3, 2], [2, 3, 1], [2, 4, 1]] },
    // Stages 18 to 30 come from tatacalc.shop, which lists them as a Pioneer Server preview. Its first 17 stages match ours.
    { id: 18, pick: 100, mask: "#######|#######|#######|#######|#######|#######|#######", pieces: [[1, 2, 2], [2, 2, 2], [2, 3, 1], [3, 3, 1]] },
    { id: 19, pick: 150, mask: "###.###|###.###|#######|..###..|#######|###.###|###.###", pieces: [[1, 2, 3], [1, 4, 1], [3, 3, 1]] },
    { id: 20, pick: 150, mask: "#######|#######|#######|#######|#######|.#####.|..###..", pieces: [[1, 2, 2], [1, 3, 2], [2, 3, 1], [2, 4, 1]] },
    { id: 21, pick: 150, mask: "#######|#######|#######|#######|#######|#######|#######", pieces: [[1, 2, 2], [2, 2, 2], [2, 3, 1], [3, 3, 1]] },
    { id: 22, pick: 200, mask: "#######|.######|.######|.#####.|######.|######.|#######", pieces: [[1, 2, 2], [1, 3, 2], [3, 3, 1]] },
    { id: 23, pick: 200, mask: ".#####.|#######|#######|#######|#######|#######|.#####.", pieces: [[1, 2, 2], [1, 3, 2], [2, 3, 1], [2, 4, 1]] },
    { id: 24, pick: 200, mask: "#######|#######|#######|#######|#######|#######|#######", pieces: [[1, 2, 2], [2, 2, 2], [2, 3, 1], [3, 3, 1]] },
    { id: 25, pick: 300, mask: "..#####|.######|#######|#######|#######|######.|#####..", pieces: [[1, 2, 3], [1, 4, 1], [3, 3, 1]] },
    { id: 26, pick: 300, mask: "##...##|###.###|#######|#######|#######|#######|#######", pieces: [[1, 2, 2], [1, 3, 2], [2, 3, 1], [2, 4, 1]] },
    { id: 27, pick: 300, mask: "#######|#######|#######|#######|#######|#######|#######", pieces: [[1, 2, 2], [2, 2, 2], [2, 3, 1], [3, 3, 1]] },
    { id: 28, pick: 400, mask: "#######|#######|###.###|###.###|###.###|#######|#######", pieces: [[1, 2, 2], [1, 3, 2], [3, 3, 1]] },
    { id: 29, pick: 400, mask: "#######|#######|#######|.#####.|#######|#######|#######", pieces: [[1, 2, 2], [1, 3, 2], [2, 3, 1], [2, 4, 1]] },
    { id: 30, pick: 400, mask: "#######|#######|#######|#######|#######|#######|#######", pieces: [[1, 2, 2], [2, 2, 2], [2, 3, 1], [3, 3, 1]] },
  ].map(s => ({ ...s, mask: s.mask.replaceAll("|", "") }));
  /* The treasure sets seen for each built-in stage. The first is the default.
     Stages 2 and 3: the live server, then the Pioneer Server video. Stages 4, 6, 7, 9 and 11: several teams on the live server. */
  const SETS = Object.fromEntries(STAGES.map(s => [s.id, [s.pieces]]));
  SETS[2].push([[1, 3, 2], [2, 2, 1]]); SETS[3].push([[1, 2, 3], [3, 3, 1]]);
  SETS[4].push([[1, 3, 1], [2, 3, 2]], [[1, 3, 3], [2, 3, 1]]);
  SETS[6].push([[1, 2, 1], [2, 2, 2], [2, 3, 1]]); SETS[7].push([[1, 4, 2], [2, 2, 2]]); SETS[9].push([[1, 3, 2], [2, 3, 1], [2, 4, 1]]);
  SETS[11].push([[1, 3, 3], [2, 3, 2]]); SETS[16].push([[1, 2, 2], [1, 3, 2], [3, 3, 1]]);
  // The event has 30 stages. Costs are checked on the live server up to stage 17.
  const PICKS = [15, 15, 15, 20, 20, 20, 25, 25, 25, 35, 35, 35, 70, 70, 70, 100, 100, 100, 150, 150, 150, 200, 200, 200, 300, 300, 300, 400, 400, 400], LAST = PICKS.length;
  // Estimates. The first two come from the Pioneer Server video. The third
  // and fourth fit two live teams recorded from stage 1: 120 fill 120 degrees of 360, and 425 fill 339.75 of 450. The next nine
  // come from the ring in live screenshots: 45 + 340 + 225 is just past 600, the 10 left plus 200 fill
  // 107.5 degrees of 700, and after stage 8 the 60 left fill 26 of 800.
  // After the first dig of stage 11, 570 fill 228 of 900. 440 and 385 fill 158.5 and
  // 126 degrees after stages 11 and 12, so the 9th is 1000 and the 10th 1100. After stage 13,
  // 405 fill 121.5, so the 11th is 1200. After
  // stage 14, 325 fill 97.25, so the 12th is 1200 too. After stage 15, 525 fill 125.75, so the
  // 13th is 1500. After stage 16, 1025 fill 246, so the 14th is 1500 too. Later ones are unknown,
  // so 1500 repeats.
  const DETECTOR_NEED = [150, 240, 360, 450, 600, 700, 800, 900, 1000, 1100, 1200, 1200, 1500, 1500];
  const need = earned => DETECTOR_NEED[Math.min(earned, DETECTOR_NEED.length - 1)];

  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const validStage = s => !!s && int(s.id, 0, LAST) && int(s.pick, 1, 999) && typeof s.mask === "string" && /^[.#]{49}$/.test(s.mask)
    && Array.isArray(s.pieces) && s.pieces.length > 0
    && s.pieces.every(p => Array.isArray(p) && int(p[2], 1, 9) && SHAPES.some(q => q[0] === p[0] && q[1] === p[1]))
    && new Set(s.pieces.map(p => p[0] + "x" + p[1])).size === s.pieces.length
    && s.pieces.reduce((a, p) => a + p[0] * p[1] * p[2], 0) <= s.mask.replaceAll(".", "").length;
  const validDetector = d => !!d && int(d.charges, 0, 9999) && int(d.earned, 0, 9999) && int(d.progress, 0, need(d.earned) - 1);

  function rect(a, b) {
    const r = [], [r0, r1] = [a / 7 | 0, b / 7 | 0].sort(), [c0, c1] = [a % 7, b % 7].sort();
    for (let i = r0; i <= r1; i++) for (let j = c0; j <= c1; j++) r.push(i * 7 + j);
    return { cells: r, size: [r1 - r0 + 1, c1 - c0 + 1].sort() };
  }
  /* Can a treasure fill the rectangle from a to b right now? */
  function fits(s, a, b) {
    const { cells, size } = rect(a, b);
    return s.rem.some(p => p[2] > 0 && p[0] === size[0] && p[1] === size[1]) && cells.every(x => s.cell[x] === 0);
  }

  /* Events:
       empty {i,free}  found {i,a,b,free}  dig {i,free}
       bomb {n}        the paid empty dig just before opened n more tiles, recorded next
       use {n,free}    a detector marked n tiles, recorded by the mark events that follow
       mark {i}
       det {charges,earned,progress}  the player corrected the Detector to these values
     free means it cost this player nothing: a bomb or the teammate did it. mate says it was
     the teammate, so it does not use up the bomb tiles still to record.
     Returns null when the log contradicts itself. Saved data and shared links rely on that. */
  function replay(stage, events, det) {
    const s = { cell: Array.from(stage.mask, c => c === "#" ? 0 : 9), rem: stage.pieces.map(p => p.slice()), marks: new Set(),
      found: [], spent: 0, bombs: 0, marking: 0, justMarked: new Set(), askBomb: false, det: { ...det } };
    const pay = (free, k) => {
      if (free) return;
      s.spent += stage.pick;
      s.det.progress += stage.pick * k;
      while (s.det.progress >= need(s.det.earned)) { s.det.progress -= need(s.det.earned); s.det.earned++; s.det.charges++; }
    };
    for (const e of events) {
      if (!e || typeof e !== "object") return null;
      if (e.t === "det") { if (!validDetector(e)) return null; s.det = { charges: e.charges, earned: e.earned, progress: e.progress }; continue; }
      const wasAsking = s.askBomb;
      s.askBomb = !!e.mate && wasAsking;
      if (e.t === "bomb") { if (!wasAsking || !int(e.n, 0, 4)) return null; s.askBomb = false; s.bombs = e.n; continue; }   // 0 only appears in older saves
      if (e.t === "use") {
        if (!int(e.n, 1, 3) || s.marking) return null;
        s.marking = e.n; s.justMarked = new Set();
        if (!e.free) s.det.charges = Math.max(0, s.det.charges - 1);
        continue;
      }
      if (!int(e.i, 0, 48)) return null;
      const v = s.cell[e.i];
      if (e.t === "mark") {
        if (!s.marking || (v !== 0 && v !== 2) || s.justMarked.has(e.i)) return null;
        s.marks.add(e.i); s.justMarked.add(e.i); s.marking--; continue;   // another use may mark the same tile again
      }
      if (e.t === "empty") { if (v !== 0 || s.marks.has(e.i)) return null; s.cell[e.i] = 1; pay(e.free, 2); if (!e.mate) s.askBomb = !e.free; }
      else if (e.t === "found") {
        if (!int(e.a, 0, 48) || !int(e.b, 0, 48) || !fits(s, e.a, e.b)) return null;
        const { cells, size } = rect(e.a, e.b);
        if (!cells.includes(e.i)) return null;
        for (const x of cells) s.cell[x] = 2;
        s.cell[e.i] = 3; s.found.push(cells);
        s.rem.find(p => p[0] === size[0] && p[1] === size[1])[2]--;
        pay(e.free, 1);
      } else if (e.t === "dig") { if (v !== 2) return null; s.cell[e.i] = 3; pay(e.free, 1); }
      else return null;
      if (!e.free) s.bombs = 0; else if (!e.mate && s.bombs) s.bombs--;
    }
    s.toFind = s.rem.reduce((a, p) => a + p[2], 0);
    s.buried = s.cell.filter(v => v === 2).length;
    s.closed = s.buried + s.rem.reduce((a, p) => a + p[0] * p[1] * p[2], 0);
    s.won = !s.toFind && !s.buried;
    return s;
  }
  /* The log without what was recorded on tile x, or null when there is nothing to clear.
     A tile dug out later goes back to buried first. Otherwise the whole treasure goes. */
  function clearTile(stage, events, det, x) {
    const s = replay(stage, events, det), v = s.cell[x], at = t => events.findIndex(e => e.t === t && e.i === x);
    let log = null;
    if (v === 1) {
      const i = at("empty"), own = events.findIndex((e, j) => j > i && !e.mate && e.t !== "det");    // the player's next action
      const bomb = !events[i].free && own >= 0 && events[own].t === "bomb" ? own : -1;
      log = events.filter((_, j) => j !== i && j !== bomb);
    } else if (v === 3 && at("dig") >= 0) log = events.filter((_, j) => j !== at("dig"));
    else if (v === 2 || v === 3) {
      const cells = s.found.find(c => c.includes(x));
      log = events.filter(e => !((e.t === "found" || e.t === "dig") && cells.includes(e.i)));
    } else if (s.marks.has(x)) {
      log = events.filter(e => !(e.t === "mark" && e.i === x));
      // The last Detector use waits for its mark again. Earlier ones shrink to the marks they kept.
      const uses = log.flatMap((e, j) => e.t === "use" ? [j] : []);
      log = log.map((e, j) => {
        const k = uses.indexOf(j);
        return k < 0 || k === uses.length - 1 ? e : { ...e, n: log.slice(j, uses[k + 1]).filter(m => m.t === "mark").length };
      }).filter(e => e.t !== "use" || e.n);
    }
    return log && replay(stage, log, det) ? log : null;
  }
  /* The player's own event that opened tile x. Null for a closed tile or one the teammate dug. */
  const opener = (events, x) => { const e = events.findLast(e => e.i === x && (e.t === "empty" || e.t === "found" || e.t === "dig")); return e && !e.mate ? e : null; };
  /* The log with tile x changed from dug by the player to opened by a bomb, or back. A tile a
     bomb opened sets off no bomb of its own, so that answer goes. */
  function flipBomb(stage, events, det, x) {
    const e = opener(events, x);
    if (!e) return null;
    const i = events.indexOf(e), next = events.findIndex((q, j) => j > i && !q.mate && q.t !== "det"), drop = e.t === "empty" && !e.free && next >= 0 && events[next].t === "bomb" ? next : -1;
    const log = events.map((q, j) => j === i ? { ...q, free: !q.free } : q).filter((_, j) => j !== drop);
    return replay(stage, log, det) ? log : null;
  }
  /* The longest part of a damaged log that still makes sense. */
  function salvage(stage, events, det) {
    let n = events.length;
    while (n && !replay(stage, events.slice(0, n), det)) n--;
    return events.slice(0, n);
  }
  /* Is this a board we ship for its number, with any known treasure set? Players can change any stage. */
  const sameBoard = (a, b) => { const key = q => JSON.stringify([q.pick, q.mask, q.pieces.map(String).sort()]); return key(a) === key(b); };
  const builtIn = s => STAGES.some(q => q.id === s.id && SETS[q.id].some(pieces => sameBoard({ ...q, pieces }, s)));
  const tidy = s => ({ id: s.id, pick: s.pick, mask: s.mask, pieces: s.pieces });
  /* A detector marks three random treasure tiles that are not dug yet. Two of them can share a
     treasure, as on stage 11. So every layout that covers the marks stays equally likely. */
  const query = s => ({ cell: s.cell, rem: s.rem, marks: [...s.marks].filter(x => s.cell[x] === 0) });

  /* Names an untouched board in openings.js. The cost per dig does not matter there. */
  const openingKey = q => q.cell.map(v => v ? "." : "#").join("") + " " + q.rem.map(p => p.join("x")).sort().join(" ");
  /* A short fingerprint of the solver without its comments. openings.js carries the one it was made with. */
  const rules = f => { let h = 5381; for (const c of String(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").replace(/\s+/g, "")) h = Math.imul(h, 33) ^ c.charCodeAt(0); return (h >>> 0).toString(36); };
  /* The advisor's answer for an untouched built-in board with this many detectors, or null. */
  function opening(table, plans, q, uses) {
    const row = !q.marks.length && !q.cell.some(v => v && v !== 9) && Object.hasOwn(table, openingKey(q)) && table[openingKey(q)];
    return row ? plans(q.rem.reduce((a, p) => a + p[2], 0), 3).map((plan, i) => ({ plan, save: row[0] - row[i], mean: row[i] })).filter(o => o.plan.length <= uses) : null;
  }

  /* What a typical board of each stage costs in digs, empty ones counted twice, and the digs
     that 1, 2 and 3 well-timed detectors save there. Simulated. */
  const FULL = [31.6, 1.37, 1.69, 1.98];   // stages 18, 21, 24, 27 and 30 are the same board
  const TYPICAL = [[6.8, 0.27, 0.41, 0.41], [12.7, 0.83, 1.33, 1.36], [16.6, 0.46, 0.69, 0.77], [17.1, 0.94, 1.4, 1.55], [21, 1.91, 2.56, 2.9], [18.5, 0.69, 1.13, 1.24],
    [19.3, 0.95, 1.46, 1.64], [25.8, 1.96, 2.77, 3.29], [24.1, 2.32, 3.73, 3.96], [22.3, 1.42, 1.79, 2.05], [24, 0.78, 1.41, 1.43], [30.3, 1.41, 2.07, 2.34],
    [16.2, 0.06, 0.10, 0.11], [17.2, 0.81, 1.48, 1.58], [24.5, 1.63, 2.36, 2.69], [23.0, 1.29, 1.75, 1.95], [28.5, 1.24, 1.72, 2.0],
    FULL, [24.9, 2.06, 2.57, 2.83], [28.2, 1.14, 1.69, 1.92], FULL, [25.6, 1.86, 2.89, 3.14], [28.6, 1.19, 1.74, 2.0], FULL, [25.8, 2.06, 2.99, 3.24], [28.8, 1.3, 1.91, 2.16], FULL, [26.4, 2.07, 3.08, 3.59], [29.5, 1.53, 2.12, 2.45], FULL];
  const USE_COST = 0.1;       // digs a use must save to be worth the trouble, about the simulation's noise
  /* About how many Detectors a player has earned when stage id begins, using one in each stage.
     Right for six of the seven stages where one live player's count is known (9 and 12 to 16). For
     stage 17 it is one too many, which changes nothing, as a full ring is 1500 either way. */
  function earnedBy(id) {
    let n = 0, left = 0;
    for (let i = 0; i < id - 1; i++) left += (TYPICAL[i][0] - TYPICAL[i][1]) * PICKS[i];
    while (left >= need(n)) left -= need(n++);
    return n;
  }
  /* A team earns a key at every third stage. Four teams play, each with its own stages. */
  const TEAMS = 4, keysBy = id => Math.floor(id / 3) * TEAMS;
  /* Average pickaxes for all teams to clear stage id without a Detector. */
  const costTo = id => TEAMS * STAGES.slice(0, id).reduce((a, s, i) => a + (TYPICAL[i][0] + s.pieces.reduce((b, p) => b + p[0] * p[1] * p[2], 0)) / 2 * s.pick, 0);
  const gain = (id, k) => k ? TYPICAL[id - 1][Math.min(3, k)] : 0;

  /* What carrying j detectors out of this stage is worth, in pickaxes, up to the goal stage.
     Counts the ones the player will earn on the way, so late on there is no point in hoarding. */
  function carryValue(stage, s, goal) {
    if (!stage.id || goal <= stage.id) return () => 0;
    const d = { ...s.det }, CAP = 40, earn = units => { let n = 0; d.progress += units; while (d.progress >= need(d.earned)) { d.progress -= need(d.earned++); n++; } return n; };
    const got = [];
    for (let id = stage.id; id <= goal; id++) got.push(earn(id === stage.id ? s.closed * 1.2 * stage.pick : TYPICAL[id - 1][0] * PICKS[id - 1]));
    let V = new Array(CAP + 1).fill(0);
    for (let id = goal; id > stage.id; id--) {
      const E = got[id - stage.id];
      V = V.map((_, c) => { let best = 0; for (let k = 0; k <= Math.min(3, c + (E >> 1)); k++) best = Math.max(best, (gain(id, k) - USE_COST * k) * PICKS[id - 1] + V[Math.min(CAP, c + E - k)]); return best; });
    }
    return j => V[Math.max(0, Math.min(CAP, j + got[0]))];
  }

  /* What to do with c detectors. opts are the advisor's { plan, save, mean }, saves in digs.
     Weighs each plan here against what the detectors it spends are worth later. */
  function decide(opts, c, pick, carry) {
    const never = opts.find(o => !o.plan.length), most = opts.reduce((a, o) => o.plan.length === 1 && o.save > a.save ? o : a, never);
    const worth = o => (o.save - USE_COST * o.plan.length) * pick + carry(c - o.plan.length);
    if (!c || most === never && opts.length === 1) return { kind: "none", plan: never };
    const plan = opts.filter(o => o.plan.length <= c).reduce((a, b) => worth(b) > worth(a) + 1e-9 ? b : a, never);
    if (plan !== never) return { kind: plan.plan[0] ? "wait" : "now", plan, save: plan.save };
    return { kind: most.save >= 0.2 && carry(c) - carry(c - 1) > 0 ? "keep" : "skip", plan: never, save: most.save, later: carry(c) - carry(c - 1) };
  }
  /* The same call when there are too many layouts to simulate. On rich boards the best moments
     were after about a third and two thirds of the treasures. used counts uses in this stage. */
  function decideByRule(stage, s, used, carry) {
    const c = s.det.charges, all = stage.pieces.reduce((a, p) => a + p[2], 0), found = all - s.toFind, third = k => Math.round(all * k / 3);
    if (!c) return { kind: "none" };
    let k = Math.min(3 - used, c);
    if (stage.id) {
      const worth = n => (gain(stage.id, used + n) - gain(stage.id, used) - USE_COST * n) * stage.pick + carry(c - n);
      let best = 0;
      for (let n = 1; n <= k; n++) if (worth(n) > worth(best) + 1e-9) best = n;
      k = best;
    }
    if (k <= 0) return { kind: "keep" };
    const when = [[third(2)], [third(1), third(2)], [0, third(1), third(2)]][used + k - 1][used];
    return found >= when ? { kind: "now" } : { kind: "wait", k: when - found };
  }

  /* Tile color for a chance p: near the background when unlikely, vivid when likely.
     The text is black or white, whichever reads better. */
  const HEAT = {
    dark: [[0, 38, 45, 53], [0.35, 31, 79, 86], [0.65, 24, 140, 132], [1, 94, 234, 200]],
    light: [[0, 226, 232, 235], [0.35, 160, 212, 205], [0.65, 52, 158, 148], [1, 6, 95, 88]],
  };
  const luminance = c => c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  function tileCss(p, theme) {
    p = Math.min(1, p);      // rounding can leave a certain tile a hair above 1
    const s = HEAT[theme], i = Math.max(1, s.findIndex(q => q[0] >= p)), a = s[i - 1], b = s[i], k = (p - a[0]) / (b[0] - a[0]);
    const c = [1, 2, 3].map(j => Math.round(a[j] + (b[j] - a[j]) * k));
    return `background:rgb(${c});color:${luminance(c) > 0.179 ? "#000" : "#fff"}`;
  }

  const pack = o => btoa(JSON.stringify(o)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const share = (stage, events) => pack({ s: { id: stage.id, pick: stage.pick, mask: stage.mask, pieces: stage.pieces }, e: events });
  /* The same board with every dig already paid for by someone else. */
  const freeze = events => events.filter(e => e.t !== "bomb" && e.t !== "det").map(e => e.t === "mark" ? e : { ...e, free: true });
  /* A shared board, or null. The sender's digs cost the receiver nothing. */
  function unshare(text) {
    try {
      const { s, e } = JSON.parse(atob(text.replaceAll("-", "+").replaceAll("_", "/")));
      if (!validStage(s) || !Array.isArray(e) || e.length > 200) return null;
      const events = freeze(e);
      return replay(s, events, { charges: 0, earned: 0, progress: 0 }) ? { stage: tidy(s), events } : null;
    } catch { return null; }
  }
  /* Every record of this device in one short string, for a link that moves them to another device.
     A chat app may cut a long link, so each event takes two to four characters, and a checksum
     finds a cut one. Records are { stage, events, det, from }. */
  const ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_", KINDS = ["empty", "found", "dig", "bomb", "use", "mark", "det"], RUN = 7;
  const num = (v, n) => { let s = ""; while (n--) { s = ABC[v & 63] + s; v >>= 6; } return s; };
  const checksum = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 262139; return num(h, 3); };
  const FIELDS = { empty: ["i"], found: ["i", "a", "b"], dig: ["i"], bomb: ["n"], use: ["n"], mark: ["i"] };
  const putDet = d => num(d.charges, 3) + num(d.earned, 3) + num(d.progress, 3);
  function packAll(records, goal) {
    let s = num(goal, 1) + num(records.length, 1);
    for (const { stage: q, events, det, from } of records) {
      s += num(q.id, 1) + num(q.pick, 2) + q.mask.padEnd(54, ".").replace(/.{6}/g, m => num(parseInt(m.replaceAll(".", "0").replaceAll("#", "1"), 2), 1));
      s += num(q.pieces.length, 1) + q.pieces.map(p => p.map(v => num(v, 1)).join("")).join("") + putDet(det) + num(from === undefined ? 0 : from === null ? 1 : from + 2, 1);
      let body = "", n = 0, run;
      for (const e of events) {
        if (e.run !== undefined && e.run !== run) { body += num(RUN, 1); n++; }
        run = e.run;
        body += num(KINDS.indexOf(e.t) + (e.free ? 8 : 0) + (e.mate ? 16 : 0) + (run !== undefined ? 32 : 0), 1) + (e.t === "det" ? putDet(e) : FIELDS[e.t].map(k => num(e[k], 1)).join("")); n++;
      }
      s += num(n, 2) + body;
    }
    return s + checksum(s) + "0";                                // ends in a digit: chat apps leave "-" and "_" out at the end of a link
  }
  /* { records, goal }, or null when the link is damaged. */
  function unpackAll(text) {
    const s = text.slice(0, -4);
    if (!/^[\w-]{6,}$/.test(text) || text.slice(-4) !== checksum(s) + "0") return null;
    let at = 0;
    const get = n => { let v = 0; while (n--) v = v * 64 + ABC.indexOf(s[at++]); return v; };
    const getDet = () => ({ charges: get(3), earned: get(3), progress: get(3) });
    const goal = get(1), records = [];
    for (let k = get(1); k > 0; k--) {
      const id = get(1), pick = get(2), mask = Array.from({ length: 9 }, () => get(1).toString(2).padStart(6, "0")).join("").slice(0, 49).replaceAll("0", ".").replaceAll("1", "#");
      const pieces = Array.from({ length: get(1) }, () => [get(1), get(1), get(1)]), stage = { id, pick, mask, pieces }, det = getDet(), f = get(1), events = [];
      let run;
      for (let n = get(2); n > 0; n--) {
        const c = get(1), t = KINDS[c & 7];
        if (!t) { run = events.length; continue; }
        const e = t === "det" ? { t, ...getDet() } : { t, ...Object.fromEntries(FIELDS[t].map(key => [key, get(1)])) };
        if (c & 8) e.free = true;
        if (c & 16) e.mate = true;
        if (c & 32) e.run = run;
        events.push(e);
      }
      if (at > s.length || !validStage(stage) || !validDetector(det) || records.some(r => r.stage.id === id) || !replay(stage, events, det)) return null;
      records.push({ stage, events, det, from: f ? f === 1 ? null : f - 2 : undefined });
    }
    return records.length && at === s.length ? { records, goal } : null;
  }
  return { SHAPES, STAGES, SETS, PICKS, LAST, need, validStage, validDetector, rect, fits, replay, clearTile, opener, flipBomb, salvage, builtIn, sameBoard, tidy, query, openingKey, rules, opening, TYPICAL, earnedBy, keysBy, costTo, carryValue, decide, decideByRule, tileCss, luminance, share, freeze, unshare, packAll, unpackAll };
})();
if (typeof module !== "undefined") module.exports = Game;
