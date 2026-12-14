// Each courier controls its own route. Only the dispatcher can commit a joint bid.
const { createHash } = require("node:crypto");
const digest = (x) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
const valid = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const point = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every((n, i) => Number.isFinite(n) && Math.abs(n) <= (i ? 180 : 85));
function check(d) {
  if (
    !d ||
    !point(d.hub) ||
    !Array.isArray(d.jobs) ||
    !valid(d.jobs.length, 1, 20) ||
    !d.jobs.every(
      (j) =>
        j && point(j.xy) && valid(j.due, 1, 720) && valid(j.service, 0, 60),
    ) ||
    !Array.isArray(d.delay) ||
    d.delay.length !== 2 ||
    !d.delay.every((x) => valid(x, 0, 240)) ||
    !valid(d.speed, 5, 100) ||
    !valid(d.limit, 0, 12) ||
    !["estimate", "road", "outage", "matrix"].includes(d.mode)
  )
    throw Error(
      "Check coordinates, 1–20 stops, deadlines, service times, speed, and delays.",
    );
  const n = d.jobs.length + 1;
  if (
    d.mode === "matrix" &&
    !(
      Array.isArray(d.matrix) &&
      d.matrix.length === n &&
      d.matrix.every(
        (row, i) =>
          Array.isArray(row) &&
          row.length === n &&
          row.every((v, k) => valid(v, 0, 720) && (i !== k || !v)),
      )
    )
  )
    throw Error(
      "Enter a square minutes matrix with depot first and zero diagonal.",
    );
}
const rad = (x) => (x * Math.PI) / 180;
function km([a, b], [c, d]) {
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.min(
          1,
          Math.sin(rad(a - c) / 2) ** 2 +
            Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(b - d) / 2) ** 2,
        ),
      ),
    )
  );
}
async function travel(d, points, log, request) {
  if (d.mode === "matrix") {
    log(
      "Routing",
      "Dispatcher",
      "validateMatrix",
      { size: points.length },
      { source: "Provided minutes" },
    );
    return ["Provided minutes", d.matrix];
  }
  if (d.mode !== "estimate") {
    try {
      if (d.mode === "outage") throw Error("simulated");
      const res = await request(
        "https://router.project-osrm.org/table/v1/driving/" +
          points.map(([a, b]) => b + "," + a).join(";"),
        { signal: AbortSignal.timeout(4500) },
      );
      if (!res.ok) throw Error();
      const { durations: m } = await res.json();
      if (
        !Array.isArray(m) ||
        m.length !== points.length ||
        !m.every(
          (r) =>
            Array.isArray(r) &&
            r.length === points.length &&
            r.every((v) => Number.isFinite(v) && v >= 0 && v <= 86400),
        )
      )
        throw Error();
      log(
        "Routing",
        "Dispatcher",
        "OSRM.table",
        { points: m.length },
        { source: "Road times" },
      );
      return ["Road times", m.map((r) => r.map((s) => Math.ceil(s / 60)))];
    } catch {
      log(
        "Routing",
        "Dispatcher",
        "OSRM.table",
        { points: points.length },
        {
          error:
            d.mode === "outage" ? "Simulated outage" : "Road data unavailable",
          recovery: "Estimate travel and require review",
        },
      );
    }
  }
  const m = points.map((a) =>
    points.map((b) => Math.ceil((km(a, b) * 1.3 * 60) / d.speed)),
  );
  log(
    "Routing",
    "Dispatcher",
    "haversine",
    { speed: d.speed, detour: 1.3 },
    { size: m.length },
  );
  return [d.mode === "estimate" ? "Estimated" : "Fallback estimate", m];
}
function simulate(route, start, m, jobs) {
  let prev = 0,
    time = start,
    drive = 0,
    late = 0,
    miss = 0;
  const stops = route.map((id) => {
    const leg = m[prev][id],
      j = jobs[id - 1];
    prev = id;
    drive += leg;
    time += leg + j.service;
    const over = Math.max(time - j.due, 0);
    late += over;
    if (over) miss++;
    return { id, leg, finish: time, over };
  });
  return { stops, miss, late, drive, end: route.length ? time : 0 };
}
function evaluate(routes, d, m) {
  const drivers = routes.map((r, i) => simulate(r, d.delay[i], m, d.jobs));
  const [a, b] = drivers;
  return {
    routes,
    drivers,
    score: [
      a.miss + b.miss,
      a.late + b.late,
      Math.max(a.end, b.end),
      a.drive + b.drive,
    ],
  };
}
function compare(a, b) {
  for (let i = 0; i < a.score.length; i++)
    if (a.score[i] !== b.score[i]) return a.score[i] - b.score[i];
  return 0;
}
function insert(r, id, k) {
  const s = r.slice();
  s.splice(k, 0, id);
  return s;
}
function courier(i, d, m, log) {
  const name = ["Violet", "Amber"][i];
  // Search only this courier's insertions; a late job can migrate from the other route.
  return (plan, focus) => {
    let best = plan,
      count = 0;
    for (const id of focus) {
      const base = plan.routes.map((r) => r.filter((x) => x !== id));
      for (let k = 0; k <= base[i].length; k++) {
        const routes = base.slice();
        routes[i] = insert(base[i], id, k);
        const bid = evaluate(routes, d, m);
        count++;
        if (compare(bid, best) < 0) best = bid;
      }
    }
    log(
      name,
      "Dispatcher",
      "bidInsertion",
      { focus },
      { count, score: best.score, routes: best.routes },
    );
    return best;
  };
}
function exchanges(plan, d, m, log) {
  const ids = plan.routes.flat();
  let best = plan,
    count = 0;
  for (const a of ids)
    for (const b of ids)
      if (a < b) {
        const bid = evaluate(
          plan.routes.map((r) => r.map((x) => (x === a ? b : x === b ? a : x))),
          d,
          m,
        );
        count++;
        if (compare(bid, best) < 0) best = bid;
      }
  log(
    "Exchange",
    "Dispatcher",
    "swapPairs",
    { routes: plan.routes },
    { count, score: best.score, routes: best.routes },
  );
  return best;
}
function inspect(plan, d, log) {
  const ids = plan.routes.flat();
  if (
    ids.length !== d.jobs.length ||
    new Set(ids).size !== ids.length ||
    ids.some((i) => !valid(i, 1, d.jobs.length))
  )
    throw Error("Assignment integrity failure");
  const issues = plan.drivers
    .flatMap((a) => a.stops.filter((s) => s.over))
    .sort((a, b) => b.over - a.over);
  const focus = issues.length
    ? [
        ...new Set(
          issues.flatMap((s) => {
            const r = plan.routes.find((v) => v.includes(s.id));
            return r.slice(0, r.indexOf(s.id) + 1);
          }),
        ),
      ]
    : ids;
  log(
    "Auditor",
    "Couriers",
    "checkDeadlines",
    { routes: plan.routes },
    { issues, focus, unique: true },
  );
  return focus;
}
const { features, predict } = require("./policy");
async function run(d, request = fetch, train = null) {
  check(d);
  const events = [],
    history = [],
    start = performance.now();
  const log = (from, to, tool, input, output) =>
    events.push({
      round: Math.max(0, history.length - 1),
      from,
      to,
      tool,
      input,
      output,
    });
  const [source, m] = await travel(
    d,
    [d.hub, ...d.jobs.map((j) => j.xy)],
    log,
    request,
  );
  const ids = d.jobs.map((_, i) => i + 1),
    todo = new Set(ids),
    routes = [[], []],
    clock = d.delay.slice();
  while (todo.size) {
    const i = clock[0] <= clock[1] ? 0 : 1,
      last = routes[i].at(-1) || 0;
    const id = [...todo].sort((x, y) => m[last][x] - m[last][y])[0];
    routes[i].push(id);
    todo.delete(id);
    clock[i] += m[last][id] + d.jobs[id - 1].service;
  }
  let plan = evaluate(routes, d, m);
  log(
    "Dispatcher",
    "Auditor",
    "nearestAvailable",
    { jobs: ids.length, delay: d.delay },
    { routes, score: plan.score },
  );
  history.push(plan);
  const team = [courier(0, d, m, log), courier(1, d, m, log)];
  let reason;
  for (;;) {
    const focus = inspect(plan, d, log);
    if (history.length > d.limit) {
      reason = d.limit ? "Revision limit" : "First pass only";
      break;
    }
    const x = features(plan, ids.length, focus);
    const probability = predict(x, require("./weights.json"));
    const swapFirst = probability > 0.5;
    log(
      "Strategist",
      swapFirst ? "Exchange" : "Couriers",
      "logisticPolicy",
      { features: x },
      { swapProbability: probability },
    );
    const bids = () => team.map((c) => c(plan, focus)).sort(compare)[0];
    const swap = () => exchanges(plan, d, m, log);
    let best;
    if (train) {
      const u = bids(),
        v = swap(),
        c = compare(v, u);
      if (c) train.push([x, Number(c < 0)]);
      best = c < 0 ? v : u;
    } else {
      best = swapFirst ? swap() : bids();
      if (compare(best, plan) >= 0) best = swapFirst ? bids() : swap();
    }
    if (compare(best, plan) >= 0) {
      reason = "No improving bid";
      break;
    }
    log(
      "Dispatcher",
      "Auditor",
      "commit",
      { previous: plan.score },
      { score: best.score, routes: best.routes },
    );
    history.push(best);
    plan = best;
  }
  log(
    "Dispatcher",
    "Human",
    "stop",
    { limit: d.limit },
    { reason, review: !!plan.score[0] || source === "Fallback estimate" },
  );
  const record = {
    version: 1,
    source,
    matrix: m,
    jobs: d.jobs.map(({ due, service }) => ({ due, service })),
    delay: d.delay,
    limit: d.limit,
    history,
    events,
    reason,
  };
  return {
    ...record,
    hash: digest(record),
    ms: Math.round(performance.now() - start),
  };
}
module.exports = { run, compare, digest };
