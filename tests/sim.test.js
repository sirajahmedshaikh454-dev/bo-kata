const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/sim.js');
const { series } = require('../tools/balance.js');

const none = { a: {}, b: {} };
const run = (m, secs, inputs) => { const n = Math.round(secs / S.DT); for (let i = 0; i < n; i++) S.step(m, inputs || none); return m; };

test('segments cross or not', () => {
  assert.ok(S.segIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }));
  assert.strictEqual(S.segIntersect({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 5, y: 0 }, { x: 5, y: 9 }), null);
  assert.strictEqual(S.segIntersect({ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 0, y: 1 }, { x: 9, y: 1 }), null);
});

test('the same seed and inputs give the identical match', () => {
  const go = () => { const m = S.createMatch(5), a = S.makeRival('a', 'medium', 1), b = S.makeRival('b', 'hard', 2); while (!m.over) S.step(m, { a: a(m), b: b(m) }); return [m.t, m.winner, m.reason, m.kites.a.x, m.kites.b.y]; };
  assert.deepStrictEqual(go(), go());
});

test('a slack line makes the kite spin; pulling freezes the heading', () => {
  const m = S.createMatch(1);
  const th0 = m.kites.a.th;
  run(m, 0.25, { a: { spin: 1 }, b: {} });
  assert.notStrictEqual(m.kites.a.th, th0);
  const th1 = m.kites.a.th;
  run(m, 0.25, { a: { pull: true, spin: -1 }, b: {} });
  assert.strictEqual(m.kites.a.th, th1);
});

test('spin direction follows the input, and dheel spins faster', () => {
  const turn = (inp) => { const m = S.createMatch(1); m.kites.a.th = 3; run(m, 0.1, { a: inp, b: {} }); return Math.atan2(Math.sin(m.kites.a.th - 3), Math.cos(m.kites.a.th - 3)); };
  assert.ok(turn({ spin: 1 }) > 0 && turn({ spin: -1 }) < 0);
  assert.ok(turn({ spin: 1, dheel: true }) > turn({ spin: 1 }));
});

test('pulling flies the kite where its nose points', () => {
  for (const [th, check] of [[0, (dx, dy) => dy < -40], [Math.PI / 2, (dx) => dx > 40], [-Math.PI / 2, (dx) => dx < -40]]) {
    const m = S.createMatch(2);
    const k = m.kites.a; k.x = 400; k.y = 300; k.len = 500; k.th = (th + Math.PI * 2) % (Math.PI * 2); k.vx = k.vy = 0;
    run(m, 0.5, { a: { pull: true }, b: {} });
    assert.ok(check(k.x - 400, k.y - 300), `heading ${th}: moved ${(k.x - 400).toFixed(1)}, ${(k.y - 300).toFixed(1)}`);
  }
});

test('the line never stretches beyond its length, and pulling reels it in while dheel pays it out', () => {
  const m = S.createMatch(3), k = m.kites.a, r = S.rng(9);
  for (let i = 0; i < 4000; i++) {
    const inp = { pull: r() < 0.4, dheel: r() < 0.3, spin: r() < 0.5 ? -1 : 1 };
    S.step(m, { a: inp, b: {} });
    if (m.over) break;
    assert.ok(Math.hypot(k.x - k.anchor.x, k.y - k.anchor.y) <= k.len + 0.01);
    assert.ok(k.len >= S.C.MIN_LEN && k.len <= S.C.MAX_LEN);
    assert.ok([k.x, k.y, k.vx, k.vy, k.th].every(Number.isFinite));
  }
  const m2 = S.createMatch(3), a = m2.kites.a; const l0 = a.len;
  run(m2, 0.3, { a: { pull: true }, b: {} }); assert.ok(a.len < l0);
  const l1 = a.len; run(m2, 0.3, { a: { dheel: true }, b: {} }); assert.ok(a.len > l1);
});

test('lines damage each other only while crossed', () => {
  const m = S.createMatch(4);
  run(m, 1);
  assert.strictEqual(m.crossing, null);
  assert.strictEqual(m.kites.a.integrity, 100);
  // put the kites on each other's side so the lines must cross
  const { a, b } = m.kites;
  a.x = 640; a.y = 230; a.len = Math.hypot(a.x - a.anchor.x, a.y - a.anchor.y); b.x = 360; b.y = 230; b.len = a.len;
  assert.ok(S.findCrossing(a, b));
  run(m, 0.3, { a: { dheel: true }, b: {} });
  assert.ok(b.integrity < 100, 'the fast-moving line saws the idle one');
  assert.ok(100 - b.integrity > 100 - a.integrity, 'and saws harder than it is sawed');
});

test('a kite that hits the ground loses', () => {
  const m = S.createMatch(6), k = m.kites.a;
  k.th = Math.PI; k.y = 480; k.x = 400; k.len = 600;
  run(m, 1.5, { a: { pull: true }, b: { pull: true } });
  assert.ok(m.over);
  assert.strictEqual(m.winner, 'b');
  assert.strictEqual(m.reason, 'crash');
});

test('every match ends, with finite state, well within the time limit', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const m = S.createMatch(seed), a = S.makeRival('a', 'medium', seed), b = S.makeRival('b', 'easy', seed + 1);
    let n = 0;
    while (!m.over && n++ < 200000) S.step(m, { a: a(m), b: b(m) });
    assert.ok(m.over, `seed ${seed}`);
    assert.ok(m.t <= S.C.ROUND_LIMIT + 0.01);
    for (const k of Object.values(m.kites)) assert.ok([k.x, k.y, k.integrity].every(Number.isFinite), `seed ${seed}`);
  }
});

test('the difficulty ladder is real: the stronger rival wins most matches', () => {
  const hardEasy = series('hard', 'easy', 120), hardMed = series('hard', 'medium', 120), medEasy = series('medium', 'easy', 120);
  for (const [name, t] of [['hard>easy', hardEasy], ['hard>medium', hardMed], ['medium>easy', medEasy]]) assert.ok(t.x > t.y * 1.2, `${name}: ${t.x} vs ${t.y}`);
  assert.ok(hardEasy.secs < 40 && hardEasy.time === 0, 'rounds are short and decided');
});

// ---- found by an independent review ----
const { BLIND, winRate } = require('../tools/exploits.js');

test('blind strategies (hold one button, tap on a timer) cannot beat the hard rival, and mostly lose to medium', () => {
  for (const name of Object.keys(BLIND)) {
    assert.ok(winRate(name, 'hard', 40) <= 0.3, `${name} beats hard ${winRate(name, 'hard', 40)}`);
    assert.ok(winRate(name, 'medium', 40) <= 0.55, `${name} beats medium ${winRate(name, 'medium', 40)}`);
  }
});

test('winding the line all the way in brings the kite down', () => {
  const m = S.createMatch(11);
  for (let i = 0; i < 60 * 120 * 1 && !m.over; i++) S.step(m, { a: { pull: true }, b: { dheel: true } });
  assert.ok(m.over);
  assert.strictEqual(m.winner, 'b');
});

test('jittering pull and dheel does not saw harder than steady release', () => {
  const sawAfter = (input) => { const m = S.createMatch(12), k = m.kites.a; k.len = 350; for (let i = 0; i < 240; i++) S.step(m, { a: input(i), b: {} }); return k.slip; };
  const jitter = sawAfter((i) => (Math.floor(i / 12) % 2 ? { pull: true } : { dheel: true }));
  const steady = sawAfter(() => ({ dheel: true }));
  assert.ok(jitter < steady * 0.7, `jitter ${jitter.toFixed(0)} vs steady ${steady.toFixed(0)}`);
});
