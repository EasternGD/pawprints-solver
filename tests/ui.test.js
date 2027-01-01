"use strict";
/* Drives the real page from file://. Needs playwright-core and a Chromium:
   PW_CHROME=/path/to/chrome npm test */
const test = require("node:test"), assert = require("node:assert/strict"), path = require("node:path");
let pw; try { pw = require("playwright-core"); } catch { /* skipped below */ }
const exe = process.env.PW_CHROME, skip = !pw || !exe ? "set PW_CHROME and install playwright-core" : false;
const G = require("../game.js"), D0 = { charges: 0, earned: 0, progress: 0 };
const URL0 = "file://" + path.join(__dirname, "..", "index.html");

test("ui", { skip, concurrency: true }, async t => {
  const browser = await pw.chromium.launch({ executablePath: exe });
  const open = async (opt = {}, url = URL0) => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, locale: "zh-TW", ...opt }), p = await ctx.newPage(), errors = [];
    p.setDefaultTimeout(6000); p.on("pageerror", e => errors.push(String(e)));
    // In-app browsers block the browser's own dialogs, so the page must never rely on them.
    await p.addInitScript(() => { window.confirm = () => false; window.prompt = () => null; });
    await p.goto(url); await p.waitForSelector(".c.best");
    const o = { p, ctx, errors, box: async x => { for (;;) { const b = await o.cell(x).boundingBox(); if (b) return b; } },   // the board may be mid-redraw
      cell: x => p.locator(`#board [data-x="${x}"]`), cls: async x => (await o.cell(x).getAttribute("class")).split(" "),
      seed: async (d, wait = true) => { await p.evaluate(v => localStorage.setItem("pawprints.v1", v), typeof d === "string" ? d : JSON.stringify(d)); await p.reload(); await p.waitForSelector(wait ? ".c.best" : "#board"); },
      until: async f => { for (let i = 0; i < 60 && !f(); i++) await p.waitForTimeout(50); assert.ok(f()); },
      saved: () => p.evaluate(() => JSON.parse(localStorage.getItem("pawprints.v1"))), stage: n => p.locator("#stage").selectOption(String(n)), text: () => p.locator("main").innerText(),
      drag: async (...xs) => { for (const [i, x] of xs.entries()) { const b = await o.box(x); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); if (!i) await p.mouse.down(); } await p.mouse.up(); } };
    /* Answer the page's question. Returns its text. */
    o.answer = async yes => { const text = await p.locator(".ask p").innerText(); await p.locator(yes ? ".ask [data-yes]" : ".ask [data-no]").click(); assert.equal(await p.locator(".ask").count(), 0); return text; };
    o.calm = async () => assert.equal(await p.locator(".ask").count(), 0, "nothing asked");
    return o;
  };
  const phone = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };
  await Promise.all([
    t.test("mouse: middle hit, right-click clears a tile, bomb tiles, cancel", async () => {
      const u = await open(); await u.stage(2); await u.p.locator('[data-set="1"]').click(); await u.p.waitForSelector(".c.best");
      await u.drag(9, 8, 10);
      assert.deepEqual([await u.cls(8), await u.cls(9), await u.cls(10)].map(c => c[1]), ["v2", "v3", "v2"]);
      await u.cell(30).click({ button: "right" }); assert.equal((await u.saved()).events.length, 1, "an unrecorded tile does nothing");
      await u.cell(16).click(); await u.cell(18).click(); await u.cell(16).click({ button: "right" });
      assert.deepEqual([await u.cls(16), await u.cls(18), await u.cls(9)].map(c => c[1]), ["v0", "v1", "v3"], "only the clicked tile clears");
      await u.cell(10).click({ button: "right" }); assert.deepEqual((await u.saved()).events.map(e => e.i), [18]);
      await u.p.locator('[data-bomb="2"]').click(); await u.p.locator('[data-a="undo"]').click(); await u.p.locator('[data-bomb="1"]').click();
      await u.cell(25).click(); assert.match(await u.text(), /已花 15 把/);
      for (const x of [18, 25]) await u.cell(x).click({ button: "right" });
      assert.equal((await u.saved()).events.length, 0);
      const a = await u.box(8), b = await u.box(10);
      await u.p.mouse.move(a.x + 9, a.y + 9); await u.p.mouse.down(); await u.p.mouse.move(b.x + 9, b.y + 9, { steps: 4 });
      await u.p.mouse.down({ button: "right" }); await u.p.mouse.up({ button: "right" }); await u.p.mouse.up();
      assert.equal((await u.saved()).events.length, 0);
      assert.deepEqual(u.errors, []);
    }),
    t.test("the Detector ring is turned to match the game", async () => {
      for (const opt of [{}, phone]) {
        const u = await open(opt), A = a => u.p.locator(`[data-a="${a}"]`), val = id => u.p.inputValue(id), s = await u.ctx.newCDPSession(u.p);
        const at = async part => { const b = await u.p.locator("#dial").boundingBox(), a = part * 2 * Math.PI, r = b.width * .4; return { x: b.x + b.width / 2 - r * Math.sin(a), y: b.y + b.height / 2 + r * Math.cos(a) }; };
        const turn = async (...parts) => {
          for (const [i, q] of parts.entries()) { const pt = await at(q); if (opt.hasTouch) await s.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [pt] }); else { await u.p.mouse.move(pt.x, pt.y); if (!i) await u.p.mouse.down(); } }
          if (opt.hasTouch) await s.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); else await u.p.mouse.up();
        };
        await u.seed({ stage: G.STAGES[15], events: [], det: D0, lang: "zh-Hant" }, false); await A("det").click();
        assert.equal(await val("#de"), "12", "a newcomer at stage 16 gets the usual count"); assert.match(await u.text(), /推估/);
        await u.p.locator("#dial").scrollIntoViewIfNeeded();
        await turn(.1, .2, .35); assert.equal(await val("#dp"), "525", "35% of 1500, clockwise from the bottom"); assert.equal(await u.p.locator("#dialOf").textContent(), "/ 1500");
        await u.p.fill("#de", "11"); assert.equal(await val("#dp"), "420", "the ring stays where it was turned");
        await u.p.fill("#de", "12"); await u.p.locator('[data-nudge="5"]').click(); assert.equal(await val("#dp"), "530");
        await turn(.8, .95, .05); assert.equal(await val("#dp"), "1495", "a full ring does not jump to empty");
        await turn(.2, .05, .95); assert.equal(await val("#dp"), "0");
        await u.p.fill("#dp", "333"); await u.p.fill("#de", "11"); assert.equal(await val("#dp"), "333", "a typed number stays");
        await u.p.locator("#dial").focus(); await u.p.keyboard.press("ArrowRight"); assert.equal(await val("#dp"), "338");
        await u.p.fill("#dc", "2"); assert.equal(await u.p.locator("#dialC").textContent(), "2"); await A("saveDet").click(); assert.deepEqual((await u.saved()).det, { charges: 2, earned: 11, progress: 338 });
        await A("det").click(); assert.equal(await val("#de"), "11", "a saved count is never replaced"); assert.doesNotMatch(await u.text(), /推估的/);
        assert.ok(await u.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(u.errors, []);
      }
    }),
    t.test("touch: drag, tap, long press, no sideways scroll", async () => {
      const u = await open(phone), s = await u.ctx.newCDPSession(u.p); await u.stage(5); await u.p.waitForSelector(".c.best");
      const mid = async x => { const b = await u.box(x); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const touch = (type, pt) => s.send("Input.dispatchTouchEvent", { type, touchPoints: pt ? [pt] : [] });
      const A = await mid(8), B = await mid(0);
      await touch("touchStart", A); for (let i = 1; i <= 5; i++) await touch("touchMove", { x: A.x + (B.x - A.x) * i / 5, y: A.y + (B.y - A.y) * i / 5 }); await touch("touchEnd");
      assert.equal((await u.saved()).events[0].t, "found");
      await u.cell(12).tap(); assert.equal((await u.saved()).events.length, 2);
      await touch("touchStart", await mid(20)); await u.p.waitForTimeout(700); await touch("touchEnd"); assert.equal((await u.saved()).events.length, 2, "an unrecorded tile does nothing");
      for (let i = 0; i < 2; i++) { await touch("touchStart", await mid(12)); await touch("touchEnd"); } assert.equal((await u.saved()).events.length, 2, "tapping a recorded tile again changes nothing");
      await u.p.locator('[data-a="undo"]').tap(); assert.equal((await u.saved()).events.length, 1);
      assert.ok(await u.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(u.errors, []);
    }),
    t.test("detector: correct it, get advice, mark tiles, reload keeps it", async () => {
      const u = await open(); await u.stage(5);
      await u.p.locator('[data-a="det"]').click(); await u.p.fill("#dc", "1"); await u.p.waitForTimeout(400); assert.equal(await u.p.inputValue("#dc"), "1", "typing survives solver updates"); await u.p.fill("#de", "3"); await u.p.fill("#dp", "85"); await u.p.locator('[data-a="saveDet"]').click();
      const y = (await u.box(0)).y;
      await u.p.waitForFunction(() => /再找到 3 個寶藏後再用/.test(document.body.innerText));
      assert.equal((await u.box(0)).y, y, "advice must not move the board");
      if (process.env.SHOT) await u.p.locator("main").screenshot({ path: process.env.SHOT + "/desk.png" });
      await u.p.locator('[data-a="use"]').click(); for (const x of [0, 14, 42]) await u.cell(x).click();
      await u.p.waitForFunction(() => ["0", "14", "42"].every(x => document.querySelector(`#board [data-x="${x}"]`).textContent === "100"));
      await u.cell(0).click(); assert.match(await u.text(), /一定是寶藏/);
      await u.p.reload(); await u.p.waitForSelector(".c.mark"); assert.match(await u.text(), /探測器 0 次，下一次 85\/450/);
      assert.deepEqual(u.errors, []);
    }),
    t.test("a slow press on a button still counts while advice updates", async () => {
      const u = await open(); await u.stage(5); await u.p.waitForSelector(".c.best");
      const b = await u.p.locator('[data-a="mate"]').boundingBox(); await u.p.mouse.move(b.x + 9, b.y + 9); await u.p.mouse.down(); await u.p.waitForTimeout(400); await u.p.mouse.up();
      assert.equal(await u.p.locator('[data-a="mate"]').getAttribute("aria-pressed"), "true");
    }),
    t.test("one tap digs every located tile, and one undo takes it back", async () => {
      for (const opt of [{}, phone]) {
        const u = await open(opt), all = u.p.locator('[data-a="digAll"]'), undo = u.p.locator('[data-a="undo"]');
        const d = { stage: { id: 0, pick: 15, mask: ".......|.#####.|.#####.|.##.##.|.#####.|.#####.|.......".replaceAll("|", ""), pieces: [[1, 3, 2], [2, 2, 1]] }, events: [{ t: "found", i: 16, a: 8, b: 16 }], det: { charges: 1, earned: 1, progress: 0 }, lang: "zh-Hant" };
        await u.seed(d); await all.waitFor(); assert.equal(await all.innerText(), "一鍵挖完 3 格"); await all.click();
        for (const x of [8, 9, 15, 16]) assert.ok((await u.cls(x)).includes("v3"));
        assert.match(await u.text(), /已花 60 把/); await u.p.waitForFunction(() => document.querySelector(".next h2").innerText === "用探測器"); assert.equal(await all.count(), 0);
        await undo.click(); assert.deepEqual((await u.saved()).events, d.events, "back in one step");
        await all.click(); await u.cell(10).click(); await undo.click(); assert.equal((await u.saved()).events.length, 4, "a later dig goes back alone");
        await undo.click(); await undo.click(); assert.equal((await u.saved()).events.length, 0);
        // Every treasure located: the last tiles clear a board that has no next stage.
        await u.seed({ ...d, events: [...d.events, { t: "found", i: 10, a: 10, b: 12 }, { t: "found", i: 29, a: 29, b: 31 }] }, false);
        assert.equal(await all.innerText(), "一鍵挖完 7 格"); await all.click(); assert.match(await u.text(), /通關，你花了 150 把/); assert.deepEqual(u.errors, []);
      }
    }),
    t.test("the frame follows the next step", async () => {
      const old = await open(); await old.p.evaluate(() => { const d = JSON.parse(localStorage.getItem("pawprints.v1")); d.events = [{ t: "empty", i: 10 }, { t: "empty", i: 24, free: true }]; localStorage.setItem("pawprints.v1", JSON.stringify(d)); });
      await old.p.reload(); await old.p.waitForSelector(".c.best"); assert.equal((await old.saved()).events.length, 2, "older saves still load");
      const u = await open(), ring = x => u.cell(x).evaluate(e => getComputedStyle(e).boxShadow !== "none");
      const d = { stage: { id: 0, pick: 15, mask: ".......|.#####.|.#####.|.##.##.|.#####.|.#####.|.......".replaceAll("|", ""), pieces: [[1, 3, 2], [2, 2, 1]] }, events: [{ t: "found", i: 16, a: 8, b: 16 }], det: { charges: 1, earned: 1, progress: 0 }, lang: "zh-Hant" };
      await u.p.evaluate(v => localStorage.setItem("pawprints.v1", JSON.stringify(v)), d); await u.p.reload();
      await u.p.waitForFunction(() => /先挖完有 ⛏ 的 3 格/.test(document.body.innerText));
      assert.ok(await ring(8)); assert.ok(!await u.p.locator(".c.best").first().evaluate(e => getComputedStyle(e).boxShadow !== "none"));
      for (const x of [8, 9, 15]) await u.cell(x).click();
      await u.p.waitForFunction(() => document.querySelector(".next h2").textContent === "用探測器");
    }),
    t.test("dark by default, light on request, readable in both", async () => {
      const u = await open(), bg = () => u.p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const worst = () => u.p.evaluate(() => {
        const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const lum = c => { g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0); };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
        const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim(), out = {};
        for (const [n, f, b] of [["text", "--ink", "--bg"], ["small", "--sub", "--bg"], ["small on card", "--sub", "--panel"], ["primary", "--on-accent", "--accent"], ["empty", "--empty-ink", "--empty"], ["dug", "--on-gold", "--gold"], ["buried", "--on-stripe", "--stripe-a"], ["buried 2", "--on-stripe", "--stripe-b"], ["drag", "--on-pick", "--pick"]]) out[n] = ratio(v(f), v(b));
        return Object.entries(out).sort((a, b) => a[1] - b[1])[0];
      });
      const low = [["dark", await worst()]]; assert.equal(await bg(), "rgb(22, 26, 31)");
      await u.p.locator('[data-a="theme"]').click(); await u.p.waitForSelector(".c.best"); low.push(["light", await worst()]); assert.equal(await bg(), "rgb(241, 245, 246)");
      await u.p.reload(); await u.p.waitForSelector(".c.best"); assert.equal(await bg(), "rgb(241, 245, 246)", "choice is kept");
      for (const [theme, [name, r]] of low) { t.diagnostic(`${theme} lowest contrast ${r.toFixed(2)} (${name})`); assert.ok(r >= (name === "empty" ? 3 : 4.5), `${theme} ${name} ${r.toFixed(2)}`); }
      if (process.env.SHOT) { await u.p.locator('[data-a="theme"]').click(); await u.stage(2); await u.p.waitForSelector(".c.best"); await u.drag(9, 8, 10); await u.cell(18).click(); await u.p.waitForSelector(".c.best"); await u.p.locator("main").screenshot({ path: process.env.SHOT + "/dark.png" }); await u.p.locator('[data-a="theme"]').click(); await u.p.locator("main").screenshot({ path: process.env.SHOT + "/light.png" }); }
    }),
    t.test("clear stage 1 by following the advice, then go on", async () => {
      const u = await open(), truth = [[16, 17], [23, 30], [25, 26]];
      for (let i = 0; i < 20 && !(await u.text()).includes("通關，"); i++) {
        await u.p.waitForFunction(() => document.querySelector(".c.best, .c.v2"));
        const x = +await u.p.locator(".c.best, .c.v2").first().getAttribute("data-x"), tr = truth.find(q => q.includes(x));
        if ((await u.cls(x)).includes("v2") || !tr) await u.cell(x).click(); else await u.drag(x, tr[0] === x ? tr[1] : tr[0]);
      }
      assert.match(await u.text(), /通關，你花了 (90|105) 把/);
      await u.p.locator('[data-a="next"]').click(); assert.equal((await u.saved()).stage.id, 2); assert.notEqual((await u.saved()).det.progress, 0);
      assert.deepEqual(u.errors, []);
    }),
    t.test("edit a stage, share it, open the link, English", async () => {
      const u = await open(); await u.p.locator('[data-a="edit"]').click(); await u.p.fill("#pick", "35"); await u.p.locator(".edit [data-x='0']").click(); await u.p.locator('[data-inc="0"]').click(); await u.p.locator('[data-a="saveStage"]').click();
      const s = (await u.saved()).stage; assert.deepEqual([s.id, s.pick, s.mask[0], s.pieces[0][2]], [1, 35, "#", 4]);
      await u.p.waitForSelector(".c.best"); await u.cell(0).click();
      const url = await u.p.evaluate(base => { const d = JSON.parse(localStorage.getItem("pawprints.v1")); return base + "#b=" + Game.share(d.stage, d.events); }, URL0);
      const v = await open({ locale: "en-US" }, url); await v.p.waitForSelector(".note"); await v.p.waitForSelector(".c.best"); assert.match(await v.text(), /Loaded your teammate's board/); assert.match(await v.text(), /0 pickaxes spent/); assert.ok((await v.cls(0)).includes("v1")); assert.ok(!v.p.url().includes("#b="));
      if (process.env.SHOT) await v.p.locator("main").screenshot({ path: process.env.SHOT + "/en.png" });
      const w = await open({}, URL0 + "#b=junk"); await w.p.waitForSelector(".note"); assert.match(await w.text(), /無法使用/);
      await u.p.locator('[data-a="edit"]').click(); for (let i = 0; i < 6; i++) await u.p.locator('[data-inc="6"]').click(); await u.p.locator('[data-a="saveStage"]').click(); await u.p.waitForSelector(".note"); assert.match(await u.text(), /放不進/);
      assert.deepEqual([...u.errors, ...v.errors, ...w.errors], []);
    }),
    t.test("contradiction, teammate digs, and dense boards explain themselves", async () => {
      const u = await open(); await u.p.locator('[data-a="mate"]').click(); await u.cell(17).click(); await u.p.waitForSelector(".c.best"); await u.cell(23).click();
      await u.p.waitForFunction(() => /沒有符合的擺法/.test(document.body.innerText)); assert.match(await u.text(), /已花 0 把/);
      const big = { stage: { id: 0, pick: 35, mask: "#".repeat(49), pieces: [[1, 2, 2], [1, 4, 2], [2, 3, 1], [3, 3, 1]] }, events: [], det: { charges: 1, earned: 1, progress: 0 }, lang: "zh-Hant" };
      await u.p.evaluate(d => localStorage.setItem("pawprints.v1", JSON.stringify(d)), big); await u.p.reload();
      await u.p.waitForFunction(() => /擺法還太多，先照一般規則/.test(document.body.innerText)); assert.deepEqual(u.errors, []);
    }),
    t.test("touch: pinch, two fingers, and letting go off the board record nothing", async () => {
      const u = await open(phone), s = await u.ctx.newCDPSession(u.p); await u.stage(2); await u.p.waitForSelector(".c.best");
      const mid = async x => { const b = await u.box(x); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const touch = (type, ...pt) => s.send("Input.dispatchTouchEvent", { type, touchPoints: pt.map((q, id) => ({ id, ...q })) });
      const [a, b, c, d] = await Promise.all([16, 17, 37, 9].map(mid));
      await touch("touchStart", a); await touch("touchStart", a, c); await touch("touchEnd", a); await touch("touchEnd");
      await touch("touchStart", a, c); for (const k of [0.3, 0.6, 1]) await touch("touchMove", { x: a.x, y: a.y + (d.y - a.y) * k }, c); await touch("touchEnd");
      await touch("touchStart", b); await touch("touchMove", { x: b.x, y: 3 }); await touch("touchEnd");              // off the board
      assert.match(await u.text(), /點錯了\s*按「還原上一步」/);
      const g0 = await mid(12), g1 = await mid(13); await touch("touchStart", g0); await touch("touchMove", g1); await touch("touchEnd");   // onto a blocked tile
      assert.deepEqual((await u.saved()).events, []);
      await u.cell(17).tap(); assert.equal((await u.saved()).events.length, 1); assert.deepEqual(u.errors, []);
      assert.equal(await u.p.locator("[data-bomb]").count(), 4); assert.match(await u.text(), /點錯了/, "the help stays while something else is asked"); if (process.env.SHOT) await u.p.screenshot({ path: process.env.SHOT + "/phone.png" });
      assert.match(await (await open()).text(), /右鍵/);
    }),
    t.test("detector: no second use while marking, repeated marks, corrections keep the record", async () => {
      const u = await open(), A = a => u.p.locator(`[data-a="${a}"]`), fix = async (c, e, p) => { await A("det").click(); await u.p.fill("#dc", c); await u.p.fill("#de", e); await u.p.fill("#dp", p); await A("saveDet").click(); };
      await u.stage(2); await fix("2", "2", "0");
      await A("use").click(); assert.equal(await A("use").count(), 0); assert.equal((await u.saved()).events.length, 1);
      for (const x of [8, 9, 10]) await u.cell(x).click();
      await A("use").click(); for (const x of [8, 9, 10]) await u.cell(x).click();
      assert.equal((await u.saved()).events.length, 8); assert.doesNotMatch(await u.text(), /點出探測器標記/);
      await u.cell(16).click(); await fix("0", "0", "5");
      assert.match(await u.text(), /已花 15 把/); assert.match(await u.text(), /探測器 0 次，下一次 5\/150/); assert.equal(await u.p.locator("[data-bomb]").count(), 4);
      await fix("", "0", "5"); assert.match(await u.p.locator(".note").innerText(), /次數/); await A("cancel").click();
      await fix("0", "-1", "5"); assert.match(await u.p.locator(".note").innerText(), /次數/); await A("cancel").click();
      await fix("0", "0", "150"); assert.match(await u.p.locator(".note").innerText(), /0 到 149/); await A("cancel").click();
      await A("reset").click(); await u.answer(true); assert.deepEqual((await u.saved()).det, { charges: 0, earned: 0, progress: 5 }, "a correction outlives a restart");
      assert.deepEqual(u.errors, []);
    }),
    t.test("stage 1 keeps the detector for a later stage", async () => {
      const u = await open(); await u.seed({ stage: G.STAGES[0], events: [{ t: "found", i: 17, a: 17, b: 24 }, { t: "found", i: 30, a: 30, b: 31 }], det: { charges: 1, earned: 1, progress: 0 }, lang: "zh-Hant" });
      await u.p.waitForFunction(() => /探測器先留著。這關用只省約 \d+ 把，留到後面約省 \d+ 把/.test(document.body.innerText));
      assert.doesNotMatch(await u.text(), /先挖完有/); assert.match(await u.p.locator(".next h2").innerText(), /60%/);
      assert.equal(await u.p.locator('[data-a="use"].primary').count(), 0); assert.match(await u.p.locator(".cmp.win").textContent(), /都不用/);
      if (process.env.SHOT) await u.p.locator("main").screenshot({ path: process.env.SHOT + "/keep.png" });
    }),
    t.test("next stage is offered once all treasures are found, and counts the rest", async () => {
      const u = await open(); await u.p.evaluate(v => localStorage.setItem("pawprints.v1", v), JSON.stringify({ stage: G.STAGES[0], events: [[16, 17], [25, 32], [31, 38]].map(([a, b]) => ({ t: "found", i: a, a, b })), det: D0, lang: "zh-Hant" })); await u.p.reload();
      await u.p.waitForFunction(() => /挖完共花 90 把/.test(document.body.innerText));
      await u.p.locator('[data-a="next"]').click(); const s = await u.saved();
      assert.deepEqual([s.stage.id, s.events, s.det], [2, [], { charges: 0, earned: 0, progress: 90 }]); await u.stage(1); assert.equal((await u.saved()).events.length, 6, "stage 1 is kept, dug out"); await u.p.locator('[data-a="next"]').click(); assert.equal((await u.saved()).det.progress, 90); assert.deepEqual(u.errors, []);
    }),
    t.test("dragging on the board never moves the page, elsewhere it scrolls; shared links leave LINE", async () => {
      const u = await open(phone), s = await u.ctx.newCDPSession(u.p); await u.p.evaluate(() => { window.seen = []; for (const k of ["touchstart", "touchmove"]) addEventListener(k, e => seen.push([k, e.defaultPrevented]), { passive: true }); });
      const swipe = async (x, y) => { await s.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); for (const d of [20, 40]) await s.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + d }] }); await s.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); return u.p.evaluate(() => seen.splice(0)); };
      const b = await u.box(24), on = await swipe(b.x + 9, b.y + 9); assert.ok(on.some(e => e[0] === "touchmove")); assert.ok(on.every(e => e[1]), JSON.stringify(on));
      const off = await swipe(200, 20); assert.ok(off.length && off.every(e => !e[1]));
      await u.p.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async v => { window.copied = v; } } }); }); await u.p.locator('[data-a="share"]').tap(); await u.p.waitForFunction(() => window.copied);
      const url = await u.p.evaluate(() => copied); assert.match(url, /index\.html\?openExternalBrowser=1#b=/); const v = await open({}, url); await v.p.waitForSelector(".note"); assert.match(await v.text(), /已載入/);
    }),
    t.test("one link moves every stage, the cost and the Detector to another device", async () => {
      const u = await open(), rec = (n, events) => ({ stage: G.STAGES[n], events, det: { charges: 2, earned: 6, progress: 165 } });
      await u.seed({ ...rec(1, [{ t: "empty", i: 8 }, { t: "empty", i: 9 }]), others: { 1: rec(0, [{ t: "empty", i: 10 }]) }, goal: 15, lang: "zh-Hant" });
      await u.p.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async v => { window.copied = v; } } }); }); await u.p.locator('[data-a="move"]').click(); await u.p.waitForFunction(() => window.copied);
      const url = await u.p.evaluate(() => copied), want = await u.saved(), same = async q => { const s = await q.saved(); for (const k of ["stage", "events", "det", "others", "goal"]) assert.deepEqual(s[k], want[k], k); };
      const v = await open(phone, url); await v.calm(); assert.match(await v.text(), /已載入另一台裝置的全部紀錄/); assert.match(await v.text(), /已花 30 把/); await same(v); assert.ok(!v.p.url().includes("#"));
      const w = await open(phone); await w.cell(24).tap(); const old = await w.saved(), go = h => w.p.evaluate(x => { location.hash = x; }, h);
      await go(url.split("#")[1].slice(0, -9)); await w.p.waitForSelector(".note.bad"); assert.match(await w.text(), /連結不完整/); assert.deepEqual(await w.saved(), old);
      await go(url.split("#")[1]); await w.p.waitForSelector(".ask"); assert.match(await w.answer(false), /每一關/); assert.deepEqual(await w.saved(), old);
      await go(url.split("#")[1]); await w.p.waitForSelector(".ask"); await w.answer(true); await same(w); await w.p.reload(); await w.p.waitForSelector(".c.best"); await same(w);
      assert.deepEqual([...u.errors, ...v.errors, ...w.errors], []);
    }),
    t.test("playing again from stage 1 never brings back the Detector of the last round", async () => {
      const det = async u => (await u.text()).match(/探測器 (\d+) 次，下一次 (\d+)\//).slice(1).map(Number), hits = [[16, 17], [25, 32], [31, 38]].map(([a, b]) => ({ t: "found", i: a, a, b }));
      const old = { charges: 7, earned: 9, progress: 100 }, fix = { t: "det", ...old }, rec = (n, events, d, from) => ({ stage: G.STAGES[n], events, det: d, from });
      // Last round: corrected in the middle of stage 2, and typed at the start of stage 3.
      for (const how of ["reset", "fresh"]) {
        const u = await open(), R = a => u.p.locator(`[data-a="${a}"]`).click();
        await u.seed({ ...rec(0, [{ t: "empty", i: 10 }], D0), others: { 2: rec(1, [{ t: "empty", i: 8 }, fix], D0, 1), 3: rec(2, [{ t: "empty", i: 9 }], old, null) }, goal: 12, lang: "zh-Hant" });
        await R(how); await u.answer(true); assert.deepEqual(await det(u), [0, 0]);
        await u.cell(10).click(); await u.stage(2);
        if (how === "reset") { await R("reset"); await u.answer(true); }
        assert.deepEqual([(await u.saved()).events.length, await det(u)], [0, [0, 30]], how);
        await u.stage(3); assert.deepEqual((await det(u))[0], 0, how + " stage 3"); assert.deepEqual(u.errors, []);
      }
    }),
    t.test("inside LINE the page asks for the phone's browser once, and keeps a shared board", async () => {
      const hash = "#b=" + G.share(G.STAGES[1], [{ t: "empty", i: 8 }]), u = await open({ ...phone, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.0.0" }, URL0 + hash);
      await u.p.waitForURL(/\?openExternalBrowser=1/); await u.p.waitForSelector(".note"); assert.match(await u.text(), /已載入/); assert.equal((await u.saved()).stage.id, 2);
      const v = await open(phone); assert.ok(!v.p.url().includes("openExternalBrowser")); assert.deepEqual([...u.errors, ...v.errors], []);
    }),
    t.test("several detectors are spread out, and the goal decides what to keep", async () => {
      const u = await open(); await u.seed({ stage: G.STAGES[4], events: [], det: { charges: 2, earned: 3, progress: 0 }, goal: 3, lang: "zh-Hant" });
      await u.p.waitForFunction(() => /這關建議共用 2 次/.test(document.body.innerText), null, { timeout: 15000 }); await u.p.locator("summary").click(); assert.match(await u.text(), /用 1 次：找到第 \d 個後[\s\S]*用 2 次：/);
      if (process.env.SHOT) await u.p.locator("main").screenshot({ path: process.env.SHOT + "/many.png" });
      await u.seed({ stage: G.STAGES[2], events: [], det: { charges: 1, earned: 1, progress: 0 }, goal: 3, lang: "zh-Hant" }); assert.equal(await u.p.inputValue("#goal"), "3"); assert.match(await u.text(), /4 把鑰匙，不用探測器共約 2,010 把/); await u.seed({ stage: G.STAGES[2], events: [], det: D0, goal: 20, lang: "zh-Hant" }); assert.equal(await u.p.inputValue("#goal"), "21", "an old goal moves to the nearest"); assert.match(await u.text(), /28 把鑰匙，不用探測器共約/);
      await u.p.locator("#goal").selectOption("15"); await u.p.reload(); await u.p.waitForSelector(".c.best"); assert.equal(await u.p.inputValue("#goal"), "15"); assert.deepEqual((await u.p.locator("#goal option").allInnerTexts()).slice(0, 5), ["目標: 第 3 關 / 4 把 / 1 箱", "目標: 第 6 關 / 8 把 / 2 箱", "目標: 第 9 關 / 12 把 / 3 箱", "目標: 第 12 關 / 16 把 / 4 箱", "目標: 第 15 關 / 20 把 / 5 箱"]); await u.p.locator('[data-a="lang"]').click(); assert.deepEqual((await u.p.locator("#goal option").allInnerTexts()).slice(0, 2), ["Goal: stage 3 / 4 keys / 1 box", "Goal: stage 6 / 8 keys / 2 boxes"]); assert.deepEqual(u.errors, []);
    }),
    t.test("known treasure sets switch with one tap and keep a fitting record", async () => {
      const u = await open(phone), set = i => u.p.locator(`[data-set="${i}"]`);
      const look = async b => [await b.locator(".tre").evaluateAll(es => es.map(e => [e.getAttribute("aria-label"), e.children.length])), (await b.innerText()).match(/剩 \d+ \/ \d+|\d+ 個|✓ 找齊/g)];
      assert.deepEqual(await look(set(0)), [[["1×2", 2]], ["剩 3 / 3"]]); await u.stage(4); assert.deepEqual(await look(set(0)), [[["1×2", 2], ["1×3", 3], ["2×3", 6]], ["剩 1 / 1", "剩 2 / 2", "剩 1 / 1"]]); await u.drag(17, 24, 31); assert.deepEqual((await look(set(0)))[1], ["剩 1 / 1", "剩 1 / 2", "剩 1 / 1"]); await u.p.locator('[data-a="undo"]').click(); if (process.env.SHOT) await u.p.screenshot({ path: process.env.SHOT + "/sets4.png" }); await u.stage(2); await u.p.waitForSelector(".c.best");
      assert.equal(await set(0).getAttribute("aria-pressed"), "true"); assert.deepEqual(await look(set(0)), [[["1×2", 2], ["2×2", 4]], ["剩 1 / 1", "剩 2 / 2"]]); assert.deepEqual((await look(set(1)))[1], ["2 個", "1 個"]);
      if (process.env.SHOT) await u.p.screenshot({ path: process.env.SHOT + "/sets.png" });
      await u.cell(8).click(); await set(1).click(); let s = await u.saved(); await u.calm(); assert.deepEqual([s.stage.pieces, s.events.length], [G.SETS[2][1], 1]);
      assert.equal(await set(1).getAttribute("aria-pressed"), "true"); assert.doesNotMatch(await u.p.locator("#stage option:checked").innerText(), /已修改/);
      await set(0).click(); await u.p.waitForSelector(".c.best"); await u.drag(16, 9); assert.equal((await u.saved()).events.length, 2);
      await set(1).click(); await u.answer(false); s = await u.saved(); assert.deepEqual([s.stage.pieces, s.events.length], [G.SETS[2][0], 2], "refused, nothing changes");
      await set(1).click(); await u.answer(true); await u.p.waitForSelector(".c.best"); s = await u.saved(); assert.deepEqual([s.stage.pieces, s.events.length], [G.SETS[2][1], 0]); assert.deepEqual(u.errors, []);
    }),
    t.test("a certain tile is dug first, with no Detector advice", async () => {
      // The board from a player's screenshot: one 2x2 left, and tile 32 is in every layout.
      const events = [{ t: "found", i: 16, a: 16, b: 9 }, { t: "found", i: 18, a: 10, b: 18 }, { t: "empty", i: 19 }, { t: "empty", i: 30 }];
      const u = await open(); await u.seed({ stage: G.STAGES[1], events, det: { charges: 1, earned: 1, progress: 0 }, lang: "zh-Hant" }); await u.p.waitForFunction(() => /預估還要/.test(document.querySelector(".next").innerText));
      const s = await u.p.locator(".next").innerText(); assert.match(s, /100%/); assert.match(s, /我用了探測器/); assert.doesNotMatch(s, /省|探測器先留著|比較|計算中/); assert.ok((await u.cls(32)).includes("best"));
      assert.equal(await u.p.locator("#board").getAttribute("class"), "grid "); assert.deepEqual(u.errors, []);
    }),
    t.test("treasures pinned down by marks are kept for last, and one tap records them", async () => {
      const F = (i, a, b) => [{ t: "found", i, a, b }, ...G.rect(a, b).cells.filter(x => x !== i).map(x => ({ t: "dig", i: x }))], mk = i => ({ t: "mark", i });
      const events = [...F(24, 10, 26), ...F(29, 29, 43), { t: "use", n: 3 }, ...[0, 15, 22].map(mk), { t: "empty", i: 32 }], seed = events => ({ stage: G.STAGES[10], events, det: { charges: 1, earned: 7, progress: 535 }, lang: "zh-Hant" });
      const u = await open(); await u.seed(seed(events)); await u.p.waitForSelector(".c.v2"); assert.match(await u.text(), /炸彈可能免費炸開/); assert.match(await u.text(), /剩 1/);
      for (const x of [0, 7, 14, 8, 15, 22]) assert.ok((await u.cls(x)).includes("v2")); assert.ok((await u.cls(23)).includes("best"));
      await u.cell(7).click(); assert.deepEqual((await u.saved()).events.at(-1), { t: "found", i: 7, a: 0, b: 14, free: false }); await u.p.waitForSelector('[data-x="15"].v2');
      await u.drag(22, 8); assert.deepEqual((await u.saved()).events.at(-1), { t: "found", i: 22, a: 8, b: 22, free: false }, "dragging works too");
      // Every treasure pinned down: going on digs the nine tiles left.
      const all = { ...seed([...events.slice(0, -1), { t: "use", n: 3 }, ...[39, 40, 41].map(mk)]), det: { charges: 2, earned: 7, progress: 535 } };
      await u.seed(all, false); await u.p.waitForFunction(() => /再挖掉有 ⛏ 的 9 格/.test(document.body.innerText)); await u.p.locator('[data-a="next"]').click(); await u.stage(11); assert.match(await u.text(), /通關，你花了 735 把/);
      assert.deepEqual(u.errors, []);
    }),
    t.test("a dug tile can be changed to a bomb's afterwards", async () => {
      const u = await open({ ...phone, locale: "zh-TW" }), card = u.p.locator('[data-a="flip"]'); await u.seed({ stage: G.STAGES[6], events: [{ t: "empty", i: 16 }, { t: "found", i: 24, a: 22, b: 24 }], det: D0, lang: "zh-Hant" });
      assert.match(await u.text(), /已花 50 把/); assert.equal(await card.count(), 0); await u.cell(24).tap(); assert.ok((await u.cls(24)).includes("picked")); assert.equal(await card.innerText(), "改成炸彈炸開的");
      if (process.env.SHOT) await u.p.screenshot({ path: process.env.SHOT + "/flip.png" });
      await u.cell(24).tap(); assert.equal(await card.count(), 0, "a second tap closes it"); await u.cell(24).tap(); await card.click();
      assert.match(await u.text(), /已花 25 把/); assert.equal(await card.count(), 0); assert.deepEqual([await u.cls(24), await u.cls(23)].map(c => c[1]), ["v3", "v2"], "the board stays");
      await u.cell(24).tap(); assert.equal(await card.innerText(), "改成自己挖的"); await card.click(); assert.match(await u.text(), /已花 50 把/); assert.deepEqual(u.errors, []);
    }),
    t.test("a known set brings back an edited stage", async () => {
      const u = await open(), set = u.p.locator('[data-set="0"]'); await u.seed({ stage: { id: 6, pick: 35, mask: "#".repeat(49), pieces: [[1, 2, 1], [1, 3, 1], [1, 4, 1]] }, events: [], det: D0, lang: "zh-Hant" });
      assert.match(await u.p.locator("#stage option:checked").innerText(), /已修改/); assert.equal(await set.getAttribute("aria-pressed"), "false"); assert.match(await u.p.locator(".own").innerText(), /剩 1 \/ 1/);
      await u.drag(0, 1); assert.match(await u.p.locator(".own").innerText(), /✓ 找齊/); await u.p.locator('[data-a="undo"]').click();
      await set.click(); await u.p.waitForSelector(".c.best"); assert.deepEqual((await u.saved()).stage, G.STAGES[5]); assert.equal(await u.p.locator("#stage option:checked").innerText(), "第 6 關"); assert.equal(await set.getAttribute("aria-pressed"), "true"); assert.deepEqual(u.errors, []);
    }),
    t.test("notes leave the bomb and marking prompts in place", async () => {
      const u = await open(); await u.stage(2); await u.p.waitForSelector(".c.best"); await u.cell(16).click();
      await u.drag(8, 10); assert.match(await u.text(), /對不上/); assert.equal(await u.p.locator("[data-bomb]").count(), 4);
      const v = await open({}, URL0 + "#b=" + G.share(G.STAGES[1], [{ t: "use", n: 3 }, { t: "mark", i: 8 }])); await v.p.waitForSelector(".note");
      assert.match(await v.text(), /已載入/); assert.match(await v.text(), /還有 2 格/);
    }),
    t.test("a link that cannot be copied is shown to copy by hand", async () => {
      const u = await open(phone); await u.p.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw new Error("blocked"); } } }); });
      await u.p.locator('[data-a="share"]').tap(); assert.match(await u.p.locator(".ask input").inputValue(), /#b=/); await u.p.keyboard.press("Escape"); await u.calm(); assert.deepEqual(u.errors, []);
    }),
    t.test("older custom boards and links: replaced only after asking", async () => {
      const custom = { id: 0, pick: 35, mask: "#".repeat(49), pieces: [[2, 2, 3]] }, u = await open(); await u.seed({ stage: custom, events: [], det: D0, lang: "zh-Hant" });
      await u.stage(1); const link = h => u.p.evaluate(v => { location.hash = v; }, "#b=" + G.share(h, []));
      await link({ ...custom, pick: 20 }); assert.match(await u.answer(false), /取代/); await link(G.STAGES[2]); await u.p.waitForFunction(() => document.querySelector("#stage").value === "3"); await u.calm();
      await u.stage(0); assert.equal((await u.saved()).stage.pick, 35);
    }),
    t.test("late stages are built in, and editing one keeps a fitting record", async () => {
      const u = await open(), A = a => u.p.locator(`[data-a="${a}"]`), full = "#".repeat(49);
      assert.equal(await u.p.locator("#stage option").count(), 30); assert.match(await u.p.locator("footer").innerText(), /v\d+\.\d+\.\d+$/); assert.ok(await u.cell(0).isVisible() && (await u.cls(0))[1] === "v9", "blocked tiles are drawn"); await u.stage(30); assert.deepEqual([(await u.saved()).stage.mask, (await u.saved()).stage.pick], [full, 400]); assert.equal(await u.p.locator("[data-set]").count(), 1);
      // A board a player drew for stage 20 before it was built in stays theirs.
      await u.seed({ stage: { id: 20, pick: 150, mask: G.STAGES[0].mask, pieces: [[1, 2, 1]] }, events: [], det: D0, lang: "zh-Hant" }); assert.match(await u.p.locator("#stage option:checked").innerText(), /第 20 關（已修改）/);
      await u.drag(16, 17); await A("next").click(); await u.p.waitForSelector(".c.best"); let s = await u.saved(); assert.deepEqual([s.stage.id, s.stage.mask, s.det.progress], [21, full, 150]);
      await A("edit").click(); assert.equal(await u.p.locator("[data-map]").evaluateAll(es => es.filter(e => e.querySelectorAll(".on").length === 49).length), 1, "the full square is listed once"); assert.ok(await u.p.locator(".step .tre").evaluateAll(es => es.length === 7 && es.every(e => e.getBoundingClientRect().width > 15)), "shapes are drawn");
      await u.p.locator('[data-map="0"]').click(); assert.equal(await u.p.locator(".edit .grid .v0").count(), 13); await A("cancel").click();
      await u.stage(20); await A("edit").click(); await u.p.fill("#pick", "30"); await A("saveStage").click(); await u.p.waitForSelector("#board"); assert.equal((await u.saved()).events.length, 2); assert.match(await u.text(), /60 把/);
      await A("edit").click(); await u.p.locator('.edit [data-x="17"]').click(); await A("saveStage").click(); assert.match(await u.answer(false), /對不上/); assert.equal((await u.saved()).events.length, 2);
      await A("saveStage").click(); await u.answer(true); await u.p.waitForSelector(".c.best"); assert.deepEqual([(await u.saved()).events.length, (await u.saved()).stage.mask[17]], [0, "."]);
      await u.stage(1); await A("edit").click(); await u.p.fill("#pick", "16"); await A("saveStage").click(); await u.p.waitForSelector("#stage"); assert.match(await u.p.locator("#stage option:checked").innerText(), /第 1 關（已修改）/); assert.deepEqual(u.errors, []);
    }),
    t.test("switching stages keeps every record, and the detector follows fixes", async () => {
      const u = await open(), det = () => u.p.evaluate(() => /探測器 (.*?) 把/.exec(document.body.innerText)[1]), n = async () => (await u.saved()).events.length;
      await u.cell(10).click(); await u.stage(2); assert.equal(await det(), "0 次，下一次 30/150"); await u.cell(16).click(); assert.equal(await det(), "0 次，下一次 60/150");
      await u.stage(1); assert.deepEqual([await n(), await det()], [1, "0 次，下一次 30/150"]); await u.stage(2); assert.deepEqual([await n(), await det()], [1, "0 次，下一次 60/150"], "no double count");
      await u.stage(1); await u.cell(24).click(); await u.stage(2); assert.equal(await det(), "0 次，下一次 90/150", "a change in stage 1 reaches stage 2");
      await u.p.reload(); await u.p.waitForSelector(".c.best"); assert.equal(await n(), 1); await u.stage(1); assert.equal(await n(), 2); await u.calm();
      await u.p.locator('[data-a="reset"]').click(); await u.answer(false); assert.equal(await n(), 2, "refused"); await u.p.locator('[data-a="reset"]').click(); await u.answer(true); assert.equal(await n(), 0); await u.stage(2); assert.deepEqual([await n(), await det()], [1, "0 次，下一次 30/150"]);
      await u.p.locator('[data-a="undo"]').click(); await u.p.locator('[data-a="det"]').click(); await u.p.fill("#dp", "77"); await u.p.locator('[data-a="saveDet"]').click();
      await u.stage(1); await u.stage(2); assert.equal(await det(), "0 次，下一次 77/150", "a typed value stays"); assert.deepEqual(u.errors, []);
    }),
    t.test("editor: impossible and too complex sets are refused, with the right reason", async () => {
      const u = await open(), A = a => u.p.locator(`[data-a="${a}"]`), note = async re => { await u.p.waitForFunction(r => { const n = document.querySelector(".note"); return n && new RegExp(r).test(n.innerText); }, re); };
      await A("edit").click();
      for (const v of ["0", "", "1000"]) { await u.p.fill("#pick", v); await A("saveStage").click(); await note("1 到 999"); }
      await u.p.fill("#pick", "15"); for (let i = 0; i < 3; i++) await u.p.locator('[data-dec="0"]').click(); await A("saveStage").click(); await note("至少");
      await u.p.locator('[data-inc="5"]').click(); await A("saveStage").click(); await note("放不進");             // enough tiles, wrong shape
      await A("cancel").click(); const rich = { id: 0, pick: 35, mask: "#".repeat(49), pieces: [[1, 2, 2], [1, 3, 2], [1, 4, 2], [2, 2, 1], [2, 3, 1], [2, 4, 1]] };
      await u.seed({ stage: rich, events: [], det: D0, lang: "zh-Hant" }, false); await A("edit").click(); const t0 = Date.now(); await A("saveStage").click(); assert.ok(Date.now() - t0 < 1500, "the page keeps working");
      await u.p.waitForFunction(() => /太複雜，算不出機率/.test(document.body.innerText), null, { timeout: 30000 }); assert.deepEqual(u.errors, []);
    }),
    t.test("a damaged save keeps what it can and says so", async () => {
      const u = await open(), E = { t: "empty", i: 16 }, base = { stage: G.STAGES[1], events: [E], det: { charges: 1, earned: 1, progress: 20 }, lang: "zh-Hant" };
      await u.seed({ ...base, events: [E, { t: "empty", i: 99 }] }); let s = await u.saved(); assert.deepEqual([s.stage.id, s.events, s.det], [2, [E], base.det]); assert.match(await u.text(), /存檔有損壞/);
      await u.seed({ ...base, det: { charges: -1 } }); s = await u.saved(); assert.deepEqual([s.stage.id, s.events, s.det], [2, [E], D0]); assert.match(await u.text(), /存檔有損壞/);
      await u.seed({ ...base, det: { charges: 100, earned: 100, progress: 0 } }); assert.equal((await u.saved()).det.charges, 100); assert.doesNotMatch(await u.text(), /存檔/);
      await u.seed({ ...base, others: { 1: { stage: G.STAGES[0], events: [{ t: "empty", i: 10 }, null], det: D0 }, 3: "junk" } }); s = await u.saved(); assert.deepEqual([s.stage.id, s.events.length, s.others[1].events.length, s.others[3]], [2, 1, 1, undefined]); assert.match(await u.text(), /存檔有損壞/);
      await u.seed("{oops"); assert.match(await u.text(), /無法讀取/); assert.equal((await u.saved()).stage.id, 1); assert.deepEqual(u.errors, []);
    }),
    t.test("says so when the browser cannot save", async () => {
      const u = await open(), v = await u.ctx.newPage(); await v.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new Error("off"); } }));
      await v.goto(URL0); await v.waitForSelector(".c.best"); assert.match(await v.locator("main").innerText(), /不能存檔/); assert.doesNotMatch(await u.text(), /不能存檔/);
    }),
    t.test("mouse: a second button cancels the press", async () => {
      const u = await open(); await u.stage(2); await u.p.waitForSelector(".c.best");
      const b = await u.box(16); await u.p.mouse.move(b.x + 9, b.y + 9); await u.p.mouse.down(); await u.p.mouse.down({ button: "middle" }); await u.p.mouse.up(); await u.p.mouse.up({ button: "middle" });
      await u.cell(8).click(); assert.deepEqual((await u.saved()).events.map(e => [e.t, e.i]), [["empty", 8]]);
    }),
    t.test("a slow device gets the general rule while the exact advice is worked out", async () => {
      const ctx = await browser.newContext({ locale: "zh-TW" }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
      // Each simulated game takes 150 ms more here, so 20 of every plan never finish in time.
      await p.addInitScript(() => { const B = Blob; window.Blob = function (parts, o) { return new B(parts.map(s => s.replace("function simulate(e, rootHeat, plan, rng) {", "function simulate(e, rootHeat, plan, rng) { for (const t = performance.now(); performance.now() - t < 150;);")), o); }; });
      await p.goto(URL0); await p.evaluate(v => localStorage.setItem("pawprints.v1", v), JSON.stringify({ stage: G.STAGES[7], events: [{ t: "empty", i: G.STAGES[7].mask.indexOf("#"), free: true }], det: { charges: 1, earned: 5, progress: 210 }, lang: "zh-Hant" })); await p.reload();
      await p.waitForFunction(() => /先照一般規則/.test(document.body.innerText)); assert.match(await p.locator(".next").innerText(), /再找到 3 個寶藏後再用/);
      // The untouched board comes from openings.js, so the same slow device has the exact advice at once.
      await p.locator('[data-a="undo"]').click(); const now = await p.locator(".next").innerText(); assert.match(now, /比不用約省/); assert.match(now, /預估還要/); assert.doesNotMatch(now, /一般規則|計算中/);
      await p.waitForSelector(".c.best"); await ctx.close();
    }),
    t.test("the page still works without openings.js", async () => {
      const ctx = await browser.newContext({ locale: "zh-TW" }), p = await ctx.newPage(), errors = []; p.setDefaultTimeout(6000); p.on("pageerror", e => errors.push(String(e)));
      await p.route(/openings\.js/, r => r.abort()); await p.goto(URL0); await p.waitForSelector(".c.best"); assert.deepEqual(errors, []); await ctx.close();
    }),
    t.test("a board seen before has its answer at once", async () => {
      const u = await open(), next = () => u.p.locator(".next").innerText(), done = () => u.p.waitForFunction(() => /預估還要/.test(document.querySelector(".next").innerText) && document.querySelector(".c.best"));
      await u.seed({ stage: G.STAGES[1], events: [{ t: "empty", i: 8 }], det: { charges: 1, earned: 1, progress: 0 }, lang: "zh-Hant" }); await done();
      let was; do { was = await next(); await u.p.waitForTimeout(700); } while (was !== await next());
      await u.cell(16).click(); await done();
      const [card, best] = await u.p.evaluate(() => { document.querySelector('[data-a="undo"]').click(); return [document.querySelector(".next").innerText, document.querySelectorAll(".c.best").length]; });
      assert.equal(card, was); assert.ok(best > 0); await u.p.waitForTimeout(300); assert.equal(await next(), was, "a late answer for the other board is dropped"); assert.deepEqual(u.errors, []);
    }),
    t.test("odds stay prompt on a full board with six marks", async () => {
      const m = [0, 6, 48, 42, 24, 3], use = { t: "use", n: 3 }, mk = i => ({ t: "mark", i }), u = await open();
      await u.seed({ stage: { id: 0, pick: 20, mask: "#".repeat(49), pieces: [[1, 2, 2], [1, 3, 2], [2, 2, 2], [2, 3, 1]] }, events: [use, ...m.slice(0, 3).map(mk), use, ...m.slice(3).map(mk)], det: { charges: 3, earned: 3, progress: 0 }, lang: "zh-Hant" });
      await u.cell(10).click(); await u.p.waitForSelector(".c.best", { timeout: 6000 });
    }),
  ]);
  await browser.close();
});
