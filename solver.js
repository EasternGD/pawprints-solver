"use strict";
/* Pure solver, no DOM. Everything lives inside createSolver() so the page can turn it into
   a Web Worker from its own source text, which also works from file://.

   A query is { cell, rem, marks }:
     cell   49 numbers. 0 hidden, 1 empty, 2 located but buried, 3 dug treasure, 9 not diggable
     rem    treasures not located yet, [[short, long, count], ...]
     marks  hidden cells the detector marked, which must hold a treasure
     groups the same cells by detector use, [{ cells, min, max }, ...]. min and max say how many
            of them one hidden treasure can hold

   A detector marks three different treasures, one random tile each. With fewer than three left
   every one gets a mark and the spare marks go to random ones.

   heat() is adapted from dpSolve() in ClashOfCritterTreasureHuntSolver.
   Copyright 2026 Andy Jiang, PolyForm Noncommercial 1.0.0. Changes: irregular boards and
   detector marks. */
function createSolver() {
  const N = 7, M = 49, ENUM_LIMIT = 1500000, DP_STATE_LIMIT = 1500000, WORK_LIMIT = 40000000;
  const BOMBS = [0.40, 0.75, 0.91, 0.99];   // cumulative chance of at most 0, 1, 2, 3 tiles

  /* How likely the detector marks are if a treasure covers these cells. 0 when it cannot be there.
     A small treasure is the likelier owner of a mark, since each of its tiles is picked more often. */
  function weigher(groups) {
    const gs = (groups || []).map(g => { const on = new Uint8Array(M); for (const x of g.cells) on[x] = 1; return { on, min: g.min, max: g.max }; });
    return cs => {
      let w = 1;
      for (const g of gs) {
        let k = 0;
        for (const x of cs) k += g.on[x];
        if (k < g.min || k > g.max) return 0;
        while (k) w /= cs.length - --k;
      }
      return w;
    };
  }

  /* Exact chance per cell. total is the number of layouts. Scans rows top down. P[c] is how many more rows column c stays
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
    const memo = new Map(), W = [], C = [];      // state -> index. W sums the weights below it, C counts layouts
    let aborted = false;
    const weigh = weigher(q.groups), known = new Map();
    const weight = (r, c, ph, pw) => {
      if (!q.groups || !q.groups.length) return 1;
      const k = ((r * N + c) * 8 + ph) * 8 + pw;
      let w = known.get(k);
      if (w === undefined) { const cs = []; for (let i = 0; i < ph; i++) for (let j = 0; j < pw; j++) cs.push((r + i) * N + c + j); known.set(k, w = weigh(cs)); }
      return w;
    };

    // Every way to fill row r. occ lists the covered columns.
    function fill(r, c, P, counts, next, occ, w, cb) {
      if (c === N) { cb(next, counts, occ, w); return; }
      if (P[c] > 0) { next[c] = P[c] - 1; occ.push(c); fill(r, c + 1, P, counts, next, occ, w, cb); occ.pop(); return; }
      if (!must[r * N + c]) { next[c] = 0; fill(r, c + 1, P, counts, next, occ, w, cb); }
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
          const v = ok ? weight(r, c, ph, pw) : 0;
          if (!v) continue;
          counts[t]--;
          const base = occ.length;
          for (let cc = c; cc < c + pw; cc++) { next[cc] = ph - 1; occ.push(cc); }
          fill(r, c + pw, P, counts, next, occ, w * v, cb);
          occ.length = base;
          counts[t]++;
        }
      }
    }
    W.push(0, 1); C.push(0, 1);                  // 0 is a dead end, 1 is a finished layout
    function ways(r, P, counts) {
      if (aborted) return 0;
      if (r === N) return counts.every(v => v === 0) ? 1 : 0;
      const key = (r * Pmax + encP(P)) * cMax + encC(counts), seen = memo.get(key);
      if (seen !== undefined) return seen;
      let sum = 0, n = 0;
      fill(r, 0, P, counts, new Array(N).fill(0), [], 1, (np, nc, occ, w) => { const k = ways(r + 1, np.slice(), nc); sum += w * W[k]; n += C[k]; });
      const id = n ? W.push(sum) - 1 : 0;
      if (n) C.push(n);
      memo.set(key, id);
      if (memo.size > DP_STATE_LIMIT) aborted = true;
      return id;
    }
    const full = types.map(t => t[2]), zero = new Array(N).fill(0);
    const root = ways(0, zero, full.slice()), total = C[root];
    if (aborted) return null;
    if (!total) return { total, h };
    let cur = new Map([[0, { P: zero, counts: full, F: 1 }]]);
    for (let r = 0; r < N; r++) {
      const nxt = new Map();
      for (const s of cur.values()) fill(r, 0, s.P, s.counts.slice(), new Array(N).fill(0), [], 1, (np, nc, occ, w) => {
        const B = W[ways(r + 1, np, nc)];
        if (!B) return;
        const k = encP(np) * cMax + encC(nc);
        let e = nxt.get(k);
        if (!e) nxt.set(k, e = { P: np.slice(), counts: nc.slice(), F: 0 });
        e.F += s.F * w;
        for (const c of occ) h[r * N + c] += s.F * w * B / W[root];
      });
      cur = nxt;
    }
    return { total, h };
  }

  /* List every layout of the unlocated treasures. L holds T placement ids per layout.
     Marked cells are filled first: each needs exactly one treasure, so every layout comes up
     once and the search never walks boards that miss a mark. Null when it is too much work. */
  function enumerate(q, total) {
    const pl = [], lo = [], hi = [], types = [], weigh = weigher(q.groups), pw1 = [];
    for (const [a, b, n] of q.rem) {
      if (!n) continue;
      const from = pl.length;
      for (const [ph, pw] of a === b ? [[a, b]] : [[a, b], [b, a]])
        for (let r = 0; r + ph <= N; r++) for (let c = 0; c + pw <= N; c++) {
          const cs = [];
          let l = 0, u = 0;
          for (let i = 0; i < ph; i++) for (let j = 0; j < pw; j++) cs.push((r + i) * N + c + j);
          if (cs.some(x => q.cell[x] !== 0)) continue;
          const w = weigh(cs);
          if (!w) continue;
          pw1.push(w);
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
    // The weight of each layout, and the running sum to draw one by weight.
    const wt = new Float64Array(n).fill(1), sum = new Float64Array(n);
    for (let i = 0; i < n; i++) { for (let j = 0; j < T; j++) wt[i] *= pw1[L[i * T + j]]; sum[i] = wt[i] + (i ? sum[i - 1] : 0); }
    return { T, L, n, pl, cover, all, wt, sum, wbuf: new Float64Array(n), buf: new Int32Array(n), cache: new Map(), cell: Array.from(q.cell) };
  }

  /* Play one random layout to the end. Dig the likeliest cell each time, and spend one
     detector at each entry of `plan`: once that many of the unlocated treasures are found and
     dug out. Returns the number of paid digs. */
  function simulate(e, rootHeat, plan, rng) {
    const { T, L, pl, cover } = e, rnd = k => Math.floor(rng() * k);
    const owner = (l, x) => { const u = cover[x], o = l * T; for (let j = 0; j < T; j++) if (u[L[o + j]]) return L[o + j]; return -1; };
    let truth = 0;
    for (let b = e.n - 1, v = rng() * e.sum[b]; truth < b;) { const m = truth + b >> 1; if (e.sum[m] > v) b = m; else truth = m + 1; }
    const own = new Int16Array(M).fill(-1);
    for (let j = 0; j < T; j++) { const p = L[truth * T + j]; for (const x of pl[p]) own[x] = p; }
    const cell = e.cell.slice(), isT = x => own[x] >= 0 || e.cell[x] === 2;
    let S = e.all, n = e.n, wt = e.wt, found = 0, paid = 0, used = 0;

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

    /* One detector use. Every located treasure is dug out by now, so only hidden ones get marks. */
    const detect = () => {
      const left = [], on = new Uint8Array(M);
      for (let j = 0; j < T; j++) { const p = L[truth * T + j]; if (cell[pl[p][0]] === 0) left.push(pl[p].slice()); }
      const R = left.length, one = ts => { const t = ts[rnd(ts.length)]; on[t.splice(rnd(t.length), 1)[0]] = 1; return t; };
      const pool = left.slice();
      for (let k = 0; k < 3; k++) {
        if (pool.length) pool.splice(pool.indexOf(one(pool)), 1);
        else { const open = left.filter(t => t.length); if (open.length) one(open); }
      }
      const min = R <= 3 ? 1 : 0, max = Math.max(1, 4 - R), D = e.wbuf, like = new Float64Array(pl.length);
      for (let p = 0; p < pl.length; p++) {
        const cs = pl[p];
        let k = 0, w = 1;
        if (cell[cs[0]] === 0) { for (const x of cs) k += on[x]; if (k < min || k > max) w = 0; while (w && k) w /= cs.length - --k; }
        like[p] = w;
      }
      const marked = []; for (let x = 0; x < M; x++) if (on[x]) marked.push(x);
      narrow(l => {
        let w = wt[l];
        for (let j = 0; j < T && w; j++) w *= like[L[l * T + j]];
        if (!w || marked.some(x => owner(l, x) < 0)) return false;
        D[l] = w; return true;
      });
      wt = D;
    };

    for (;;) {
      if (used < plan.length && found >= plan[used] && found < T) {
        const b = cell.indexOf(2);
        if (b >= 0) { paid++; open(b); continue; }
        used++;
        detect();
      }
      if (found === T) return paid + closed(isT).length;
      let h = rootHeat;
      if (S !== e.all) {
        const c = new Float64Array(pl.length);
        let all = 0;
        for (let i = 0; i < n; i++) { const w = wt[S[i]]; all += w; for (let o = S[i] * T, j = 0; j < T; j++) c[L[o + j]] += w; }
        h = new Float64Array(M);
        for (let p = 0; p < pl.length; p++) if (c[p]) for (const x of pl[p]) h[x] += c[p] / all;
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
     each one is spent. One use finds three treasures, so the last is best with about three left
     and a third one only helps with more than six. */
  function plans(T, uses) {
    const out = [[]], late = Array.from({ length: T }, (_, k) => k);
    if (uses >= 1) for (const k of late) out.push([k]);
    if (uses >= 2) { for (const j of late) for (const k of late) if (k >= j && Math.abs(k - Math.max(0, T - 3)) <= 1) out.push([j, k]); }
    if (uses >= 3 && T > 6) out.push([Math.max(0, T - 9), T - 6, T - 3]);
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

  return { heat, enumerate, simulate, plans, advisor, ENUM_LIMIT };
}
if (typeof module !== "undefined") module.exports = { createSolver };
