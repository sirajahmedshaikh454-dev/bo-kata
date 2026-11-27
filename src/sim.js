// Bo Kata: the kite-fighting simulation. No DOM, no randomness except a seeded generator, fixed time step.
//
// A single-line fighter kite is steered by tension (see the README):
//   PULL the line  -> the kite stops spinning and flies in the direction its nose points.
//   SLACK the line -> the kite spins; time your next pull for the moment the nose points where you want to go.
//   DHEEL (release) -> the kite spins faster, drifts downwind and sinks, and the line runs out.
// PECHA (crossed lines): the line that is sliding faster through the crossing saws the other one. This is a simplified model.
(function (root) {
  const W = 1000, H = 600, GROUND = 562, DT = 1 / 120;
  const C = {
    FLY: 215,            // speed along the nose while pulling (units/s)
    SPIN: 3.3, SPIN_DHEEL: 4.7,          // radians per second
    REEL_IN: 42, PAY_OUT: 150, IDLE_SLIP: 34,   // how fast line moves through the hands
    MIN_LEN: 90, MAX_LEN: 650,
    SAW: 0.22,           // damage per second per unit of sawing speed
    HEAL: 6,             // string integrity regained per second when not crossed
    FLOW_TIME: 0.45,     // seconds of smoothing on line speed
    REEL_LIMIT: 1.2,     // seconds with the line fully wound in before the kite counts as brought down
    ROUND_LIMIT: 90,     // seconds
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function makeKite(anchorX, x, y, th) {
    const anchor = { x: anchorX, y: GROUND - 18 };
    return { anchor, x, y, vx: 0, vy: 0, th, len: Math.hypot(x - anchor.x, y - anchor.y), slip: 0, flow: 0, reeled: 0, integrity: 100, alive: true, spinDir: 1, trail: [] };
  }

  function createMatch(seed) {
    const r = rng(seed || 1);
    return {
      seed, r, t: 0, over: false, winner: null, reason: '',
      wind: { base: (r() * 36 - 6), p1: r() * 6.28, p2: r() * 6.28 },     // mostly a gentle push to the right, with gusts
      kites: { a: makeKite(230, 300 + r() * 60, 200 + r() * 60, r() * 1 - 0.5), b: makeKite(770, 640 + r() * 60, 200 + r() * 60, r() * 1 - 0.5) },
      crossing: null,
    };
  }

  const windAt = (s) => s.wind.base + 22 * Math.sin(s.t * 0.37 + s.wind.p1) + 12 * Math.sin(s.t * 1.13 + s.wind.p2);

  // input: { pull: bool, dheel: bool, spin: -1 | 1 }   (pull wins over dheel)
  function stepKite(s, k, input) {
    const wind = windAt(s);
    if (!k.alive) {                                        // a cut kite floats away
      k.vx += (wind * 1.6 - k.vx) * DT; k.vy += (38 - k.vy) * DT;
      k.x += k.vx * DT; k.y = Math.min(GROUND, k.y + k.vy * DT); k.th += 2.4 * DT; k.len += 40 * DT;
      return;
    }
    const pull = !!input.pull, dheel = !pull && !!input.dheel;
    k.spinDir = input.spin < 0 ? -1 : 1;
    if (!pull) k.th = (k.th + k.spinDir * (dheel ? C.SPIN_DHEEL : C.SPIN) * DT + Math.PI * 4) % (Math.PI * 2);
    let tx, ty;
    if (pull) { tx = Math.sin(k.th) * C.FLY + wind * 0.3; ty = -Math.cos(k.th) * C.FLY; }
    else if (dheel) { tx = wind * 1.4; ty = 20; }
    else { tx = wind; ty = 14; }
    const follow = pull ? 6 : 2.5;
    k.vx += (tx - k.vx) * Math.min(1, follow * DT); k.vy += (ty - k.vy) * Math.min(1, follow * DT);
    const before = k.len;
    k.len = clamp(k.len + (pull ? -C.REEL_IN : dheel ? C.PAY_OUT : C.IDLE_SLIP) * DT, C.MIN_LEN, C.MAX_LEN);
    // Sawing needs the line to keep running one way: smooth the signed speed over about half a second, so jittering
    // between pull and dheel averages out instead of sawing twice as hard.
    k.flow += ((k.len - before) / DT - k.flow) * Math.min(1, DT / C.FLOW_TIME);
    k.slip = Math.abs(k.flow);
    k.reeled = k.len <= C.MIN_LEN + 0.5 ? k.reeled + DT : 0;           // the line is wound all the way in
    k.x += k.vx * DT; k.y += k.vy * DT;

    // the line cannot stretch: pull the kite back onto the circle and drop its outward velocity
    const dx = k.x - k.anchor.x, dy = k.y - k.anchor.y, d = Math.hypot(dx, dy) || 1;
    if (d > k.len) {
      const ux = dx / d, uy = dy / d;
      k.x = k.anchor.x + ux * k.len; k.y = k.anchor.y + uy * k.len;
      const out = k.vx * ux + k.vy * uy;
      if (out > 0) { k.vx -= out * ux; k.vy -= out * uy; }
    }
    if (k.x < 24) { k.x = 24; k.vx = Math.abs(k.vx) * 0.4; }
    if (k.x > W - 24) { k.x = W - 24; k.vx = -Math.abs(k.vx) * 0.4; }
    if (k.y < 26) { k.y = 26; k.vy = Math.abs(k.vy) * 0.3; }
  }

  // The line as a sagging curve from the hands to the kite (slack line sags more). Returns points.
  function linePoints(k, n) {
    n = n || 14;
    const slack = clamp(k.len - Math.hypot(k.x - k.anchor.x, k.y - k.anchor.y), 0, 220);
    const cx = (k.anchor.x + k.x) / 2, cy = (k.anchor.y + k.y) / 2 + 16 + slack * 0.55;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push({ x: u * u * k.anchor.x + 2 * u * t * cx + t * t * k.x, y: u * u * k.anchor.y + 2 * u * t * cy + t * t * k.y });
    }
    return pts;
  }

  function segIntersect(p, p2, q, q2) {
    const rx = p2.x - p.x, ry = p2.y - p.y, sx = q2.x - q.x, sy = q2.y - q.y, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((q.x - p.x) * sy - (q.y - p.y) * sx) / den, u = ((q.x - p.x) * ry - (q.y - p.y) * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: p.x + t * rx, y: p.y + t * ry } : null;
  }

  function findCrossing(a, b) {
    const A = linePoints(a), B = linePoints(b);
    for (let i = 1; i < A.length - 1; i++) for (let j = 1; j < B.length - 1; j++) {
      const hit = segIntersect(A[i], A[i + 1], B[j], B[j + 1]);
      if (hit) return hit;
    }
    return null;
  }

  // how hard one line saws: line moving through the crossing, from reeling and from the kite's own motion
  const sawSpeed = (k) => k.slip + 0.28 * Math.hypot(k.vx, k.vy);

  function step(s, inputs) {
    if (s.over) { stepKite(s, s.kites.a, {}); stepKite(s, s.kites.b, {}); s.t += DT; return s; }
    const { a, b } = s.kites;
    stepKite(s, a, inputs.a || {});
    stepKite(s, b, inputs.b || {});
    s.t += DT;
    const cross = a.alive && b.alive ? findCrossing(a, b) : null;
    s.crossing = cross;
    if (cross) {
      a.integrity -= C.SAW * sawSpeed(b) * DT;
      b.integrity -= C.SAW * sawSpeed(a) * DT;
    } else {
      a.integrity = Math.min(100, a.integrity + C.HEAL * DT);
      b.integrity = Math.min(100, b.integrity + C.HEAL * DT);
    }
    const aOut = a.integrity <= 0, bOut = b.integrity <= 0, aCrash = a.y > GROUND - 10, bCrash = b.y > GROUND - 10 || b.reeled > C.REEL_LIMIT, aDown = aCrash || a.reeled > C.REEL_LIMIT;
    if (aOut || bOut || aDown || bCrash) {
      let loser;
      if (aOut && bOut) loser = a.integrity < b.integrity ? 'a' : 'b';
      else if (aOut) loser = 'a';
      else if (bOut) loser = 'b';
      else if (aDown && bCrash) loser = a.y > b.y ? 'a' : 'b';
      else loser = aDown ? 'a' : 'b';
      finish(s, loser === 'a' ? 'b' : 'a', (loser === 'a' ? aOut : bOut) ? 'cut' : s.kites[loser].reeled > C.REEL_LIMIT ? 'reeled' : 'crash');
      s.kites[loser].alive = false;
    } else if (s.t >= C.ROUND_LIMIT) finish(s, a.integrity === b.integrity ? null : a.integrity > b.integrity ? 'a' : 'b', 'time');
    return s;
  }
  function finish(s, winner, reason) { s.over = true; s.winner = winner; s.reason = reason; }

  // ---------- the rival ----------
  const SKILLS = {
    easy: { name: 'Chhota Ustad', every: 0.42, tol: 0.75, slip: 0.30, smart: 0.25 },
    medium: { name: 'Pappu Pehlwan', every: 0.22, tol: 0.42, slip: 0.12, smart: 0.65 },
    hard: { name: 'Ustad Bashir', every: 0.09, tol: 0.24, slip: 0.03, smart: 0.95 },
  };
  const angleTo = (fx, fy, tx, ty) => Math.atan2(tx - fx, -(ty - fy));
  const diff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  // Returns a controller function (state) -> input for side 'a' or 'b'. All its randomness comes from its own seeded generator.
  function makeRival(side, level, seed) {
    const sk = SKILLS[level] || SKILLS.medium, r = rng(seed);
    let next = 0, last = { pull: false, dheel: false, spin: 1 }, pechaMode = 'pull', pechaUntil = 0, paying = false;
    return (s) => {
      if (s.t < next) return last;
      next = s.t + sk.every * (0.7 + r() * 0.6);
      const me = s.kites[side], foe = s.kites[side === 'a' ? 'b' : 'a'];
      if (r() < sk.slip) { last = { pull: r() < 0.5, dheel: r() < 0.25, spin: r() < 0.5 ? -1 : 1 }; return last; }
      // 1. stay out of the ground
      const low = me.y > GROUND - 170 && Math.cos(me.th) < 0.2;
      // keep enough line out to reach across the sky: release until there is plenty, climbing whenever the nose points up
      if (me.len < 330) paying = true; else if (me.len > 440) paying = false;
      if (me.len < 160) { last = { pull: false, dheel: true, spin: last.spin }; return last; }
      if (paying && !s.crossing) {
        const up = Math.abs(diff(0, me.th)) < Math.max(0.5, sk.tol);
        last = up && me.y > GROUND - 170 && me.len > 190 ? { pull: true, dheel: false, spin: last.spin } : { pull: false, dheel: true, spin: diff(0, me.th) >= 0 ? 1 : -1 };
        return last;
      }
      let want;
      if (me.y > GROUND - 170) want = 0;                                              // nose up
      else if (s.crossing) {
        // 2. in a pecha: a clever flyer keeps the line moving fast and switches between pulling and releasing
        if (s.t > pechaUntil) { pechaUntil = s.t + 0.35 + r() * 0.5; pechaMode = r() < sk.smart ? (me.len > 380 ? 'pull' : r() < 0.6 ? 'dheel' : 'pull') : 'idle'; }
        if (pechaMode === 'dheel') { last = { pull: false, dheel: true, spin: last.spin }; return last; }
        if (pechaMode === 'pull') { last = { pull: Math.cos(me.th) > -0.2, dheel: false, spin: last.spin }; return last; }
        last = { pull: false, dheel: false, spin: last.spin }; return last;
      } else {
        // 3. hunt: aim above the middle of the rival's line so the two lines must cross
        const pts = linePoints(foe);
        const aim = pts[Math.floor(pts.length * 0.62)];
        const tx = aim.x + (me.anchor.x < foe.anchor.x ? 140 : -140), ty = Math.max(70, aim.y - 50);       // beyond the rival's line, so the lines must cross
        want = angleTo(me.x, me.y, tx, ty);
      }
      const d = diff(want, me.th);
      const aligned = Math.abs(d) < sk.tol;
      last = { pull: aligned && !low, dheel: false, spin: d >= 0 ? 1 : -1 };
      return last;
    };
  }

  const api = { W, H, GROUND, DT, C, SKILLS, rng, createMatch, step, windAt, linePoints, segIntersect, findCrossing, sawSpeed, makeRival };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KiteSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
