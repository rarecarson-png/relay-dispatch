module.exports = function generate(seed) {
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const num = (n) => Math.floor(rand() * n);
  return () => ({
    mode: "estimate",
    limit: 8,
    speed: 20 + num(25),
    hub: [40.68, -74.23],
    delay: [0, num(26)],
    jobs: Array.from({ length: 5 + num(12) }, () => ({
      xy: [40.62 + rand() * 0.12, -74.31 + rand() * 0.16],
      due: 20 + num(110),
      service: 1 + num(7),
    })),
  });
};
