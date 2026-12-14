const express = require("express");
const { run } = require("../engine");
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "24kb" }));
app.post("/api/plan", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store").json(await run(req.body));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.get("/api/plan", async (req, res) => {
  const d = require("../public/sample.json");
  if (req.query.case === "invalid")
    return run({}).catch((e) => res.status(400).json({ error: e.message }));
  else
    return res.json(
      await run({
        ...d,
        mode: req.query.case === "outage" ? "outage" : "estimate",
        limit: req.query.case === "first" ? 0 : 8,
      }),
    );
});
app.use((err, req, res, next) =>
  res.status(400).json({ error: "Invalid JSON or oversized request" }),
);
module.exports = app;
