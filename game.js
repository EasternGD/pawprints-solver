"use strict";
/* Stage data, and the event log every screen is derived from. No DOM. */
const Game = (() => {
  const SHAPES = [[1, 2], [1, 3], [1, 4], [2, 2], [2, 3], [2, 4], [3, 3]];
  // Pioneer Server footage. `save` is the simulated pickaxes one well-timed detector saves.
  const STAGES = [
    { id: 1, pick: 15, save: 4, mask: ".......|...#...|..###..|.#####.|..###..|...#...|.......", pieces: [[1, 2, 3]] },
    { id: 2, pick: 15, save: 11, mask: ".......|.#####.|.#####.|.##.##.|.#####.|.#####.|.......", pieces: [[1, 3, 2], [2, 2, 1]] },
    { id: 3, pick: 15, save: 15, mask: ".......|..#####|..#####|#######|#####..|#####..|.......", pieces: [[1, 2, 3], [3, 3, 1]] },
    { id: 4, pick: 20, save: 21, mask: "...#...|..###..|.#####.|#######|#######|#######|.......", pieces: [[1, 2, 1], [1, 3, 2], [2, 3, 1]] },
    { id: 5, pick: 20, save: 37, mask: "###.###|###.###|###.###|.......|###.###|###.###|###.###", pieces: [[1, 2, 2], [1, 3, 1], [2, 2, 2]] },
  ].map(s => ({ ...s, mask: s.mask.replaceAll("|", "") }));
  // The event has 24 stages. Costs come from the previous event, which matched stages 1 to 5.
  const PICKS = [15, 15, 15, 20, 20, 20, 25, 25, 25, 35, 35, 35, 70, 70, 70, 100, 100, 100, 150, 150, 150, 200, 200, 200], LAST = PICKS.length;
  const DETECTOR_NEED = [150, 240, 360];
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
  /* The longest part of a damaged log that still makes sense. */
  function salvage(stage, events, det) {
    let n = events.length;
    while (n && !replay(stage, events.slice(0, n), det)) n--;
    return events.slice(0, n);
  }
  /* Is this exactly the board we ship for its number? Players can change any stage. */
  const sameBoard = (a, b) => { const key = q => JSON.stringify([q.pick, q.mask, q.pieces.map(String).sort()]); return key(a) === key(b); };
  const builtIn = s => STAGES.some(q => q.id === s.id && sameBoard(q, s));
  const tidy = s => ({ id: s.id, pick: s.pick, mask: s.mask, pieces: s.pieces });
  const query = s => ({ cell: s.cell, rem: s.rem, marks: [...s.marks].filter(x => s.cell[x] === 0) });

  /* What to say about the detector. Means are in digs. */
  function verdict(opts) {
    const never = opts.find(o => o.when === Infinity), use = opts.filter(o => o !== never);
    if (!use.length) return { kind: "none", plan: never };
    let plan = use.reduce((a, b) => b.mean < a.mean ? b : a);
    const now = use.find(o => o.when === 0);
    if (now.mean - plan.mean < 0.25) plan = now;       // too close to be worth waiting for
    const save = never.mean - plan.mean;
    return save < 0.2 ? { kind: "skip", plan: never } : { kind: plan === now ? "now" : "wait", plan, save };
  }

  /* Detector uses carry over. The later stage worth keeping them for, or null when there are
     more uses than later stages that save more. saving is in pickaxes. */
  function keepFor(stage, charges, saving) {
    const better = stage.id ? STAGES.filter(q => q.id > stage.id && q.save > saving) : [];
    return better.length >= charges && better.length ? better.reduce((a, b) => b.save > a.save ? b : a) : null;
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
  return { SHAPES, STAGES, PICKS, LAST, need, validStage, validDetector, rect, fits, replay, clearTile, salvage, builtIn, sameBoard, tidy, query, verdict, keepFor, tileCss, luminance, share, freeze, unshare };
})();
if (typeof module !== "undefined") module.exports = Game;
