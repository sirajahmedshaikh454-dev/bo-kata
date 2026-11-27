// Drawing, input, sound and match flow. The rules live in sim.js.
(function () {
  const S = window.KiteSim, $ = (id) => document.getElementById(id);
  const cv = $('game'), g = cv.getContext('2d');
  const BEST_OF = 5;
  let store = { wins: 0, losses: 0, streak: 0, best: 0, level: 'medium', muted: false };
  try { const v = JSON.parse(localStorage.getItem('bokata') || '{}'); for (const k of ['wins', 'losses', 'streak', 'best']) if (Number.isFinite(v[k]) && v[k] >= 0) store[k] = Math.floor(v[k]); if (S.SKILLS.hasOwnProperty(v.level)) store.level = v.level; store.muted = v.muted === true; } catch (e) { /* storage may be blocked or corrupt */ }
  const save = () => { try { localStorage.setItem('bokata', JSON.stringify(store)); } catch (e) { /* ignore */ } };

  const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let match = null, rival = null, score = { a: 0, b: 0 }, roundNo = 0, phase = 'menu', flash = 0, acc = 0, lastT = 0, particles = [], shake = 0, banner = '';
  const input = { pull: false, dheel: false, left: false, right: false, spin: 1, mouseSide: 0 };

  // ---------- sound (synthesised, no files) ----------
  let ac = null, windGain = null;
  function audio() {
    if (store.muted) return null;
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      const n = ac.sampleRate * 2, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < n; i++) { last = 0.96 * last + 0.04 * (Math.random() * 2 - 1); d[i] = last * 3; }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      windGain = ac.createGain(); windGain.gain.value = 0.0;
      src.connect(windGain).connect(ac.destination); src.start();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(freq, dur, type, vol, slideTo) {
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), gn = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, a.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
    gn.gain.setValueAtTime(vol, a.currentTime); gn.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.connect(gn).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
  }
  const cheer = () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.25), i * 90));
  const sad = () => tone(300, 0.7, 'sawtooth', 0.12, 90);

  // ---------- match flow ----------
  function newRound() {
    roundNo++;
    const seed = (Math.random() * 4294967295 >>> 0) || 1;
    match = S.createMatch(seed);
    rival = S.makeRival('b', store.level, (seed ^ 0x5bd1e995) >>> 0);
    particles = []; acc = 0; banner = `Round ${roundNo}`; flash = 1.2; phase = 'play'; releaseAll();
    $('overlay').hidden = true;
  }
  function startSeries() { audio(); score = { a: 0, b: 0 }; roundNo = 0; newRound(); }
  function endRound() {
    phase = 'over';
    const youWon = match.winner === 'a', loser = youWon ? match.kites.b : match.kites.a;
    if (match.winner) score[match.winner]++;
    if (match.reason === 'cut' && !calm) { for (let i = 0; i < 26; i++) particles.push({ x: loser.x, y: loser.y, vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.7) * 240, life: 1.4, c: ['#ffb703', '#e63946', '#8ecae6', '#fff4e0'][i % 4] }); shake = 0.45; }
    if (youWon) cheer(); else sad();
    const why = { cut: ['BO KATA!', 'Your line is cut'], crash: ['Rival crashed!', 'You hit the ground'], reeled: ['Rival reeled in!', 'You reeled all the way in'], time: ['Time! You win', 'Time!'] }[match.reason];
    banner = why[youWon ? 0 : 1];
    $('live').textContent = `${banner} Score ${score.a} to ${score.b}.`;
    const done = Math.max(score.a, score.b) > BEST_OF / 2 || roundNo >= BEST_OF;
    if (done) { if (score.a > score.b) { store.wins++; store.streak++; store.best = Math.max(store.best, store.streak); } else if (score.b > score.a) { store.losses++; store.streak = 0; } save(); }
    setTimeout(() => {
      if (phase !== 'over') return;
      if (done) {
        const win = score.a > score.b;
        showCard(win ? 'You win the match!' : score.a === score.b ? 'A draw' : 'Rival wins', `${score.a} - ${score.b} against ${S.SKILLS[store.level].name}. Matches won ${store.wins}, lost ${store.losses}, best streak ${store.best}.`, 'Play again', startSeries, false);
      } else showCard(youWon ? 'Bo kata!' : 'Next round', `Score ${score.a} - ${score.b}. Best of ${BEST_OF}.`, 'Next round', newRound, false);
    }, 1700);
  }
  let action = startSeries;
  function showCard(title, msg, label, fn, rules) {
    $('title').textContent = title; $('msg').textContent = msg; $('start').textContent = label; $('rules').hidden = !rules; action = fn; $('overlay').hidden = false; $('start').focus();
  }

  // ---------- input ----------
  const held = new Set(), ptr = { pull: false, dheel: false };
  const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'pull', ArrowDown: 'dheel', KeyA: 'left', KeyD: 'right', KeyW: 'pull', KeyS: 'dheel', Space: 'pull' };
  const keyed = (k) => [...held].some((c) => KEYS[c] === k);
  const ctl = (k) => !!(input[k] || ptr[k] || keyed(k));                         // touch buttons / programmatic, pointer, keyboard
  const SPIN = () => (ctl('left') ? -1 : ctl('right') ? 1 : input.mouseSide || input.spin);
  window.addEventListener('keydown', (e) => {
    const is = (sel) => !!(e.target && e.target.matches && e.target.matches(sel));      // events can target window or document
    if (e.ctrlKey || e.metaKey || e.altKey || is('select,input,textarea')) return;      // leave browser shortcuts alone
    if (e.code === 'Space' && phase !== 'play') { if (!$('overlay').hidden && !is('button') && !e.repeat) { e.preventDefault(); action(); } return; }
    const k = KEYS[e.code];
    if (!k || phase !== 'play') return;                                                 // outside a round, arrows scroll as usual
    e.preventDefault(); held.add(e.code);
    if (k === 'left' || k === 'right') { input.spin = k === 'left' ? -1 : 1; input.mouseSide = 0; }     // the last choice wins
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  const releaseAll = () => { input.pull = input.dheel = input.left = input.right = ptr.pull = ptr.dheel = false; held.clear(); document.querySelectorAll('#touch button').forEach((b) => b.classList.remove('on')); };
  window.addEventListener('blur', releaseAll);
  const sideOf = (e) => { const r = cv.getBoundingClientRect(); return e.clientX - r.left < r.width / 2 ? -1 : 1; };
  cv.addEventListener('pointerdown', (e) => {
    if (phase !== 'play') return;
    e.preventDefault(); cv.setPointerCapture(e.pointerId); audio();
    input.mouseSide = sideOf(e); input.spin = input.mouseSide;
    if (e.button === 2) ptr.dheel = true; else ptr.pull = true;
  });
  cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { input.mouseSide = sideOf(e); } });
  const up = () => { ptr.pull = false; ptr.dheel = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  document.querySelectorAll('#touch button').forEach((b) => {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); audio(); input[k] = true; if (k === 'left') input.spin = -1; if (k === 'right') input.spin = 1; input.mouseSide = 0; b.classList.add('on'); };
    const off = () => { input[k] = false; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  $('start').addEventListener('click', () => action());
  $('level').value = store.level;
  $('level').addEventListener('change', (e) => { if (S.SKILLS.hasOwnProperty(e.target.value)) { store.level = e.target.value; save(); phase = 'menu'; match = null; showCard('Bo Kata!', `New rival: ${S.SKILLS[store.level].name}.`, 'Fly!', startSeries, true); } });
  function muteLabel() { $('mute').textContent = store.muted ? 'Sound off' : 'Sound on'; }
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { releaseAll(); ac.suspend(); } else ac.resume(); });
  $('mute').addEventListener('click', () => { store.muted = !store.muted; save(); muteLabel(); if (store.muted && windGain) windGain.gain.value = 0; });
  $('help').addEventListener('click', () => {
    if (phase === 'over') return;                                   // the end-of-round card is about to appear
    if (phase === 'play') { phase = 'paused'; releaseAll(); showCard('Paused', 'Steer by tension, like a real single-line fighter kite.', 'Resume', () => { phase = 'play'; $('overlay').hidden = true; }, true); }
    else if (phase === 'paused') return;
    else showCard('How to play', 'Steer by tension, like a real single-line fighter kite.', 'Fly!', startSeries, true);
  });

  // ---------- drawing ----------
  // On a narrow screen the whole 1000 x 600 sky is shrunk, so draw kites and labels bigger there (the physics is unchanged).
  const zoom = () => (cv.clientWidth && cv.clientWidth < 560 ? 1.7 : 1);
  const font = (px, weight, family) => `${weight || 400} ${Math.round(px * zoom())}px ${family || 'system-ui'}`;
  const COLORS = { a: ['#ffb703', '#e63946'], b: ['#06d6a0', '#7b2cbf'] };
  function sky(t) {
    const grd = g.createLinearGradient(0, 0, 0, S.H);
    grd.addColorStop(0, '#2b1d52'); grd.addColorStop(0.45, '#b5446e'); grd.addColorStop(0.75, '#f28b50'); grd.addColorStop(1, '#ffd27a');
    g.fillStyle = grd; g.fillRect(0, 0, S.W, S.H);
    g.fillStyle = 'rgba(255,236,170,.85)'; g.beginPath(); g.arc(780, 370, 46, 0, 7); g.fill();
    for (let i = 0; i < 6; i++) {                                         // far-off kites
      const x = ((i * 197 + t * (6 + i)) % 1100) - 50, y = 80 + ((i * 83) % 190) + Math.sin(t * 1.3 + i) * 8, s = 6 + (i % 3) * 2;
      g.fillStyle = ['#ffd166', '#ef476f', '#118ab2', '#fff1d0'][i % 4]; diamond(x, y, s, s * 1.2, Math.sin(t + i) * 0.4); g.fill();
      g.strokeStyle = 'rgba(40,20,50,.35)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x, y + s); g.lineTo(x - 18, S.GROUND - 40); g.stroke();
    }
    // city silhouette with domes and minarets
    g.fillStyle = '#4a2352';
    const base = 505;
    g.beginPath(); g.moveTo(0, S.H);
    [[0, 500], [60, 500], [60, 470], [100, 470], [100, 505], [150, 505], [150, 440], [158, 424], [166, 440], [166, 505], [210, 505]].forEach((p) => g.lineTo(p[0], p[1]));
    g.arc(260, base, 46, Math.PI, 0); [[306, 505], [340, 505], [340, 480], [420, 480], [420, 505], [470, 505], [470, 400], [480, 382], [490, 400], [490, 505]].forEach((p) => g.lineTo(p[0], p[1]));
    g.arc(560, base, 62, Math.PI, 0); [[622, 505], [630, 505], [630, 400], [640, 382], [650, 400], [650, 505], [700, 505], [700, 465], [780, 465], [780, 505], [850, 505]].forEach((p) => g.lineTo(p[0], p[1]));
    g.arc(895, base, 40, Math.PI, 0); [[935, 505], [1000, 480], [1000, S.H]].forEach((p) => g.lineTo(p[0], p[1])); g.closePath(); g.fill();
    // near rooftops
    g.fillStyle = '#2a1135'; g.fillRect(0, 538, S.W, S.H - 538);
    g.fillStyle = '#3a1a47';
    for (let x = 0; x < S.W; x += 62) g.fillRect(x + 6, 532, 38, 10);
    g.fillStyle = '#ffd27a';
    for (let x = 20; x < S.W; x += 71) g.fillRect(x, 560 + (x % 3) * 6, 7, 9);
  }
  function diamond(x, y, w, h, a) {
    g.beginPath();
    const c = Math.cos(a), s = Math.sin(a), pt = (px, py) => [x + px * c - py * s, y + px * s + py * c];
    const p = [pt(0, -h), pt(w, 0), pt(0, h), pt(-w, 0)];
    g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < 4; i++) g.lineTo(p[i][0], p[i][1]); g.closePath();
  }
  function flyer(anchor, col, you) {                                        // a kid on a rooftop holding the line
    const x = anchor.x, y = anchor.y + 20;
    g.strokeStyle = '#150819'; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 7, y + 14); g.lineTo(x, y - 2); g.lineTo(x + 7, y + 14); g.moveTo(x, y - 2); g.lineTo(x, y - 22); g.moveTo(x, y - 16); g.lineTo(anchor.x, anchor.y); g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(x, y - 30, 8, 0, 7); g.fill();
    if (you) { g.fillStyle = '#fff4e0'; g.font = '700 13px system-ui'; g.textAlign = 'center'; g.fillText('YOU', x, y + 30); }
  }
  function drawLine(k, col) {
    const p = S.linePoints(k, 24);
    g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath(); g.moveTo(p[0].x, p[0].y); for (let i = 1; i < p.length; i++) g.lineTo(p[i].x, p[i].y); g.stroke();
  }
  function drawKite(k, cols, dt) {
    const tailBase = { x: k.x - Math.sin(k.th) * 26, y: k.y + Math.cos(k.th) * 26 };
    k.trail.unshift(tailBase); if (k.trail.length > 18) k.trail.pop();
    for (let i = k.trail.length - 1; i > 0; i--) { g.strokeStyle = i % 2 ? cols[0] : cols[1]; g.lineWidth = 4 - i * 0.18; g.beginPath(); g.moveTo(k.trail[i].x, k.trail[i].y + i * 0.9); g.lineTo(k.trail[i - 1].x, k.trail[i - 1].y + (i - 1) * 0.9); g.stroke(); }
    g.save(); g.translate(k.x, k.y); g.rotate(k.th); const z = zoom(); g.scale(z, z);
    g.fillStyle = cols[0]; diamond(0, 0, 28, 28, 0); g.fill();
    g.fillStyle = cols[1]; g.beginPath(); g.moveTo(0, -28); g.lineTo(28, 0); g.lineTo(0, 8); g.closePath(); g.fill(); g.beginPath(); g.moveTo(0, -28); g.lineTo(-28, 0); g.lineTo(0, 8); g.closePath(); g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = '#1a0a22'; g.lineWidth = 2; diamond(0, 0, 28, 28, 0); g.stroke();
    g.beginPath(); g.moveTo(0, -28); g.lineTo(0, 28); g.moveTo(-28, 0); g.quadraticCurveTo(0, -16, 28, 0); g.stroke();
    g.fillStyle = '#fff4e0'; g.beginPath(); g.arc(0, -6, 4, 0, 7); g.fill();
    g.fillStyle = cols[1]; g.beginPath(); g.moveTo(-9, 28); g.lineTo(0, 40); g.lineTo(9, 28); g.closePath(); g.fill();
    g.restore();
  }
  function bar(x, y, w, frac, col, label, right) {
    g.fillStyle = 'rgba(20,8,36,.65)'; g.fillRect(x, y, w, 14);
    g.fillStyle = col; const fw = Math.max(0, w * frac); g.fillRect(right ? x + w - fw : x, y, fw, 14);
    g.strokeStyle = 'rgba(255,244,224,.7)'; g.lineWidth = 1; g.strokeRect(x, y, w, 14);
    g.fillStyle = '#fff4e0'; g.font = font(14, 700); g.textAlign = right ? 'right' : 'left'; g.fillText(label, right ? x + w : x, y - 5);
  }

  function draw(dt) {
    g.save();
    if (shake > 0) { g.translate((Math.random() - 0.5) * shake * 18, (Math.random() - 0.5) * shake * 18); shake -= dt; }
    const t = match ? match.t : performance.now() / 1000;
    sky(t);
    if (match) {
      const { a, b } = match.kites;
      flyer(a.anchor, COLORS.a[0], true); flyer(b.anchor, COLORS.b[0], false);
      if (a.alive) drawLine(a, '#fff4e0'); if (b.alive) drawLine(b, '#c9f7e8');
      drawKite(b, COLORS.b, dt); drawKite(a, COLORS.a, dt);
      if (match.crossing && !match.over) {
        const c = match.crossing;
        for (let i = 0; i < 5; i++) { const ang = Math.random() * 7, r = 4 + Math.random() * 16; g.strokeStyle = i % 2 ? '#fff' : '#ffb703'; g.lineWidth = 2; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x + Math.cos(ang) * r, c.y + Math.sin(ang) * r); g.stroke(); }
        g.fillStyle = '#fff4e0'; g.font = font(20, 700, 'Georgia'); g.textAlign = 'center'; g.fillText('PECHA!', c.x, c.y - 22);
      }
      bar(24, 34, 220, a.integrity / 100, COLORS.a[0], 'Your line', false);
      bar(S.W - 244, 34, 220, b.integrity / 100, COLORS.b[0], S.SKILLS[store.level].name, true);
      g.fillStyle = '#fff4e0'; g.textAlign = 'center'; g.font = font(22, 700, 'Georgia'); g.fillText(`${score.a} - ${score.b}`, S.W / 2, 40);
      const w = S.windAt(match);
      g.font = font(13); g.fillText(`wind ${w >= 0 ? '→' : '←'} ${Math.round(Math.abs(w))}`, S.W / 2, 60);
      if (!match.over) { g.fillStyle = 'rgba(255,244,224,.8)'; g.font = font(13); g.fillText(ctl('pull') ? 'PULL' : ctl('dheel') ? 'DHEEL' : `spinning ${SPIN() < 0 ? '↺' : '↻'}`, a.x, a.y - 46); }
    }
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 240 * dt; p.life -= dt; g.fillStyle = p.c; g.globalAlpha = Math.max(0, p.life); g.fillRect(p.x, p.y, 6, 6); }
    g.globalAlpha = 1; particles = particles.filter((p) => p.life > 0);
    if (banner && (flash > 0 || (match && match.over))) {
      g.textAlign = 'center'; g.font = '900 64px Georgia'; g.lineWidth = 8; g.strokeStyle = '#2a1135'; g.fillStyle = '#ffb703'; g.strokeText(banner, S.W / 2, 220); g.fillText(banner, S.W / 2, 220); flash -= dt;
    }
    g.restore();
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0); lastT = now;
    update(dt);
    requestAnimationFrame(frame);
  }
  function update(dt) {
    if (match && phase !== 'menu' && phase !== 'paused') {
      acc += dt;
      while (acc >= S.DT) {
        acc -= S.DT;
        S.step(match, { a: { pull: ctl('pull'), dheel: ctl('dheel'), spin: SPIN() }, b: match.over ? {} : rival(match) });
        if (match.over && phase === 'play') endRound();
      }
      if (windGain && !store.muted) windGain.gain.value = 0.03 + Math.min(0.06, Math.abs(S.windAt(match)) / 900) + (match.crossing ? 0.05 : 0);
      if (match.crossing && !match.over && Math.random() < dt * 14) tone(900 + Math.random() * 900, 0.05, 'square', 0.05);
    } else if (windGain) windGain.gain.value = 0;
    draw(dt);
  }

  muteLabel();
  requestAnimationFrame(frame);
  // advance(): run the real update-and-draw loop for some seconds without waiting for frames (browsers pause frames in hidden tabs; used by checks).
  window.BoKata = { get match() { return match; }, input, get score() { return score; }, get phase() { return phase; }, store, advance(seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) update(1 / 60); } };
})();
