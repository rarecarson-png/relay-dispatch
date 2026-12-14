const assert = require("node:assert/strict"),
  fs = require("node:fs");
const { run, compare, digest } = require("./engine"),
  d = require("./public/sample.json");
const app = require("./api/plan");
async function main() {
  const checks = [];
  const ok = (name, value) => {
    assert(value, name);
    checks.push(name);
  };
  const a = await run(d);
  ok(
    "two revisions",
    a.history.length === 3 && a.history.at(-1).score[0] === 0,
  );
  ok("deterministic replay", a.hash === (await run(d)).hash);
  const { hash, ms, ...record } = a;
  ok("manifest digest", hash === digest(record));
  ok("redaction", !JSON.stringify(a).includes("40.696"));
  ok("first pass", (await run({ ...d, limit: 0 })).history.length === 1);
  ok("cap", (await run({ ...d, limit: 1 })).reason === "Revision limit");
  ok(
    "stalled",
    (await run({ ...d, jobs: [{ ...d.jobs[0], due: 1 }] })).reason ===
      "No improving bid",
  );
  ok(
    "delay changes plan",
    (await run({ ...d, delay: [20, 0] })).hash !== a.hash,
  );
  const bad = await run({ ...d, mode: "road" }, async () => {
    throw Error("private details");
  });
  ok(
    "tool failure",
    bad.source === "Fallback estimate" &&
      !JSON.stringify(bad).includes("private details"),
  );
  ok(
    "bad provider data",
    (
      await run({ ...d, mode: "road" }, async () => ({
        ok: true,
        json: async () => ({ durations: [[null]] }),
      }))
    ).source === "Fallback estimate",
  );
  ok(
    "road response fixture",
    (
      await run({ ...d, mode: "road" }, async () => ({
        ok: true,
        json: async () => ({
          durations: a.matrix.map((r) => r.map((n) => n * 60)),
        }),
      }))
    ).source === "Road times",
  );
  ok(
    "matrix replay",
    JSON.stringify(
      (await run({ ...d, mode: "matrix", matrix: a.matrix })).history,
    ) === JSON.stringify(a.history),
  );
  for (const [name, v] of Object.entries({
    empty: { jobs: [] },
    badPoint: { hub: [100, 0] },
    negative: { limit: -1 },
    overflow: { limit: 13 },
    badMatrix: { mode: "matrix", matrix: [] },
  })) {
    await assert.rejects(run({ ...d, ...v }));
    checks.push(name);
  }
  const server = app.listen(0);
  try {
    for (const [body, code] of [
      [JSON.stringify(d), 200],
      ["{}", 400],
      ["{", 400],
      [" ".repeat(26000), 400],
    ]) {
      const res = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/plan",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        },
      );
      ok("HTTP " + code + " body bytes " + body.length, res.status === code);
    }
  } finally {
    server.close();
  }
  const gen = require("./scenarios")(9927),
    runs = [],
    w = require("./weights.json"),
    original = w.slice();
  for (let i = 0; i < 200; i++) {
    const x = gen(),
      r = await run(x);
    w.fill(0);
    const fixed = await run(x);
    Object.assign(w, original);
    for (const [k, p] of r.history.entries()) {
      assert.deepEqual(
        p.routes.flat().sort((a, b) => a - b),
        x.jobs.map((_, j) => j + 1),
      );
      if (k) assert(compare(p, r.history[k - 1]) < 0);
    }
    assert(r.history.length <= 9);
    const count = (r) =>
      r.events.reduce((s, e) => s + (e.output.count || 0), 0);
    runs.push({
      i,
      n: x.jobs.length,
      initial: r.history[0].score,
      final: r.history.at(-1).score,
      fixed: fixed.history.at(-1).score,
      changes: r.history.length - 1,
      reason: r.reason,
      learnedCalls: count(r),
      fixedCalls: count(fixed),
    });
  }
  const total = (f) => runs.reduce((s, r) => s + f(r), 0);
  const summary = {
    checks: checks.length,
    stops: total((r) => r.n),
    cap: total((r) => +(r.reason === "Revision limit")),
    learnedCalls: total((r) => r.learnedCalls),
    fixedCalls: total((r) => r.fixedCalls),
  };
  for (const k of ["initial", "final", "fixed"])
    summary[k] = [0, 1, 2, 3].map((i) => total((r) => r[k][i]));
  for (const [name, value] of Object.entries({
    sample: a,
    outage: bad,
    tests: { checks, summary, runs },
  }))
    fs.writeFileSync(
      "evidence/" + name + ".json",
      JSON.stringify(value, null, 2),
    );
  console.log(summary);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
