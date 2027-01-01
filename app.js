"use strict";
(() => {
  // Every third stage gives a key.
  const GOALS = [3, 6, 9, 12, 15, 18, 21, 24];
  /* Older saves and links hold goals that are no longer offered, 4, 8, 16 and 20. Take the nearest. */
  const goalOf = v => Number.isInteger(v) && v > 0 ? GOALS.reduce((a, n) => Math.abs(n - v) < Math.abs(a - v) ? n : a) : goal;
  const KEY = "pawprints.v1", D0 = { charges: 0, earned: 0, progress: 0 }, app = document.getElementById("app");
  const copy = o => JSON.parse(JSON.stringify(o));
  let stage = Game.STAGES[0], events = [], det = { ...D0 };       // det is the detector when the stage began
  let others = {};                                               // records of the other stages by id: { stage, events, det, from }
  let from;                                                      // the stage det was carried over from. null when the player typed det
  let theme = "dark", lang = /^zh/i.test(navigator.language || "") ? "zh-Hant" : "en";
  let g, odds = null, advice = null;                             // derived state, and the solver's answers for it
  let goal = 12, mate = false, more = false, note = null, picked = null, drag = null, form = null;
  let held = false, stale = null;                                // a pressed pointer, and what waits to be redrawn
  let noStore = false;                                           // storage is off

  const t = (k, p = {}) => I18N[lang][k].replace(/\{(\w+)\}/g, (_, n) => p[n]);
  /* Id 0 is a custom board from an older save or link. */
  const boardOf = id => id === stage.id ? stage : others[id] ? others[id].stage : Game.STAGES.find(s => s.id === id);
  const stageName = id => { const s = boardOf(id); return id ? t("stage", { n: id }) + (!s ? t("unset") : id <= Game.STAGES.length && !Game.builtIn(s) ? t("changed") : "") : t("custom"); };
  const shape = p => `${p[0]}×${p[1]}`;
  /* The same treasure drawn as tiles. */
  const icon = p => `<span class="tre" role="img" aria-label="${shape(p)}" title="${shape(p)}" style="grid-template-columns:repeat(${p[1]},9px)">${"<i></i>".repeat(p[0] * p[1])}</span>`;

  /* ---- storage ---- */
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ stage, events, det, from, others, goal, lang, theme })); noStore = false; } catch { noStore = true; } }
  function load() {
    let text = null, d = null;
    try { text = localStorage.getItem(KEY); } catch { /* save() reports it */ }
    if (text === null) return;
    try { d = JSON.parse(text); } catch { /* reported below */ }
    d = d || {};
    if (Object.hasOwn(I18N, d.lang)) lang = d.lang;
    if (d.theme === "light") theme = "light";
    goal = goalOf(d.goal);
    // Keep every part that is still good, and say so when something was not.
    let whole = true;
    const read = r => {
      if (!r || !Game.validStage(r.stage)) { whole = false; return null; }
      const okDet = Game.validDetector(r.det), out = { stage: Game.tidy(r.stage), det: okDet ? r.det : { ...D0 }, events: [], from: r.from === null || Number.isInteger(r.from) ? r.from : undefined };
      if (Array.isArray(r.events)) out.events = Game.salvage(out.stage, r.events, out.det);
      if (!okDet || !Array.isArray(r.events) || out.events.length < r.events.length) whole = false;
      return out;
    };
    const now = read(d);
    if (now) ({ stage, events, det, from } = now); else if (Game.validDetector(d.det)) det = d.det;
    for (const r of Object.values(d.others || {})) {
      const o = read(r);
      if (o && o.stage.id !== stage.id && !others[o.stage.id]) others[o.stage.id] = o; else whole = false;
    }
    if (!whole) note = { k: now || Object.keys(others).length ? "recovered" : "lostSave", bad: true };
  }

  /* ---- solver worker, built from source text so file:// works ---- */
  const boot = () => {
    const S = createSolver();
    let job = 0;
    onmessage = ({ data: { id, q, uses, check, known } }) => {
      if (check) { const h = S.heat(check); postMessage({ checked: h ? h.total > 0 ? "ok" : "badFit" : "badComplex" }); return; }
      job = id;                                                  // also stops the advice for the board before
      if (!q) return;
      const h = S.heat(q);
      const now = h && S.settle(q, h);
      postMessage({ id, odds: h ? { ...h, placed: now.placed } : { failed: true } });
      if (!h || known) return;
      const a = S.advisor(now.q, now.placed.length ? S.heat(now.q) : h, uses);
      if (!a) { postMessage({ id, advice: { rule: h.total > 1 }, done: true }); return; }
      const t0 = performance.now();
      let told = false;                                          // a slow phone gets the general rule while it waits
      (function run() {
        if (job !== id) return;
        const done = a.step(60) || performance.now() - t0 > 6000, ready = a.opts.every(o => o.n >= 20);
        if (!ready && !told && performance.now() - t0 > 2000) { told = true; postMessage({ id, advice: { rule: true } }); }
        if (ready) postMessage({ id, advice: { opts: a.opts.map(({ plan, save, mean }) => ({ plan, save, mean })) }, done });
        if (!done) setTimeout(run, 0);
      })();
    };
  };
  const worker = new Worker(URL.createObjectURL(new Blob([`"use strict";${createSolver};(${boot})()`], { type: "text/javascript" })));
  let job = 0;
  /* Answers for boards already worked out, so undo and switching stages do not start over. */
  const seen = new Map(), plans = createSolver().plans;
  // A browser may still hold an older index.html that does not load openings.js.
  const shipped = typeof OPENINGS === "undefined" ? {} : OPENINGS.boards;
  let asked = "";
  function keep() {
    seen.delete(asked); seen.set(asked, { odds, advice });
    if (seen.size > 200) seen.delete(seen.keys().next().value);
  }
  /* Can the treasures fit this empty board, and can the solver handle it? Slow for rich sets, so the worker does it. */
  const checks = [];                                             // callbacks, answered in order
  function check(s, done) { checks.push(done); worker.postMessage({ check: Game.query(Game.replay(s, [], D0)) }); }
  worker.onmessage = ({ data }) => {
    if (data.checked) { checks.shift()(data.checked); return; }
    if (data.id !== job) return;
    if (data.odds) { odds = data.odds; stale = "all"; } else { advice = data.advice; stale = stale || "advice"; }
    if (odds && (data.done || advice && advice.ready)) keep();
    refresh();
  };
  /* Answers keep arriving while the player works. Never replace elements under a pressed
     pointer or an open form, or the click and the typing are lost. */
  function refresh() {
    if (!stale || held || form) return;
    if (stale === "all") render();
    else { const c = app.querySelector(".next"); if (c && !g.won) { c.outerHTML = nextCard(); document.getElementById("board").className = "grid " + focusOn(); } }
    stale = null;
  }
  const fingers = new Set();
  let multi = false;                                             // more than one finger went down: not a dig until all are up
  addEventListener("pointerdown", e => {
    held = true;
    if (e.isPrimary) { fingers.clear(); multi = false; }
    fingers.add(e.pointerId);
    if (fingers.size > 1) { multi = true; cancelDrag(); }
  }, true);
  for (const k of ["pointerup", "pointercancel"]) addEventListener(k, e => { fingers.delete(e.pointerId); setTimeout(() => { if (!fingers.size) { held = false; refresh(); } }, 0); }, true);
  worker.onerror = () => { note = { k: "crash", bad: true }; render(); };

  function update() {
    g = Game.replay(stage, events, det); cancelDrag();
    picked = null;
    const q = Game.query(g), uses = Math.min(3, g.det.charges);
    asked = JSON.stringify([q, uses]);
    const hit = seen.get(asked), opts = hit ? null : Game.opening(shipped, plans, q, uses);
    odds = hit ? hit.odds : null; advice = hit ? hit.advice : opts && { opts, ready: true };
    save(); render();
    worker.postMessage(hit ? { id: ++job } : { id: ++job, q, uses, known: !!opts });
  }
  /* A log that does not replay is never kept. */
  function push(e) {
    const log = [...events, mate && e.t !== "bomb" && e.t !== "det" ? { ...e, mate } : e];
    if (Game.replay(stage, log, det)) { events = log; note = null; update(); }
  }
  /* One step back. Tiles recorded with one tap share a run and go back together. */
  function undo() {
    if (!events.length) return;
    const { run } = events.at(-1);
    let n = events.length - 1;
    while (run !== undefined && n && events[n - 1].run === run) n--;
    events = events.slice(0, n); note = null; update();
  }
  const stash = () => { others[stage.id] = { stage, events, det, from }; };
  /* Switch stage. Each stage keeps its record. The Detector carries over to later stages, and a
     fix in the stage it came from reaches the next one. */
  function go(s) {
    const S = stage.id, end = g.det;
    stash();
    let r = others[s.id];
    if (!r) r = { stage: copy(s), events: [], det: end, from: S < s.id ? S : undefined };
    else if (S < s.id && (r.from === S || (!r.events.length && r.from !== null))) r = { ...r, det: end, from: S };
    delete others[s.id];
    ({ stage, events, det, from } = r);
    note = null; form = null; mate = false; update();
  }
  /* Put a new board in its stage's place. */
  function replace(s, evs) {
    const d = g.det;
    if (s.id !== stage.id) stash();
    delete others[s.id];
    for (const r of Object.values(others)) if (r.from === s.id) r.from = undefined;
    start(s, d); events = evs; from = undefined; update();
  }
  /* Would replacing stage id lose something? */
  const holds = s => { const r = s.id === stage.id ? { stage, events } : others[s.id]; return !!r && (r.events.length > 0 || !(Game.builtIn(r.stage) || Game.sameBoard(r.stage, s))); };
  /* Go to stage id. A stage nobody has drawn yet opens the editor, and cancel stays here. */
  function visit(id) {
    const s = boardOf(id);
    if (id === stage.id) render(); else if (s) go(s);
    else { form = { s: { id, pick: Game.PICKS[id - 1], mask: "#".repeat(49), pieces: [] }, fresh: true }; render(); scrollTo(0, 0); }
  }
  /* The stage without its digs. A Detector correction outlives them. */
  function restart(s) {
    // Later stages were played before this one, in an earlier round. Their Detector numbers
    // are out of date, so they take over what comes out of this round instead.
    for (const r of Object.values(others)) if (s.id && r.stage.id > s.id) { r.events = r.events.filter(e => e.t !== "det"); r.from = r.stage.id - 1; }
    const fix = events.findLast(e => e.t === "det");
    if (fix) from = null;
    start(s, fix ? { charges: fix.charges, earned: fix.earned, progress: fix.progress } : det);
  }
  /* A new team: no digs and no Detector anywhere. Boards the player drew for the stages that are not built in stay. */
  function fresh() {
    stash();
    others = Object.fromEntries(Object.values(others).filter(r => !r.stage.id || r.stage.id > Game.STAGES.length).map(r => [r.stage.id, { stage: r.stage, events: [], det: { ...D0 }, from: undefined }]));
    from = undefined; start(Game.STAGES[0], { ...D0 });
  }
  function start(s, d) { stage = copy(s); events = []; det = d; note = null; form = null; mate = false; update(); }

  /* Treasures the odds have pinned down count as located. The record stays as the player made it. */
  function settle() {
    if (g.pinned || !odds || !odds.placed) return;
    g.pinned = new Map();
    for (const [a, b] of odds.placed) {
      const { cells, size } = Game.rect(a, b);
      for (const x of cells) { g.cell[x] = 2; g.pinned.set(x, { a, b }); }
      g.rem.find(p => p[0] === size[0] && p[1] === size[1])[2]--;
      g.found.push(cells); g.toFind--; g.buried += cells.length;
    }
  }
  const dug = x => g.pinned && g.pinned.has(x) ? { t: "found", i: x, ...g.pinned.get(x) } : { t: "dig", i: x };

  /* ---- views ---- */
  function cells() {
    const top = odds && odds.h ? Math.max(...odds.h.map((v, x) => g.cell[x] === 0 ? v : 0)) : 0;
    return g.cell.map((v, x) => {
      let cls = `c v${v}`, text = ["", "✕", "⛏", "✓"][v] || "", css = "";
      if (v === 0 && odds && odds.total) {
        const p = odds.h[x];
        text = Math.round(p * 100);
        css = Game.tileCss(p, theme);
        if (top > 0 && p > top - 1e-9 && g.toFind) cls += " best";
      }
      if (g.marks.has(x) && v !== 3) cls += " mark";
      if (x === picked) cls += " picked";
      return `<div class="${cls}" data-x="${x}" style="${css}">${text}</div>`;
    }).join("");
  }
  /* When a plan spends its Detectors, counted from the start of the stage: "now, after treasure 3 ×2". */
  const moments = p => [...new Set(p)].map(k => (k ? t("after", { k: k + g.found.length }) : t("now")) + (p.filter(x => x === k).length > 1 ? " ×" + p.filter(x => x === k).length : "")).join(lang === "en" ? ", " : "、");
  /* The best plan for each number of uses. */
  function compare(opts, plan) {
    const rows = [0, 1, 2, 3].map(n => opts.filter(o => o.plan.length === n).reduce((a, o) => !a || o === plan || (a !== plan && o.save > a.save) ? o : a, null)).filter(Boolean), max = Math.max(...rows.map(o => o.mean));
    return `<details ${more ? "open" : ""}><summary>${t("compare")}</summary>${rows.map(o => `<div class="cmp ${o === plan ? "win" : ""}"><span>${o.plan.length ? t("uses", { n: o.plan.length, w: moments(o.plan) }) : t("never")}</span><i style="width:${o.mean / max * 100}%"></i><span>${t("picks", { n: Math.round(o.mean * stage.pick) })}</span></div>`).join("")}</details>`;
  }
  /* The Detector advice, weighed against later stages up to the player's goal. */
  function plan() {
    const carry = Game.carryValue(stage, g, Math.max(goal, stage.id));
    if (advice.opts) return Game.decide(advice.opts, g.det.charges, stage.pick, carry);
    return { ...Game.decideByRule(stage, g, events.filter(e => e.t === "use" && !e.free).length, carry), rule: true };
  }
  const advised = () => advice && (advice.opts || advice.rule);
  /* A certain tile has to be dug anyway and tells more for free, so it comes before any Detector talk. */
  const sure = () => !!odds && odds.total > 0 && odds.h.some((v, x) => g.cell[x] === 0 && v > 1 - 1e-9);
  /* Which tiles the frame points at, so the board never disagrees with the next step. */
  function focusOn() {
    if (!g.toFind) return "buried";
    if (!advised() || sure() || plan().kind !== "now") return "";
    return g.buried ? "buried" : "none";
  }
  function nextCard() {
    const lines = [], can = g.det.charges > 0 || mate;
    let head, use = false, all = "", extra = "";
    if (!g.toFind) {
      head = t("digRest", { n: g.buried });
      if (following()) { lines.push(t("digRestCost", { n: finished().spent })); extra = `<div class="row"><button class="primary" data-a="next">${t("nextStage")}</button></div>`; }
      else extra = digAll();
    }
    else {
      const best = odds && odds.total ? Math.max(...odds.h.map((v, x) => g.cell[x] === 0 ? v : 0)) : null;
      head = best === null ? "…" : t("digBest", { p: Math.round(best * 100) });
      if (sure()) { if (advice && advice.opts) lines.push(t("estimate", { n: Math.round(plan().plan.mean * stage.pick) })); }
      else if (advised()) {
        const v = plan(), s = Math.round((v.save || 0) * stage.pick), p = v.plan;
        if (v.kind === "now" && g.buried) { head = t("digFirst", { n: g.buried }); lines.push(t("digFirstWhy")); all = digAll(); }
        else if (v.kind === "now") { head = t("useNow"); use = true; }
        else if (v.kind === "wait") lines.push(t("wait", { k: v.rule ? v.k : p.plan[0] }));
        else if (v.kind === "keep") lines.push(v.rule ? t("keepRule") : t("keep", { s, l: Math.round(v.later) }));
        else if (v.kind === "skip") lines.push(t("skip"));
        if (v.rule) { if (v.kind !== "none") lines.push(t("byRule")); }
        else {
          if (v.kind === "now" || v.kind === "wait") lines.push(p.plan.length > 1 ? t("planMany", { n: p.plan.length, w: moments(p.plan), s }) : t("planOne", { s }));
          lines.push(t("estimate", { n: Math.round(p.mean * stage.pick) }));
          if (v.kind !== "none") extra = compare(advice.opts, p);
        }
      }
      else if (odds && odds.total) lines.push(t("thinking"));
      if (g.buried && focusOn() === "") lines.push(t("keepBuried"));
      if (can && !g.marking) extra = `<div class="row"><button data-a="use" class="${use ? "primary" : ""}">${t(mate ? "usedMate" : "used")}</button></div>` + extra;
    }
    return `<section class="card next"><p class="small">${t("next")}</p><h2>${head}</h2>${lines.map(l => `<p class="small">${l}</p>`).join("")}${all}${extra}</section>`;
  }
  /* Records every ⛏ tile at once. Not while the tiles a bomb opened are still being recorded. */
  const digAll = () => g.bombs || g.marking ? "" : `<div class="row"><button class="primary" data-a="digAll">${t("digAll", { n: g.buried })}</button></div>`;
  function below() {
    let out = "";
    if (odds && odds.failed) out += `<p class="note bad">${t("tooComplex")}</p>`;
    else if (odds && !odds.total) out += `<p class="note bad">${t("contradiction")}</p>`;
    if (note) out += `<p class="note ${note.bad ? "bad" : ""}" role="status">${t(note.k)}</p>`;
    const e = picked === null ? null : Game.opener(events, picked);
    if (e) out += `<section class="card"><b>${t(e.free ? "byBomb" : "byHand")}</b><p class="small">${t("flipHint")}</p><div class="row"><button data-a="flip">${t(e.free ? "toHand" : "toBomb")}</button></div></section>`;
    return out + (g.won ? "" : waiting());
  }
  /* What the board is waiting for before the next dig. */
  function waiting() {
    if (g.marking) return `<section class="card"><b>${t("marking", { n: g.marking })}</b><p class="small">${t("markingHint")}</p></section>`;
    if (g.askBomb) return `<section class="card"><b>${t("askBomb")}</b><p class="small">${t("askBombHint")}</p><div class="row">${[1, 2, 3, 4].map(n => `<button data-bomb="${n}">${n}</button>`).join("")}</div></section>`;
    if (g.bombs) return `<section class="card"><b>${t("bombs", { n: g.bombs })}</b><p class="small">${t("bombsHint")}</p></section>`;
    return "";
  }
  const following = () => stage.id && stage.id < Game.LAST ? stage.id + 1 : 0;
  /* This stage with every located tile dug. Those digs are certain, and they fill the Detector. */
  const rest = () => {
    const begun = new Set();                                     // a pinned treasure is found at its first tile, then dug
    return g.cell.flatMap((v, x) => {
      if (v !== 2) return [];
      const p = g.pinned && g.pinned.get(x), first = p && !begun.has(p.a);
      if (p) begun.add(p.a);
      return [{ ...(first ? dug(x) : { t: "dig", i: x }), free: mate, run: events.length, ...(mate && { mate }) }];
    });
  };
  const finished = () => Game.replay(stage, [...events, ...rest()], det);
  /* One tap per treasure set known for this stage. It brings back the whole built-in board, so it also undoes any edit. */
  const preset = i => ({ ...copy(Game.STAGES.find(s => s.id === stage.id)), pieces: copy(Game.SETS[stage.id][i]) });
  function sets() {
    const all = Game.SETS[stage.id] || [], on = all.findIndex((_, i) => Game.sameBoard(preset(i), stage));
    // The set in play counts down. A board that matches no known set shows its own count beside them.
    const live = p => { const n = g.rem.find(r => shape(r) === shape(p))[2]; return n ? `<span class="n"><b>${t("left", { n })}</b> / ${p[2]}</span>` : `<span class="n done">${t("allFound")}</span>`; };
    const row = (ps, text) => ps.map(p => `<span>${icon(p)}</span>${text(p)}`).join("");
    return `<div class="sets">${all.length ? `<span class="small">${t("sets")}</span>` : ""}${all.map((ps, i) => `<button data-set="${i}" class="set ${i === on ? "on" : ""}" aria-pressed="${i === on}">${row(ps, i === on ? live : p => `<span>${t("setItem", { n: p[2] })}</span>`)}</button>`).join("")}${on < 0 ? `<div class="set own">${row(stage.pieces, live)}</div>` : ""}<span class="spent">${t("spent", { n: g.spent })}</span></div>`;
  }
  function wonCard() {
    return `<section class="card next"><h2>${t("won", { n: g.spent })}</h2><div class="row"><button class="primary" data-a="next">${following() ? t("nextStage") : t("edit")}</button></div></section>`;
  }
  const field = (k, id, v, max) => `<label class="f"><span>${t(k)}</span><input id="${id}" type="number" inputmode="numeric" min="0" max="${max}" value="${v}"></label>`;
  function editor() {
    const { s } = form, maps = [...Game.STAGES.map(q => [t("stage", { n: q.id }), q.mask]), [t("full"), "#".repeat(49)]];
    return `<div class="edit"><h1>${s.id ? t("stage", { n: s.id }) : t("custom")}${lang === "en" ? ": " : "："}${t(form.fresh ? "pickBoard" : "edit")}</h1><p class="small">${t(form.fresh ? "freshHint" : "editHint")}</p>
      <div class="maps">${maps.map(([n, m], i) => `<button data-map="${i}" aria-pressed="${m === s.mask}" class="${m === s.mask ? "on" : ""}"><span class="mini">${[...m].map(c => `<i class="${c === "#" ? "on" : ""}"></i>`).join("")}</span>${n}</button>`).join("")}</div><div class="grid" style="margin-top:10px">${[...s.mask].map((c, x) => `<div class="c v${c === "#" ? 0 : 9}" data-x="${x}"></div>`).join("")}</div>
      ${field("pickCost", "pick", s.pick, 999)}<p style="margin-top:12px"><b>${t("treasures")}</b></p>
      ${Game.SHAPES.map((q, i) => { const p = s.pieces.find(z => shape(z) === shape(q)); return `<div class="step"><span>${icon(q)}${shape(q)}</span><span><button data-dec="${i}" aria-label="${shape(q)} -">−</button><b>${p ? p[2] : 0}</b><button data-inc="${i}" aria-label="${shape(q)} +">+</button></span></div>`; }).join("")}
      ${form.err ? `<p class="note bad">${t(form.err)}</p>` : ""}<div class="row"><button data-a="cancel">${t("cancel")}</button><button class="primary" data-a="saveStage" ${form.busy ? "disabled" : ""}>${t(form.busy ? "checking" : "save")}</button></div></div>`;
  }
  /* The Detector, redrawn to the game's proportions so its parts show where the ring ends. */
  const DETECTOR = `<path d="M77 34C74 6 84-3 98-3s24 9 21 37z"/><path fill="#a5a3a5" d="M84 27h28v9H84z"/><ellipse cx="98" cy="14" rx="18" ry="13" fill="#e9e7e9"/><ellipse cx="90" cy="9" rx="7" ry="5" fill="#fff"/>
      <circle cx="99" cy="100" r="71"/><circle cx="99" cy="100" r="67" fill="#a9a7a9"/><path fill="#e9e7e9" d="M99 100L32 96A67 67 0 0 1 130 41z"/><path fill="#fff" d="M99 100L41 66A67 67 0 0 1 72 39z"/><path fill="#8e8c8e" d="M99 100L125 162A67 67 0 0 1 103 167z"/><path fill="#6f6d70" d="M145 130q5-4 11 3q0 5-6 3zM139 139q4-2 6 2q-3 4-6 1z"/>
      <circle cx="99" cy="100" r="53" fill="#2b2d3f"/><circle cx="99" cy="100" r="46" fill="#4aa12f"/><circle cx="99" cy="100" r="39.5" fill="#3a7a22"/>
      <path stroke="#86cf63" stroke-width="4.5" d="M85 63v74M110 63v74M62 87.5h74M62 112h74"/><ellipse cx="78" cy="68" rx="10" ry="6" fill="#b9f27c" transform="rotate(-30 78 68)"/><ellipse cx="66" cy="80.5" rx="4.5" ry="3.5" fill="#b9f27c"/>
      <path fill="#e8645a" stroke="#a92a22" stroke-width="5" stroke-linejoin="round" d="M98 91.5L107.5 107h-19z"/><g fill="#f8c445"><circle cx="115" cy="81" r="4.7"/><circle cx="74" cy="109" r="4.7"/><circle cx="121" cy="122.5" r="4.7"/></g>`;
  /* The ring fills from the bottom, clockwise. */
  const detForm = () => `<h1>${t("detEdit")}</h1>${field("detCharges", "dc", form.d.charges, 9999)}${field("detEarned", "de", form.d.earned, 9999)}<p class="small">${t(form.guess ? "detGuess" : "detEarnedHint")}</p>
    <p style="margin-top:14px"><b>${t("detDial")}</b></p>
    <svg class="dial" id="dial" viewBox="-20 -20 240 240" role="slider" tabindex="0" aria-label="${t("detProgress")}" aria-valuemin="0">
      <circle cx="100" cy="100" r="97"/><circle class="track" cx="100" cy="100" r="81"/><circle class="fill" cx="100" cy="100" r="85" pathLength="1" transform="rotate(90 100 100)"/><path class="tip" id="tip" d="M100 178v18"/>
      ${DETECTOR}<circle cx="128" cy="35" r="25"/><circle cx="128" cy="35" r="21" fill="#ee2f45"/><text id="dialC" x="128" y="44"></text>
      <g id="knob"><path d="M100 198v8"/><circle cx="100" cy="208" r="10"/></g></svg>
    <div class="row nudge"><button data-nudge="-5" aria-label="${t("detProgress")} -5">−5</button><input id="dp" aria-label="${t("detProgress")}" type="number" inputmode="numeric" min="0" value="${form.d.progress}"><span id="dialOf"></span><button data-nudge="5" aria-label="${t("detProgress")} +5">+5</button></div>
    ${form.err ? `<p class="note bad">${t(form.err, { n: Game.need(form.d.earned) - 1 })}</p>` : ""}<div class="row"><button data-a="cancel">${t("cancel")}</button><button class="primary" data-a="saveDet">${t("save")}</button></div>`;
  function goalNote() {
    const cost = Game.costTo(goal), k = Game.keysBy(goal);
    return `<p class="small">${cost ? t("goalCost", { k, n: (Math.round(cost / 10) * 10).toLocaleString("en") }) : t("goalKeys", { k })}</p>`;
  }
  function render() {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = theme;
    document.title = t("title");
    if (form) { app.innerHTML = form.s ? editor() : detForm(); if (!form.s) paintDial(); return; }
    settle();
    const focus = document.activeElement && document.activeElement.dataset.a;
    app.innerHTML = `<div class="bar"><h1>${t("title")}</h1><span><button class="link" data-a="theme">${t(theme === "dark" ? "light" : "dark")}</button>&emsp;<button class="link" data-a="lang">${t("other")}</button></span></div>${noStore ? `<p class="note bad">${t("noStore")}</p>` : ""}
      <div class="bar"><select id="stage" aria-label="${t("stage", { n: "" })}">${Game.PICKS.map((_, i) => i + 1).map(n => `<option value="${n}" ${n === stage.id ? "selected" : ""}>${stageName(n)}</option>`).join("")}${stage.id && !others[0] ? "" : `<option value="0" ${stage.id ? "" : "selected"}>${t("custom")}</option>`}</select><select id="goal" aria-label="${t("goalLabel")}">${GOALS.map(n => `<option value="${n}" ${n === goal ? "selected" : ""}>${t("goal", { n })}</option>`).join("")}</select></div>
      ${goalNote()}${sets()}
      <ul class="help">${["hintTap", "hintDrag", matchMedia("(pointer:coarse)").matches ? "hintTouch" : "hintMouse"].map(k => { const [a, b] = t(k).split("|"); return `<li><b>${a}</b>${b}</li>`; }).join("")}</ul>
      <div class="grid ${focusOn()}" id="board">${cells()}</div>
      <div class="row"><button data-a="undo" ${events.length ? "" : "disabled"}>${t("undo")}</button></div>${below()}${g.won ? wonCard() : nextCard()}
      <div class="row"><button data-a="mate" class="${mate ? "on" : ""}" aria-pressed="${mate}">${t(mate ? "mateOn" : "mate")}</button><button data-a="share">${t("share")}</button></div>
      <div class="row"><button data-a="edit">${t("edit")}</button><button data-a="reset" ${events.length ? "" : "disabled"}>${t("reset")}</button></div>
      <div class="row"><button data-a="fresh">${t("fresh")}</button><button data-a="move">${t("move")}</button></div>
      <p class="small" style="margin-top:12px">${t("detector", { c: g.det.charges, p: g.det.progress, n: Game.need(g.det.earned) })} <button class="link" data-a="det">${t("detEdit")}</button></p>
      <footer><p>${t("source")}</p><p>${t("credit")} <a href="https://github.com/adj-acent/ClashOfCritterTreasureHuntSolver" target="_blank" rel="noopener">GitHub</a></p></footer>`;
    const back = focus && app.querySelector(`[data-a="${focus}"]`);
    if (back) back.focus({ preventScroll: true });
  }

  /* A question over the page. In-app browsers silently block confirm() and prompt(), which then
     look like a cancel. Without yes it only shows text, and url adds a field to copy from. */
  function ask(text, yes, no = () => {}, url) {
    const el = document.createElement("div"), back = document.activeElement;
    el.className = "ask";
    el.innerHTML = `<div class="card" role="alertdialog" aria-modal="true"><p></p>${url ? `<input readonly>` : ""}<div class="row">${yes ? `<button data-no>${t("cancel")}</button><button class="primary" data-yes>${t("ok")}</button>` : `<button data-no>${t("close")}</button>`}</div></div>`;
    el.querySelector("p").textContent = text;
    el.firstChild.setAttribute("aria-label", text);
    const end = f => { el.remove(); if (back && back.isConnected) back.focus({ preventScroll: true }); f(); };
    el.addEventListener("click", e => { if (e.target.closest("[data-yes]")) end(yes); else if (e.target === el || e.target.closest("[data-no]")) end(no); });
    el.addEventListener("keydown", e => {
      if (e.key === "Escape") end(no);
      if (e.key === "Tab") { const all = [...el.querySelectorAll("button, input")], i = all.indexOf(document.activeElement); e.preventDefault(); all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus(); }
    });
    document.body.append(el);
    const f = el.querySelector("input");
    if (f) { f.value = url; f.focus(); f.select(); } else el.querySelector("button").focus();
  }

  /* ---- actions ---- */
  // The parameter makes LINE open the link in the phone's own browser.
  const link = () => location.href.split(/[?#]/)[0] + "?openExternalBrowser=1#";
  const records = () => [{ stage, events, det, from }, ...Object.values(others)];
  async function copyLink(u, done) {
    try { await navigator.clipboard.writeText(u); note = { k: done }; render(); } catch { ask(t("copyFail"), null, undefined, u); }
  }
  const readEditor = () => { form.s.pick = document.getElementById("pick").value; };
  /* A digit fixed halfway should not cost the record, so keep it whenever it still fits. */
  function saveBoard(s, f) {
    if (f.fresh) { go(s); return; }
    const kept = !!Game.replay(s, events, det);
    if (!kept) { ask(t("editAsk"), () => restart(s), () => { f.busy = false; if (form) readEditor(); render(); }); return; }
    stage = s; form = null; note = null; update();
  }
  const number = v => v === "" ? NaN : Math.round(+v);

  /* ---- Detector form ---- */
  const input = id => document.getElementById(id);
  const fullRing = () => { const n = number(input("de").value); return Game.need(n >= 0 ? n : 0); };
  const STEP = 5;                                                // every known cost is a multiple of it
  /* Move the ring to match the fields. Typing stays as typed. */
  function paintDial() {
    const n = fullRing(), p = Math.max(0, Math.min(n, number(input("dp").value) || 0)), el = input("dial");
    el.querySelector(".fill").style.strokeDasharray = `${p / n} 1`;
    for (const id of ["tip", "knob"]) input(id).setAttribute("transform", `rotate(${p / n * 360} 100 100)`);
    input("dialC").textContent = input("dc").value; input("dialOf").textContent = `/ ${n}`;
    el.setAttribute("aria-valuemax", n - 1); el.setAttribute("aria-valuenow", p);
  }
  function setProgress(p) {
    const n = fullRing();
    input("dp").value = Math.max(0, Math.min(n - STEP, p));
    paintDial();
  }
  /* Put the ring at a part of the whole. It stays there when the count earned changes what a full ring is. */
  function turnTo(part) { form.part = part; setProgress(Math.round(part * fullRing() / STEP) * STEP); }
  function nudge(d) { setProgress((number(input("dp").value) || 0) + d); if (form.part !== undefined) form.part = +input("dp").value / fullRing(); }
  const polar = e => {
    const b = input("dial").getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2;
    return { part: (Math.atan2(-x, y) / (2 * Math.PI) + 1) % 1, far: Math.hypot(x, y) / b.width * 2 };
  };
  let turning = null;                                            // the pointer on the ring
  app.addEventListener("pointerdown", e => {
    if (!form || form.s || e.button || !e.target.closest("#dial")) return;
    const { part, far } = polar(e);
    if (far < .4 || far > 1.05) return;
    turning = e.pointerId; turnTo(part);
  });
  addEventListener("pointermove", e => {
    if (turning !== e.pointerId || !form || form.s) return;
    // Past the bottom the ring stops, so a full one does not jump to empty.
    const { part } = polar(e), was = form.part;
    turnTo(part - was > .5 ? 0 : was - part > .5 ? 1 : part);
  });
  for (const k of ["pointerup", "pointercancel"]) addEventListener(k, e => { if (turning === e.pointerId) turning = null; });
  app.addEventListener("keydown", e => {
    const d = e.target.id === "dial" && { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }[e.key];
    if (d) { e.preventDefault(); nudge(d); }
  });
  app.addEventListener("input", e => {
    if (e.target.id === "dc") paintDial();
    if (e.target.id === "dp") { form.part = undefined; paintDial(); }
    if (e.target.id === "de") { if (form.part === undefined) paintDial(); else turnTo(form.part); }
  });
  /* Was the count earned typed, or recorded from stage 1? If not, it only covers what this page saw. */
  function knowsEarned() {
    const all = records();
    return !stage.id || all.some(r => r.from === null || r.from === undefined && r.det.earned > 0 || r.events.some(e => e.t === "det"))
      || Game.PICKS.slice(0, stage.id - 1).every((_, i) => others[i + 1] && others[i + 1].events.length);
  }
  const act = {
    undo, lang() { lang = lang === "en" ? "zh-Hant" : "en"; save(); render(); },
    theme() { theme = theme === "dark" ? "light" : "dark"; save(); render(); },
    use() { push({ t: "use", n: Math.min(3, g.closed), free: mate }); },
    digAll() { events = [...events, ...rest()]; note = null; update(); },
    mate() { mate = !mate; render(); },
    flip() { const log = Game.flipBomb(stage, events, det, picked); if (log) { events = log; note = null; update(); } },
    next() { const n = following(); if (n) { events = [...events, ...rest()]; update(); visit(n); } else act.edit(); },
    reset() {
      ask(t("resetAsk"), () => restart(stage));
    },
    fresh() { ask(t("freshAsk"), fresh); },
    edit() { form = { s: copy(stage) }; render(); },
    det() {
      const d = { ...g.det }, n = knowsEarned() ? 0 : Game.earnedBy(stage.id), guess = n > d.earned;
      if (guess) d.earned = n;
      form = { d, guess }; render();
    },
    cancel() { form = null; stale = null; render(); },
    share() { copyLink(link() + "b=" + Game.share(stage, events), "copied"); },
    move() { copyLink(link() + "a=" + Game.packAll(records(), goal), "copiedAll"); },
    saveStage() {
      readEditor();
      const s = ({ id: form.s.id, pick: number(form.s.pick), mask: form.s.mask, pieces: form.s.pieces }), f = form;
      f.err = !(s.pick >= 1 && s.pick <= 999) ? "badPick" : !s.pieces.length ? "badNone" : !Game.validStage(s) ? "badFit" : null;
      if (!f.err) { f.busy = true; check(s, r => { if (form !== f || !f.busy) return; if (r === "ok") saveBoard(s, f); else { f.busy = false; f.err = r; readEditor(); render(); } }); }
      render();
    },
    saveDet() {
      const v = id => document.getElementById(id).value, raw = { charges: v("dc"), earned: v("de"), progress: v("dp") };
      const d = { charges: number(raw.charges), earned: number(raw.earned), progress: number(raw.progress) };
      if (!Game.validDetector(d)) { form = { ...form, d: raw, err: Game.validDetector({ ...d, progress: 0 }) ? "detBad" : "detBadCount" }; render(); return; }
      form = null;
      // A correction is one more event, so what was already recorded stays as it is.
      if (events.length) push({ t: "det", ...d }); else { det = d; from = null; update(); }
    },
  };
  app.addEventListener("click", e => {
    const b = e.target.closest("button"), c = e.target.closest("[data-x]");
    if (form && form.s && c) { form.busy = false; readEditor(); const i = +c.dataset.x, m = [...form.s.mask]; m[i] = m[i] === "#" ? "." : "#"; form.s.mask = m.join(""); render(); return; }
    if (!b) return;
    const d = b.dataset;
    if (d.a) act[d.a]();
    else if (d.map) { form.busy = false; readEditor(); form.s.mask = d.map < Game.STAGES.length ? Game.STAGES[d.map].mask : "#".repeat(49); render(); }
    else if (d.set) { const s = preset(d.set); if (!Game.sameBoard(s, stage)) saveBoard(s, {}); }
    else if (d.nudge) nudge(+d.nudge);
    else if (d.bomb) push({ t: "bomb", n: +d.bomb });
    else if (d.inc || d.dec) {
      form.busy = false; readEditor();
      const [a, z] = Game.SHAPES[+(d.inc || d.dec)], ps = form.s.pieces, p = ps.find(q => q[0] === a && q[1] === z);
      if (d.inc) { if (!p) ps.push([a, z, 1]); else if (p[2] < 9) p[2]++; } else if (p && !--p[2]) ps.splice(ps.indexOf(p), 1);
      render();
    }
  });
  app.addEventListener("change", e => {
    if (e.target.id === "goal") { goal = +e.target.value; save(); render(); }
    if (e.target.id !== "stage") return;
    visit(+e.target.value);
  });
  app.addEventListener("toggle", e => { more = e.target.open; }, true);

  /* ---- board: tap is empty, drag is a treasure, right button clears that tile ---- */
  const LONG_PRESS = 500;                                        // ms. A longer touch records nothing
  const cellAt = e => {
    const b = document.getElementById("board").getBoundingClientRect(), c = Math.floor((e.clientX - b.left) / b.width * 7), r = Math.floor((e.clientY - b.top) / b.height * 7);
    return r >= 0 && r < 7 && c >= 0 && c < 7 ? r * 7 + c : null;
  };
  function cancelDrag() {
    if (!drag) return;
    drag = null;
    app.querySelectorAll("#board .good, #board .wrong").forEach(el => el.classList.remove("good", "wrong"));
  }
  function tap(x) {
    const v = g.cell[x], free = mate || g.bombs > 0;
    if (g.marking) { if (v === 0 || v === 2) push({ t: "mark", i: x }); }
    else if (v === 2) push({ ...dug(x), free });
    else if (v === 0 && g.marks.has(x)) { note = { k: "markedNotEmpty", bad: true }; render(); }
    else if (v === 0) push({ t: "empty", i: x, free });
    else if (Game.opener(events, x)) { picked = x === picked ? null : x; render(); }
  }
  // In-app browsers such as LINE move the whole page on a drag even with touch-action: none.
  for (const k of ["touchstart", "touchmove"]) app.addEventListener(k, e => { if (e.cancelable && e.target.closest("#board, #dial")) e.preventDefault(); }, { passive: false });
  app.addEventListener("contextmenu", e => { if (e.target.closest("#board")) e.preventDefault(); });
  app.addEventListener("pointerdown", e => {
    if (form || multi || !e.target.closest("#board")) return;
    const x = cellAt(e);
    cancelDrag();
    if (x === null || g.cell[x] === 9) return;
    if (e.pointerType === "mouse" && e.button === 2) {
      const log = Game.clearTile(stage, events, det, x);
      if (log) { events = log; note = null; update(); }
      return;
    }
    if (e.button) return;
    drag = { x, t: e.timeStamp, id: e.pointerId, r0: x / 7 | 0, r1: x / 7 | 0, c0: x % 7, c1: x % 7 };
  });
  addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.pointerType === "mouse" && e.buttons !== 1) { cancelDrag(); return; }
    const x = cellAt(e);
    if (x === null || g.marking || g.cell[drag.x] !== 0) return;
    // The box grows to cover every tile the drag passed, so a treasure hit in the middle works.
    const r = x / 7 | 0, c = x % 7, d = drag;
    d.r0 = Math.min(d.r0, r); d.r1 = Math.max(d.r1, r); d.c0 = Math.min(d.c0, c); d.c1 = Math.max(d.c1, c);
    if (d.r0 === d.r1 && d.c0 === d.c1) return;
    d.a = d.r0 * 7 + d.c0; d.b = d.r1 * 7 + d.c1;
    const box = Game.rect(d.a, d.b).cells, ok = Game.fits(g, d.a, d.b);
    app.querySelectorAll("#board [data-x]").forEach(el => { const on = box.includes(+el.dataset.x); el.classList.toggle("good", on && ok); el.classList.toggle("wrong", on && !ok); });
  });
  addEventListener("pointercancel", cancelDrag);
  addEventListener("pointerup", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag, x = cellAt(e);
    cancelDrag();
    if (e.button || x === null || g.cell[x] === 9) return;       // let go off the board: changed their mind
    if (d.a === undefined) { if (g.pinned && g.pinned.has(d.x)) tap(d.x); else if (x === d.x && (e.pointerType === "mouse" || e.timeStamp - d.t <= LONG_PRESS)) tap(x); }
    else if (Game.fits(g, d.a, d.b)) push({ t: "found", i: d.x, a: d.a, b: d.b, free: mate || g.bombs > 0 });
    else { note = { k: "badShape", bad: true }; render(); }
  });

  /* ---- start ---- */
  /* #b= is a teammate's board. #a= is every record of the player's other device. */
  function openLink() {
    const m = location.hash.match(/^#[ab]=(.+)$/);
    if (!m) return;
    const all = location.hash[1] === "a";
    history.replaceState(null, "", location.pathname + location.search);
    if (all) { openAll(Game.unpackAll(m[1])); return; }
    const got = Game.unshare(m[1]);
    if (!got) { note = { k: "badLink", bad: true }; return; }
    check(got.stage, r => {
      if (r !== "ok") { note = { k: "badLink", bad: true }; render(); return; }
      const take = () => { replace(got.stage, got.events); note = { k: "loaded" }; render(); };
      if (holds(got.stage)) ask(t("replace"), take); else take();
    });
  }
  function openAll(got) {
    if (!got) { note = { k: "badAll", bad: true }; return; }
    const take = () => {
      const [now, ...rest] = got.records;
      ({ stage, events, det, from } = now); others = Object.fromEntries(rest.map(r => [r.stage.id, r]));
      goal = goalOf(got.goal);
      form = null; mate = false; note = { k: "loadedAll" }; update();
    };
    const used = records().some(r => r.events.length || !Game.builtIn(r.stage) || r.det.charges || r.det.earned || r.det.progress);
    if (used) ask(t("replaceAll"), take); else take();
  }
  addEventListener("hashchange", () => { openLink(); if (!form) render(); });
  load(); update(); openLink(); if (note) render();
})();
