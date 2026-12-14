const { run } = require("./engine"),
  { predict } = require("./policy"),
  next = require("./scenarios")(173);
async function fit() {
  const data = [],
    w = Array(8).fill(0);
  for (let i = 0; i < 600; i++) await run(next(), fetch, data);
  for (let epoch = 0; epoch < 80; epoch++)
    for (const [x, y] of data) {
      const err = y - predict(x, w);
      x.forEach((v, i) => (w[i] += (0.05 / (1 + epoch / 10)) * err * v));
    }
  require("fs").writeFileSync("weights.json", JSON.stringify(w) + "\n");
  console.log(
    "Non-tied decisions",
    data.length,
    "swap wins",
    data.filter((v) => v[1]).length,
    w,
  );
}
fit();
