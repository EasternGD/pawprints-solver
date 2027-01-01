"use strict";
/* Pure solver, no DOM. Everything lives inside createSolver() so the page can turn it into
   a Web Worker from its own source text, which also works from file://.

   A query is { cell, rem, marks }:
     cell   49 numbers. 0 hidden, 1 empty, 2 located but buried, 3 dug treasure, 9 not diggable
     rem    treasures not located yet, [[short, long, count], ...]
     marks  hidden cells the detector marked, which must hold a treasure

   A detector marks three random treasure tiles that are not dug yet.

   heat() is adapted from dpSolve() in ClashOfCritterTreasureHuntSolver.
   Copyright 2026 Andy Jiang, PolyForm Noncommercial 1.0.0. Changes: irregular boards and
   detector marks. */
function createSolver() {
  const N = 7, M = 49, ENUM_LIMIT = 1500000, DP_STATE_LIMIT = 1500000, WORK_LIMIT = 40000000;
  const BOMBS = [0.40, 0.75, 0.91, 0.99];   // cumulative chance of at most 0, 1, 2, 3 tiles

  /* Exact chance per cell. Scans rows top down. P[c] is how many more rows column c stays
     covered by a treasure placed above. Returns null when the board needs too many states. */
  function heat(q) {
    const types = q.rem.filter(t => t[2] > 0), T = types.length;
    const free = q.cell.map(v => v === 0), must = new Uint8Array(M);
    for (const x of q.marks) must[x] = 1;
    const h = new Float64Array(M);
    if (!T) return { total: q.marks.length ? 0 : 1, h };
    const oris = types.map(([a, b]) => a === b ? [[a, b]] : [[a, b], [b, a]]);
    const PB = Math.max(...types.map(t => t[1])), Pmax = PB ** N;
    const radix = types.map(t => t[2] + 1), cMax = radix.reduce((a, b) => a * b, 1);
    const encC = c => { let k = 0; for (let i = T - 1; i >= 0; i--) k = k * radix[i] + c[i]; return k; };
    const encP = P => { let k = 0; for (let i = N - 1; i >= 0; i--) k = k * PB + P[i]; return k; };
    const memo = new Map();
    let aborted = false;

    // Every way to fill row r. occ lists the covered columns.
    function fill(r, c, P, counts, next, occ, cb) {
      if (c === N) { cb(next, counts, occ); return; }
      if (P[c] > 0) { next[c] = P[c] - 1; occ.push(c); fill(r, c + 1, P, counts, next, occ, cb); occ.pop(); return; }
      if (!must[r * N + c]) { next[c] = 0; fill(r, c + 1, P, counts, next, occ, cb); }
      if (!free[r * N + c]) return;
      for (let t = 0; t < T; t++) {
        if (!counts[t]) continue;
        for (const [ph, pw] of oris[t]) {
          if (c + pw > N || r + ph > N) continue;
          let ok = true;
          for (let cc = c; cc < c + pw && ok; cc++) {
            if (P[cc]) ok = false;
            for (let rr = r; rr < r + ph && ok; rr++) if (!free[rr * N + cc]) ok = false;
          }
          if (!ok) continue;
          counts[t]--;
          const base = occ.length;
          for (let cc = c; cc < c + pw; cc++) { next[cc] = ph - 1; occ.push(cc); }
          fill(r, c + pw, P, counts, next, occ, cb);
          occ.length = base;
          counts[t]++;
        }
      }
    }
    function ways(r, P, counts) {
      if (aborted) return 0;
      if (r === N) return counts.every(v => v === 0) ? 1 : 0;
      const key = (r * Pmax + encP(P)) * cMax + encC(counts), seen = memo.get(key);
      if (seen !== undefined) return seen;
      let total = 0;
      fill(r, 0, P, counts, new Array(N).fill(0), [], (np, nc) => { total += ways(r + 1, np.slice(), nc); });
      memo.set(key, total);
      if (memo.size > DP_STATE_LIMIT) aborted = true;
      return total;
    }
    const full = types.map(t => t[2]), zero = new Array(N).fill(0);
    const total = ways(0, zero, full.slice());
    if (aborted) return null;
    if (!total) return { total, h };
    let cur = new Map([[0, { P: zero, counts: full, F: 1 }]]);
    for (let r = 0; r < N; r++) {
      const nxt = new Map();
      for (const s of cur.values()) fill(r, 0, s.P, s.counts.slice(), new Array(N).fill(0), [], (np, nc, occ) => {
        const B = ways(r + 1, np, nc);
        if (!B) return;
        const k = encP(np) * cMax + encC(nc);
        let e = nxt.get(k);
        if (!e) nxt.set(k, e = { P: np.slice(), counts: nc.slice(), F: 0 });
        e.F += s.F;
        for (const c of occ) h[r * N + c] += s.F * B / total;
      });
      cur = nxt;
    }
    return { total, h };
  }

  /* Treasures that sit in the same place in every layout. Digging them tells nothing new, so they
     count as located: the player keeps them for last, where a bomb may open them for free.
     Returns their corners and the query with them buried. ht is heat(q). */
  function settle(q, ht) {
    const placed = [], sure = x => q.cell[x] === 0 && ht.h[x] > 1 - 1e-9;
    if (ht.total) for (const [a, b] of q.rem) for (const [ph, pw] of a === b ? [[a, b]] : [[a, b], [b, a]])
      for (let r = 0; r + ph <= N; r++) for (let c = 0; c + pw <= N; c++) {
        const cs = [];
        for (let i = 0; i < ph; i++) for (let j = 0; j < pw; j++) cs.push((r + i) * N + c + j);
        if (!q.rem.some(t => t[0] === a && t[1] === b && t[2]) || !cs.every(sure)) continue;
        const next = { cell: Array.from(q.cell, (v, x) => cs.includes(x) ? 2 : v), rem: q.rem.map(t => t[0] === a && t[1] === b ? [a, b, t[2] - 1] : t), marks: q.marks.filter(x => !cs.includes(x)) };
        const same = heat(next);
        if (same && same.total === ht.total) { q = next; placed.push([cs[0], cs[cs.length - 1]]); }
      }
    return { placed, q };
  }

  /* List every layout of the unlocated treasures. L holds T placement ids per layout.
     Marked cells are filled first: each needs exactly one treasure, so every layout comes up
     once and the search never walks boards that miss a mark. Null when it is too much work. */
  function enumerate(q, total) {
    const pl = [], lo = [], hi = [], types = [];
    for (const [a, b, n] of q.rem) {
      if (!n) continue;
      const from = pl.length;
      for (const [ph, pw] of a === b ? [[a, b]] : [[a, b], [b, a]])
        for (let r = 0; r + ph <= N; r++) for (let c = 0; c + pw <= N; c++) {
          const cs = [];
          let l = 0, u = 0;
          for (let i = 0; i < ph; i++) for (let j = 0; j < pw; j++) cs.push((r + i) * N + c + j);
          if (cs.some(x => q.cell[x] !== 0)) continue;
          for (const x of cs) x < 25 ? l |= 1 << x : u |= 1 << (x - 25);
          pl.push(cs); lo.push(l); hi.push(u);
        }
      types.push({ from, to: pl.length, left: n });
    }
    const T = types.reduce((a, t) => a + t.left, 0), L = new Uint16Array(T * total), pick = new Array(T);
    const onMark = q.marks.map(x => types.map(t => { const r = []; for (let p = t.from; p < t.to; p++) if (pl[p].includes(x)) r.push(p); return r; }));
    let n = 0, work = 0;
    function rest(d, l, u, t, p) {
      if (d === T) { for (let i = 0; i < T; i++) L[n * T + i] = pick[i]; n++; return; }
      while (!types[t].left) p = types[++t].from;
      const g = types[t];
      g.left--;
      for (p = Math.max(p, g.from); p < g.to && work <= WORK_LIMIT; p++) {
        work++;
        if (lo[p] & l || hi[p] & u) continue;
        pick[d] = p;
        rest(d + 1, l | lo[p], u | hi[p], t, p + 1);
      }
      g.left++;
    }
    (function marks(d, l, u, k) {
      while (k < q.marks.length && (q.marks[k] < 25 ? l >> q.marks[k] & 1 : u >> (q.marks[k] - 25) & 1)) k++;
      if (k === q.marks.length) { rest(d, l, u, 0, 0); return; }
      types.forEach((g, t) => {
        if (!g.left) return;
        g.left--;
        for (const p of onMark[k][t]) {
          if (++work > WORK_LIMIT) break;
          if (lo[p] & l || hi[p] & u) continue;
          pick[d] = p;
          marks(d + 1, l | lo[p], u | hi[p], k + 1);
        }
        g.left++;
      });
    })(0, 0, 0, 0);
    if (work > WORK_LIMIT) return null;
    const cover = Array.from({ length: M }, () => new Uint8Array(pl.length));
    pl.forEach((cs, p) => cs.forEach(x => { cover[x][p] = 1; }));
    const all = new Int32Array(n);
    for (let i = 0; i < n; i++) all[i] = i;
    return { T, L, n, pl, cover, all, buf: new Int32Array(n), cache: new Map(), cell: Array.from(q.cell) };
  }

  /* Play one random layout to the end. Dig the likeliest cell each time, and spend one
     detector at each entry of `plan`: once that many of the unlocated treasures are found and
     dug out. Returns the number of paid digs. */
  function simulate(e, rootHeat, plan, rng) {
    const { T, L, pl, cover } = e, rnd = k => Math.floor(rng() * k);
    const owner = (l, x) => { const u = cover[x], o = l * T; for (let j = 0; j < T; j++) if (u[L[o + j]]) return L[o + j]; return -1; };
    const truth = rnd(e.n), own = new Int16Array(M).fill(-1);
    for (let j = 0; j < T; j++) { const p = L[truth * T + j]; for (const x of pl[p]) own[x] = p; }
    const cell = e.cell.slice(), isT = x => own[x] >= 0 || e.cell[x] === 2;
    let S = e.all, n = e.n, found = 0, paid = 0, used = 0;

    const narrow = keep => { const D = e.buf; let m = 0; for (let i = 0; i < n; i++) if (keep(S[i])) D[m++] = S[i]; S = D; n = m; };
    const reveal = (x, p) => {
      const keep = l => owner(l, x) === p;
      if (S !== e.all) return narrow(keep);
      const k = x * 1024 + p + 1;             // the first dig is shared by most runs, so keep its result
      let c = e.cache.get(k);
      if (!c) { narrow(keep); e.cache.set(k, c = S.slice(0, n)); }
      S = c; n = c.length;
    };
    const open = x => {
      if (cell[x] === 2) { cell[x] = 3; return; }
      const p = own[x];
      if (p < 0) cell[x] = 1; else { for (const y of pl[p]) if (cell[y] === 0) cell[y] = 2; cell[x] = 3; found++; }
      reveal(x, p);
    };
    const closed = f => { const r = []; for (let x = 0; x < M; x++) if ((cell[x] === 0 || cell[x] === 2) && f(x)) r.push(x); return r; };

    for (;;) {
      if (used < plan.length && found >= plan[used] && found < T) {
        const b = cell.indexOf(2);
        if (b >= 0) { paid++; open(b); continue; }
        used++;
        const u = closed(isT);
        for (let k = 0; k < 3 && u.length; k++) { const x = u.splice(rnd(u.length), 1)[0]; narrow(l => owner(l, x) >= 0); }
      }
      if (found === T) return paid + closed(isT).length;
      let h = rootHeat;
      if (S !== e.all) {
        const c = new Int32Array(pl.length);
        for (let i = 0; i < n; i++) for (let o = S[i] * T, j = 0; j < T; j++) c[L[o + j]]++;
        // Certain in every layout left: located, and kept for last like in settle().
        let more = false;
        for (let p = 0; p < pl.length; p++) if (c[p] === n && cell[pl[p][0]] === 0) { for (const x of pl[p]) cell[x] = 2; found++; more = true; }
        if (more) continue;
        h = new Float64Array(M);
        for (let p = 0; p < pl.length; p++) if (c[p]) for (const x of pl[p]) h[x] += c[p] / n;
      }
      let best = -1, ties = [];
      for (let x = 0; x < M; x++) if (cell[x] === 0) {
        if (h[x] > best + 1e-9) { best = h[x]; ties = [x]; } else if (h[x] > best - 1e-9) ties.push(x);
      }
      const x = ties[rnd(ties.length)];
      paid++; open(x);
      if (own[x] < 0) {
        const r = rng();
        for (let k = BOMBS.filter(b => r >= b).length; k > 0; k--) { const u = closed(() => true); if (u.length) open(u[rnd(u.length)]); }
      }
    }
  }

  /* The plans worth comparing with up to `uses` detectors for T treasures. A plan lists when
     each one is spent. Some at once and the rest later covers what won in full-game runs. */
  function plans(T, uses) {
    const out = [[]], late = Array.from({ length: T }, (_, k) => k);
    if (uses >= 1) for (const k of late) out.push([k]);
    if (uses >= 2) { for (const j of late) for (const k of late) if (k >= j) out.push([j, k]); }
    if (uses >= 3) { for (const k of late.slice(1)) out.push([0, 0, k], [0, k, k]); if (T > 2) out.push([0, Math.round(T / 3), Math.min(T - 1, Math.round(2 * T / 3))]); }
    return out;
  }
  /* A small seeded generator, so every plan in a round plays the same layout. */
  const seeded = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* Compare plans. `save` is the digs a plan saves over never using one. Returns a stepper, so
     the caller decides how long to run and can drop it when the board changes. */
  function advisor(q, ht, uses, rng = Math.random) {
    const T = q.rem.reduce((a, t) => a + t[2], 0);
    if (!T || !ht.total || ht.total > ENUM_LIMIT) return null;
    const e = enumerate(q, ht.total);
    if (!e) return null;
    const opts = plans(T, Math.min(uses, 3)).map(plan => ({ plan, n: 0, sum: 0, saved: 0, sq: 0, mean: 0, save: 0, err: Infinity, live: true })), never = opts[0];
    let next = 0, seed = 0, base = 0;
    return {
      opts,
      step(ms, now = () => performance.now()) {
        const t0 = now();
        do {
          const o = opts[next];
          if (!next) seed = Math.floor(rng() * 2 ** 32);
          if (o.live) {
            const v = simulate(e, ht.h, o.plan, seeded(seed)), d = next ? base - v : v;
            if (!next) base = v;
            o.n++; o.sum += v; o.mean = o.sum / o.n; o.saved += d; o.sq += d * d;
            const m = o.saved / o.n;
            if (o !== never) o.save = m;
            o.err = o.n < 20 ? Infinity : 1.96 * Math.sqrt(Math.max(0, o.sq / o.n - m * m) / o.n);
          }
          next = (next + 1) % opts.length;
        } while (now() - t0 < ms);
        // Stop spending time on plans clearly worse than another with as many uses.
        for (const o of opts) if (o !== never && o.live && o.n >= 40) {
          const best = opts.reduce((a, b) => b.plan.length === o.plan.length && (!a || b.save > a.save) ? b : a, null);
          if (o.save + o.err < best.save - best.err) o.live = false;
        }
        return opts.every(o => !o.live || o.err < 0.2);
      },
    };
  }

  return { heat, settle, enumerate, simulate, plans, advisor, ENUM_LIMIT };
}
if (typeof module !== "undefined") module.exports = { createSolver };
