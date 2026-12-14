// Scaled features of the audited state, available before any bids.
function features(p, n, focus) {
  const [a, b] = p.drivers;
  return [
    1,
    n / 20,
    p.score[0] / n,
    p.score[1] / (60 * n),
    Math.abs(a.end - b.end) / 120,
    Math.abs(a.stops.length - b.stops.length) / n,
    focus.length / n,
    p.score[3] / (n * 20),
  ];
}
const predict = (x, w) =>
  1 / (1 + Math.exp(-x.reduce((s, v, i) => s + v * w[i], 0)));
module.exports = { features, predict };
