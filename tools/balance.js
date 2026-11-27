// npm run balance: AI against AI, headless, to measure difficulty levels. Same seeds -> same results.
const S = require('../src/sim.js');

function play(levelA, levelB, seed) {
  const m = S.createMatch(seed), a = S.makeRival('a', levelA, seed * 7 + 1), b = S.makeRival('b', levelB, seed * 13 + 5);
  while (!m.over) S.step(m, { a: a(m), b: b(m) });
  return m;
}

function series(x, y, n) {
  const tally = { x: 0, y: 0, draw: 0, cut: 0, crash: 0, time: 0, secs: 0 };
  for (let i = 1; i <= n; i++) {
    const swap = i % 2 === 0;                                   // alternate sides so position bias cancels
    const m = play(swap ? y : x, swap ? x : y, i);
    const winner = m.winner === null ? null : (m.winner === 'a') !== swap ? 'x' : 'y';
    tally[winner || 'draw']++;
    tally[m.reason]++;
    tally.secs += m.t;
  }
  tally.secs = +(tally.secs / n).toFixed(1);
  return tally;
}

module.exports = { play, series };
if (require.main === module) {
  for (const [x, y] of [['hard', 'easy'], ['hard', 'medium'], ['medium', 'easy'], ['medium', 'medium']]) console.log(`${x} vs ${y}:`, JSON.stringify(series(x, y, 200)));
}
