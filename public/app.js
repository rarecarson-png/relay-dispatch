const $ = (id) => document.getElementById(id),
  colors = ["#6747eb", "#e68516"];
let sample,
  d,
  data,
  step,
  busy = false;
const rows = (s) =>
  s
    .trim()
    .split(/\n/)
    .map((r) => r.split(",").map((x) => (x.trim() ? Number(x) : NaN)));
function travelOptions() {
  const mode = $("mode").value;
  $("custom").hidden = mode !== "matrix";
  $("note").textContent = {
    matrix: "Supply travel times for every pair, with zeros on the diagonal.",
    road: "Shares coordinates with OSRM. No live traffic. On failure, Relay uses distance estimates.",
    outage: "Tests a routing failure without sending coordinates to OSRM.",
    estimate:
      "Straight-line distance × 1.3 at the selected speed. No live traffic.",
  }[mode];
}
function loadForm(x) {
  for (const k of ["hub", "speed", "limit", "mode"]) $(k).value = x[k];
  $("jobs").value = x.jobs
    .map((j) => [...j.xy, j.due, j.service].join(", "))
    .join("\n");
  $("matrix").value = (x.matrix || data?.matrix || [])
    .map((r) => r.join(","))
    .join("\n");
  $("violet").value = x.delay[0];
  $("amber").value = x.delay[1];
  $("problem").textContent = "";
  travelOptions();
}
$("file").onchange = async (e) => {
  const f = e.target.files[0];
  if (f && f.size < 16000) $("jobs").value = await f.text();
  else $("problem").textContent = "Select a CSV under 16 KB.";
  e.target.value = "";
};
function edit() {
  if (!busy && d) {
    loadForm(d);
    $("editor").showModal();
  }
}
function apply() {
  const list = rows($("jobs").value),
    mode = $("mode").value;
  if (list.some((r) => r.length !== 4 || r.some((v) => !Number.isFinite(v))))
    return ($("problem").textContent =
      "Each row needs four numbers. Remove any header.");
  const next = {
    jobs: list.map(([a, b, due, service]) => ({ xy: [a, b], due, service })),
    hub: rows($("hub").value)[0],
    speed: $("speed").valueAsNumber,
    limit: $("limit").valueAsNumber,
    delay: [$("violet").valueAsNumber, $("amber").valueAsNumber],
    mode,
  };
  if (mode === "matrix") next.matrix = rows($("matrix").value);
  run(next);
}
function disrupt() {
  if (d) run({ ...d, delay: [d.delay[0] ? 0 : 20, d.delay[1]] });
}
async function run(next = d) {
  if (busy || !next) return;
  busy = true;
  $("status").textContent = "Planning routes and checking deadlines…";
  $("go").disabled = true;
  try {
    const res = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
      signal: AbortSignal.timeout(12000),
    });
    const out = await res.json();
    if (!res.ok) throw Error(out.error);
    data = out;
    d = next;
    $("editor").close();
    $("scenario").textContent =
      (JSON.stringify(sample.jobs) === JSON.stringify(d.jobs)
        ? "Union, NJ · Sample"
        : "Custom manifest"
      ).toUpperCase() +
      " · " +
      d.jobs.length +
      " STOPS";
    $("delayBtn").textContent = d.delay[0]
      ? "Clear Violet delay"
      : "Delay Violet +20m";
    render(data.history.length - 1);
  } catch (e) {
    $("problem").textContent = e.message;
    $("status").className = "warn";
    $("status").textContent =
      (data ? "Previous plan retained. " : "") +
      "Request failed. " +
      e.message +
      " Check settings and retry.";
  } finally {
    busy = false;
    $("go").disabled = false;
  }
}
function render(i) {
  step = i;
  $("result").hidden = false;
  const h = data.history,
    p = h[i],
    base = h[0].score,
    [miss, late, end, drive] = p.score,
    n = d.jobs.length,
    last = i === h.length - 1;
  $("status").className =
    miss || data.source === "Fallback estimate" ? "warn" : "";
  $("status").textContent =
    (last ? "Final plan" : "Earlier plan") +
    " · " +
    (miss
      ? miss + " late. Review deadlines before dispatch."
      : "All " + n + " stops on time. ") +
    (i
      ? " " +
        (base[0] - miss) +
        " fewer late stops, " +
        (drive - base[3] >= 0 ? "+" : "") +
        (drive - base[3]) +
        " min driving vs. first pass. "
      : " ") +
    (data.source === "Fallback estimate"
      ? "Routing failed. Verify fallback estimates. "
      : "") +
    "Violet starts +" +
    d.delay[0] +
    "m · Amber +" +
    d.delay[1] +
    "m";
  $("metrics").innerHTML = [
    "On-time stops",
    "Minutes late",
    "Last delivery",
    "Total driving",
  ]
    .map(
      (label, k) =>
        '<div class="metric">' +
        label +
        "<strong>" +
        [n - miss + " / " + n, late, end + " min", drive + " min"][k] +
        "<span>Initial " +
        (k ? base[k] : n - base[0]) +
        "</span></strong></div>",
    )
    .join("");
  $("steps").innerHTML = h
    .map(
      (_, j) =>
        '<button class="' +
        (j === i ? "on" : "") +
        '" onclick="render(' +
        j +
        ')">' +
        (j ? "R" + j : "First pass") +
        "</button>",
    )
    .join("");
  $("drivers").innerHTML = p.drivers
    .map(
      (a, k) =>
        '<div class="bar driver ' +
        (k ? "amber" : "") +
        '"><span>● ' +
        (k ? "Amber" : "Violet") +
        "</span><span>" +
        a.drive +
        " min driving</span></div>" +
        (a.stops
          .map(
            (s) =>
              '<div class="stop"><span>Stop ' +
              s.id +
              "</span><span>Done +" +
              s.finish +
              'm</span><span class="' +
              (s.over ? "late" : "") +
              '">' +
              (s.over
                ? s.over + "m late"
                : "Due +" + d.jobs[s.id - 1].due + "m") +
              "</span></div>",
          )
          .join("") || "<p>No stops assigned</p>"),
    )
    .join("");
  $("source").textContent = data.source + " · Schematic";
  draw(p);
  $("meta").textContent =
    "Round " +
    i +
    " of " +
    (h.length - 1) +
    " · " +
    data.events.length +
    " events total · " +
    data.reason +
    " · " +
    data.ms +
    " ms · SHA-256 " +
    data.hash.slice(0, 10);
  const commit = data.events.find((e) => e.round === i && e.tool === "commit");
  const changed = commit
    ? p.routes
        .map((r, k) =>
          r.join() === commit.output.routes[k].join()
            ? ""
            : (k ? "Amber" : "Violet") +
              " changes from " +
              (r.join(" > ") || "idle") +
              " to " +
              (commit.output.routes[k].join(" > ") || "idle"),
        )
        .filter(Boolean)
        .join(". ")
    : "";
  $("explain").textContent = commit
    ? changed +
      ". Late stops: " +
      miss +
      " to " +
      commit.output.score[0] +
      ". Select R" +
      (i + 1) +
      " to inspect the revised plan."
    : data.reason +
      ". " +
      (i ? "Select First pass to inspect the original bids. " : "") +
      "Expand a decision for tool inputs and outputs.";
  $("events").innerHTML = data.events
    .filter((e) => e.round === i)
    .map((e) => {
      const o = e.output;
      const desc = o.issues
        ? o.issues.length + " late · " + o.focus.length + " stops in search"
        : o.count
          ? o.count + " candidates · " + o.score[0] + " late"
          : o.score
            ? "Stops " +
              o.routes.map((r) => r.join(" > ") || "none").join(" / ")
            : o.swapProbability != null
              ? "Swap probability " + Math.round(100 * o.swapProbability) + "%"
              : o.reason || o.error || o.source || data.source;
      return (
        "<details><summary>" +
        e.from +
        " to " +
        e.to +
        " <code>" +
        e.tool +
        "</code><span>" +
        desc +
        "</span></summary><pre>" +
        JSON.stringify(e, null, 2) +
        "</pre></details>"
      );
    })
    .join("");
}
function draw(p) {
  const points = [d.hub, ...d.jobs.map((j) => j.xy)];
  const project = (k, size) => {
    const a = points.map((v) => v[k]),
      min = Math.min(...a),
      range = Math.max(...a) - min;
    return a.map((v) =>
      range ? Math.round(((v - min) / range) * size) : size / 2,
    );
  };
  const x = project(1, 550),
    y = project(0, 250),
    pos = points.map((_, i) => [65 + x[i], 305 - y[i]]);
  let lines = "",
    dots = "";
  p.drivers.forEach((a, k) => {
    let last = 0;
    a.stops.forEach((s) => {
      const [u, v] = pos[last],
        [x, y] = pos[s.id],
        c = colors[k],
        deg = (Math.atan2(y - v, x - u) * 180) / Math.PI;
      lines +=
        '<path d="M' +
        u +
        " " +
        v +
        " L" +
        x +
        " " +
        y +
        '" stroke="' +
        c +
        '" stroke-width="4"/><path transform="translate(' +
        (u + x) / 2 +
        " " +
        (v + y) / 2 +
        ") rotate(" +
        deg +
        ')" fill="' +
        c +
        '" d="M-6 -8L7 0L-6 8Z"/>';
      dots +=
        '<g transform="translate(' +
        x +
        " " +
        y +
        ')"><title>Stop ' +
        s.id +
        " · finish +" +
        s.finish +
        'm</title><circle r="19" stroke="' +
        (s.over ? "#e32c37" : "white") +
        '" stroke-width="4" fill="' +
        c +
        '"/><text y="6">' +
        s.id +
        "</text></g>";
      last = s.id;
    });
  });
  $("map").innerHTML =
    '<svg viewBox="0 0 680 360" role="img" aria-label="Projected stops and delivery order"><g font-family="monospace" font-size="12" fill="#838aa4"><text x="19" y="25">N ↑</text><text x="19" y="344">LAT ' +
    d.hub[0].toFixed(3) +
    "　 LON " +
    d.hub[1].toFixed(3) +
    "</text></g>" +
    lines +
    '<g fill="white" text-anchor="middle" font-size="17" font-weight="bold">' +
    dots +
    '<g transform="translate(' +
    pos[0].join(" ") +
    ')"><rect x="-28" y="-15" width="56" height="30" rx="7" fill="#191b32"/><text y="5" font-size="12">DEPOT</text></g></g></svg>';
}
function download(name, value) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([value], { type: "text/plain" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function csv() {
  const lines = [
    "round,source,driver,start_min,order,stop,lat,lon,leg_min,service_min,finish_min,due_min,late_min",
  ];
  data.history[step].drivers.forEach((a, k) =>
    a.stops.forEach((s, i) => {
      const j = d.jobs[s.id - 1];
      lines.push(
        [
          step,
          data.source,
          k ? "Amber" : "Violet",
          d.delay[k],
          i + 1,
          s.id,
          ...j.xy,
          s.leg,
          j.service,
          s.finish,
          j.due,
          s.over,
        ].join(","),
      );
    }),
  );
  download("driver-sheets-R" + step + ".csv", lines.join("\n"));
}
async function init() {
  try {
    sample = await (await fetch("/sample.json")).json();
    d = sample;
    await run();
  } catch {
    $("status").textContent = "Unable to load sample. Reload to retry.";
  }
}
init();
