// Three playable cuts. Weights come from the game's own 128x128 mass maps, split the same way the game does it.
const N = 128;
const OBJ = [
  { id: 'hammer', g: 620, room: 1.02, gap: .05, snd: 'slice_metal', title: 'Cut this hammer 50/50', sub: 'Drag one line across it. The scale decides.', hint: 'The head is the heavy part. Cut there.' },
  { id: 'icecream', g: 140, room: 1.08, gap: .075, snd: 'slice_soft', next: 'Next: ice cream', title: 'Now this ice cream', sub: 'Which is heavier, the cone or the scoops?', hint: 'The scoops weigh more than the cone.' },
  { id: 'planet', g: 900, room: 1.2, gap: .125, snd: 'slice_stone', next: 'Next: planet Earth', title: 'Now planet Earth', sub: 'One clean cut. See what is inside.', hint: 'Go through the middle this time.' },
];
const APPLE_PT = ''; // App Store Connect > Campaigns gives this number; empty = no campaign tag

/** Line in hammer space (x, y in -.5...5): nx*x + ny*y + c. Returns grams on the negative and positive side. */
function splitMass(map, l, grams) {
  const ext = (Math.abs(l.nx) + Math.abs(l.ny)) / N;
  let sum = 0, b = 0;
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const v = map[i];
    if (!v) continue;
    sum += v;
    b += v * Math.min(1, Math.max(0, .5 + (l.nx * ((x + .5) / N - .5) + l.ny * ((y + .5) / N - .5) + l.c) / ext));
  }
  return [(1 - b / sum) * grams, b / sum * grams];
}
function through(p, q) {
  const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy), nx = -dy / d, ny = dx / d;
  return { nx, ny, c: -(nx * p[0] + ny * p[1]) };
}
/** Points for one cut, 0 to 1000, as in the game. */
const scoreFor = d => d <= .5 ? Math.round(1000 - d * 50) : d >= 25 ? 0 : Math.round(975 * (1 - (d - .5) / 24.5) ** 2.2);
const pair = small => small.toFixed(1) + ' / ' + (100 - small).toFixed(1);

{
const $ = id => document.getElementById(id), cv = $('cv'), g = cv.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => 1 - (1 - clamp(t, 0, 1)) ** 3;
const bounce = t => { t = clamp(t, 0, 1); const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; };

/* challenge from a friend: ?s=2140 is their score out of 3000 */
const raw = new URLSearchParams(location.search).get('s');
const friend = raw && /^\d{1,4}$/.test(raw) && +raw <= 3000 ? +raw : null;

/* store links */
const camp = friend === null ? 'bio' : 'friend', ios = $('ios'), android = $('android');
android.href += '&referrer=' + encodeURIComponent('utm_source=evencut_site&utm_medium=web&utm_campaign=' + camp);
if (APPLE_PT) ios.href += '?pt=' + APPLE_PT + '&ct=site_' + camp + '&mt=8';
const ua = navigator.userAgent;
if (/Android/i.test(ua)) { $('stores').prepend(android); ios.classList.remove('main'); }
else if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) android.classList.remove('main');

/* sound: only the blade and the scale, after a touch */
let ac = null, muted = false; const buf = {};
function wake() {
  if (ac) { ac.resume(); return; }
  const A = window.AudioContext || window.webkitAudioContext;
  if (!A) return;
  ac = new A();
  for (const n of ['slice_metal', 'slice_soft', 'slice_stone', 'chop', 'scale']) fetch(n + '.mp3').then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(b => { buf[n] = b; }).catch(() => {});
}
function play(n, v) {
  if (muted || !ac || !buf[n]) return;
  const s = ac.createBufferSource(), k = ac.createGain();
  s.buffer = buf[n]; k.gain.value = v; s.connect(k).connect(ac.destination); s.start();
}
$('snd').onclick = () => { muted = !muted; $('snd').setAttribute('aria-pressed', String(!muted)); $('on').toggleAttribute('hidden', muted); $('off').toggleAttribute('hidden', !muted); };

/* state */
const img = {}, maps = {}, got = []; let at = 0, o = OBJ[0], map = null, W = 0, H = 0, S = 1, cx = 0, cy = 0, strip = 100;
let ph = 'aim', line = null, drag = null, touched = false, t0 = 0, res = null, raf = 0, landed = false, key = null;

function layout() {
  const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1);
  W = r.width; H = r.height; cv.width = Math.round(W * d); cv.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0);
  strip = clamp(H * .27, 92, 170);
  S = Math.min((H - strip) / o.room, W * (o.id === 'planet' ? .98 : 1.25)); cx = W / 2; cy = (H - strip) / 2 + S * (o.id === 'hammer' ? .012 : 0);
  if (res) for (const p of res.parts) p.art = cutArt(p.sgn);
  ask();
}
const ask = () => { if (!raf) raf = requestAnimationFrame(frame); };
const local = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - cx) / S, (e.clientY - r.top - cy) / S]; };
const thick = (x, y) => { const i = Math.floor((x + .5) * N), j = Math.floor((y + .5) * N); return i >= 0 && j >= 0 && i < N && j < N ? map[j * N + i] / 255 : 0; };
const solid = (x, y) => thick(x, y) > 0;

/** One half, with its cut faces and a soft shadow, drawn once. */
function cutArt(sgn) {
  const l = res.line, n = [l.nx * sgn, l.ny * sgn], dir = [l.ny, -l.nx], foot = [-l.nx * l.c, -l.ny * l.c];
  const P = Math.round(Math.min(1100, S * Math.min(3, devicePixelRatio || 1))), mk = () => { const c = document.createElement('canvas'); c.width = c.height = P; const q = c.getContext('2d'); q.scale(P, P); q.translate(.5, .5); return [c, q]; };
  const [c, q] = mk();
  q.save(); q.beginPath();
  for (const [u, v] of [[-3, 0], [3, 0], [3, 3], [-3, 3]]) q.lineTo(foot[0] + dir[0] * u + n[0] * v, foot[1] + dir[1] * u + n[1] * v);
  q.clip(); q.drawImage(img[o.id], -.5, -.5, 1, 1); q.restore();
  if (o.id !== 'hammer') { (o.id === 'planet' ? core : scoop)(q, l, n, dir, foot); return [c, shadow(c, P, mk)]; }
  for (const [a, b] of res.runs) {
    const w = b - a, m = (a + b) / 2, x = foot[0] + dir[0] * m, y = foot[1] + dir[1] * m, metal = y < -.245;
    const h = metal ? Math.min(.034, w * .3) : Math.min(.03, w * .3);
    q.save(); q.transform(dir[0], dir[1], -n[0], -n[1], x, y);
    q.beginPath();
    if (metal) {
      // follow the real thickness of the head along the cut
      const K = 40, hs = [];
      for (let i = 0; i <= K; i++) { let v = 0; for (let j = -4; j <= 4; j++) { const u = a + w * clamp((i + j) / K, 0, 1); v += thick(foot[0] + dir[0] * u, foot[1] + dir[1] * u); } const e = i / K * 2 - 1; hs.push((.007 + .027 * v / 9) * Math.sqrt(Math.max(0, 1 - e ** 8))); }
      for (let i = 0; i <= K; i++) q.lineTo(-w / 2 + w * i / K, -hs[i]);
      for (let i = K; i >= 0; i--) q.lineTo(-w / 2 + w * i / K, hs[i]);
      q.closePath();
    } else q.ellipse(0, 0, w / 2, h, 0, 0, 7);
    const k = q.createLinearGradient(-w / 2, -h, w / 2, h);
    if (metal) { k.addColorStop(0, '#c9ced2'); k.addColorStop(.45, '#9aa1a8'); k.addColorStop(.6, '#b4babf'); k.addColorStop(1, '#757c83'); }
    else { k.addColorStop(0, '#dcb27a'); k.addColorStop(1, '#b58450'); }
    q.fillStyle = k; q.fill(); q.lineWidth = .004; q.strokeStyle = metal ? '#5d6369' : '#6b4526'; q.stroke();
    if (!metal) { q.strokeStyle = 'rgba(107,69,38,.45)'; q.lineWidth = .0025; for (const e of [.66, .33]) { q.beginPath(); q.ellipse(0, 0, w / 2 * e, h * e, 0, 0, 7); q.stroke(); } }
    q.restore();
  }
  return [c, shadow(c, P, mk)];
}
function shadow(c, P, mk) {
  const [sh, z] = mk();
  z.setTransform(1, 0, 0, 1, 0, 0); z.shadowColor = 'rgba(0,0,0,.6)'; z.shadowBlur = P * .022; z.shadowOffsetX = P * 2; z.drawImage(c, -P * 2, 0);
  return sh;
}
/** Ice cream: the face follows the real thickness; its colour follows the height along the cone. */
function scoop(q, l, n, dir, foot) {
  const height = (x, y) => (x + .198) * .277 - (y - .457) * .961;
  const tone = h => h > .741 ? ['#fdf3dc', '#d9c9a4'] : h > .536 ? ['#fab6c4', '#d98a9b'] : ['#eaa58c', '#c07f3a'];
  for (const [a, b] of res.runs) {
    const w = b - a, K = 48, hs = [], P = i => [foot[0] + dir[0] * (a + w * i / K), foot[1] + dir[1] * (a + w * i / K)];
    for (let i = 0; i <= K; i++) { let v = 0; for (let j = -2; j <= 2; j++) v += thick(...P(clamp(i + j, 0, K))); hs.push((.004 + .066 * v / 5) * Math.sqrt(Math.max(0, 1 - (i / K * 2 - 1) ** 6))); }
    const m = P(K / 2), k = q.createLinearGradient(-w / 2, 0, w / 2, 0), e = q.createLinearGradient(-w / 2, 0, w / 2, 0);
    for (let i = 0; i < K; i++) { const t = tone(height(...P(i + .5))); for (const z of [i / K, (i + 1) / K]) { k.addColorStop(z, t[0]); e.addColorStop(z, t[1]); } }
    q.save(); q.transform(dir[0], dir[1], -n[0], -n[1], ...m); q.beginPath();
    for (let i = 0; i <= K; i++) q.lineTo(-w / 2 + w * i / K, -hs[i]);
    for (let i = K; i >= 0; i--) q.lineTo(-w / 2 + w * i / K, hs[i]);
    q.closePath(); q.fillStyle = k; q.fill(); q.lineWidth = .007; q.strokeStyle = e; q.stroke(); q.clip();
    for (let i = 0; i < 34; i++) { const x = (i * .618 % 1 - .5) * w, y = (i * .381 % 1 - .5) * .13; q.beginPath(); q.ellipse(x, y, .0035, .002, 0, 0, 7); q.fillStyle = 'rgba(150,60,60,.28)'; q.fill(); }
    q.restore();
  }
}
/** Earth: a slice through nested spheres, so an off-centre cut misses the core. */
function core(q, l, n, dir, foot) {
  const R = .464, d = Math.abs(l.c), tilt = .27;
  q.save(); q.transform(dir[0], dir[1], -n[0], -n[1], ...foot);
  for (const [f, a, b] of [[1, '#2f6fb0', '#2f6fb0'], [.975, '#6a4630', '#4d3222'], [.9, '#d8431f', '#a32212'], [.62, '#ffa62e', '#ef7d1c'], [.34, '#fff6c4', '#ffd65c']]) {
    const w = Math.sqrt(Math.max(0, (R * f) ** 2 - d * d));
    if (!w) break;
    const k = q.createRadialGradient(0, 0, 0, 0, 0, w); k.addColorStop(.45, a); k.addColorStop(1, b);
    q.save(); q.scale(1, tilt); q.beginPath(); q.arc(0, 0, w, 0, 7); q.fillStyle = k; q.fill(); q.clip();
    if (f < .95 && f > .4) for (let i = 0; i < 60; i++) { const r = Math.sqrt(i * .754877 % 1) * w, t = i * 2.39996; q.beginPath(); q.ellipse(Math.cos(t) * r, Math.sin(t) * r, .012 + i % 5 * .004, .011, t, 0, 7); q.fillStyle = i % 2 ? 'rgba(255,214,120,.16)' : 'rgba(120,16,6,.16)'; q.fill(); }
    q.restore();
  }
  q.restore();
}

function cut(l) {
  const [a, b] = splitMass(map, l, o.g);
  if (Math.min(a, b) < o.g * .003) { line = null; $('sub').textContent = 'The line has to cross the object.'; ask(); return; }
  const dir = [l.ny, -l.nx], foot = [-l.nx * l.c, -l.ny * l.c], runs = [];
  for (let u = -.8, on = null; u <= .8; u += 1 / 384) {
    const s = solid(foot[0] + dir[0] * u, foot[1] + dir[1] * u);
    if (s && on === null) on = u;
    if (!s && on !== null) { if (u - on > .012) runs.push([on, u]); on = null; }
  }
  // centre of each half, for placing it on its pan
  const box = s => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (map[j * N + i]) { const x = (i + .5) / N - .5, y = (j + .5) / N - .5; if ((l.nx * x + l.ny * y + l.c) * s > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } return [x0, y0, x1, y1]; };
  res = { line: l, runs, dev: Math.abs(a / o.g * 100 - 50), parts: [{ sgn: -1, w: a, box: box(-1) }, { sgn: 1, w: b, box: box(1) }] };
  for (const p of res.parts) p.art = cutArt(p.sgn);
  // the upper (or left) half goes on the left pan
  const mid = p => (p.box[1] + p.box[3]) + (p.box[0] + p.box[2]) * .6;
  res.pans = mid(res.parts[0]) <= mid(res.parts[1]) ? res.parts : [res.parts[1], res.parts[0]];
  ph = 'cut'; landed = false; t0 = performance.now() - (calm ? 9000 : 0);
  play('chop', o.id === 'icecream' ? .2 : .35); play(o.snd, .45);
  ask();
}

const OPEN = .16, WEIGH = .72, LAND = WEIGH + .35, DONE = WEIGH + 1.55;
function verdict() {
  ph = 'done';
  const dev = res.dev, small = +(50 - dev).toFixed(1), gap = Math.round(dev / 50 * o.g), last = at === OBJ.length - 1;
  got[at] = scoreFor(dev);
  $('title').textContent = (dev > 25 ? 'Nope. ' : dev > 5 ? 'Not yet. ' : dev > .5 ? 'So close. ' : 'Perfect! ') + pair(small);
  // the hint only fits a cut through the handle or the cone
  const l = res.line, mids = res.runs.map(([a, b]) => [-l.nx * l.c + l.ny * (a + b) / 2, -l.ny * l.c - l.nx * (a + b) / 2]);
  const fits = o.id === 'planet' || mids.every(([x, y]) => o.id === 'hammer' ? y > -.245 : (x + .198) * .277 - (y - .457) * .961 < .536);
  let s = dev > 12 && fits ? o.hint : dev > .5 ? 'One side is ' + Math.max(1, gap) + ' g heavier.' : 'You found the middle.';
  if (last) {
    const all = got.reduce((x, y) => x + y, 0);
    s = friend === null ? 'Score ' + all + ' of 3000. 117 more objects in the app.' : all > friend ? 'You win, ' + all + ' to ' + friend + '.' : all === friend ? 'A tie at ' + all + '.' : 'Your friend wins, ' + friend + ' to ' + all + '.';
  }
  $('sub').textContent = s;
  $('pitch').hidden = true; $('again').hidden = false;
  $('retry').textContent = last ? 'Play again' : 'Try again';
  $('go').textContent = last ? 'Challenge a friend' : OBJ[at + 1].next;
}
function reset() {
  ph = 'aim'; line = drag = res = key = null;
  $('title').textContent = o.title; $('sub').textContent = at === 0 && friend !== null ? 'Three cuts. Your friend scored ' + friend + ' of 3000.' : o.sub;
  $('step').textContent = (at + 1) + ' of ' + OBJ.length; $('again').hidden = true; $('pitch').hidden = false; ask();
}
async function open(i) {
  const id = OBJ[i].id;
  await need(id); at = i; o = OBJ[i]; map = maps[id]; whole = null; reset(); layout();
}

/* drawing */
function dashes(l, a, ends) {
  const dir = [l.ny, -l.nx], f = [cx - l.nx * l.c * S, cy - l.ny * l.c * S], L = W + H;
  g.save(); g.globalAlpha = a; g.lineCap = 'round';
  g.beginPath(); g.moveTo(f[0] - dir[0] * L, f[1] - dir[1] * L); g.lineTo(f[0] + dir[0] * L, f[1] + dir[1] * L);
  g.setLineDash([9, 8]); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#ffedbd'; g.lineWidth = 2.6; g.stroke();
  g.setLineDash([]);
  for (const p of ends || []) { g.beginPath(); g.arc(cx + p[0] * S, cy + p[1] * S, 7, 0, 7); g.fillStyle = '#24272a'; g.fill(); g.strokeStyle = '#dcb765'; g.lineWidth = 3; g.stroke(); }
  g.restore();
}
function put(p, x, y, rot, s, shade) {
  // rotate about the middle of the half
  const mx = (p.box[0] + p.box[2]) / 2 * s, my = (p.box[1] + p.box[3]) / 2 * s;
  g.save(); g.translate(x + mx, y + my); g.rotate(rot);
  if (shade) g.drawImage(p.art[1], -mx - s / 2 + shade, -my - s / 2 + shade * 1.4, s, s);
  g.drawImage(p.art[0], -mx - s / 2, -my - s / 2, s, s); g.restore();
}
function scale(t) {
  const k = Math.min((strip - 8) / 116, W / 330), ox = W / 2 - 100 * k, oy = H - 120 * k - 2;
  g.fillStyle = 'rgba(28,31,33,.72)'; g.fillRect(0, H - strip, W, strip); g.fillStyle = '#c9a24f'; g.fillRect(0, H - strip, W, 2);
  let tilt = 0, load = 0, shown = 0;
  if (res && t > WEIGH) {
    const [l, r] = res.pans, d = (r.w - l.w) / o.g, tt = Math.max(0, t - LAND);
    load = bounce((t - WEIGH) / .45);
    const target = Math.abs(d) < .002 ? 0 : Math.sign(d) * Math.min(.30, .02 + Math.abs(d) * .9);
    if (tt > 0) tilt = target * (1 - Math.exp(-2.6 * tt) * Math.cos(8.5 * tt)) + .10 * Math.exp(-2.6 * tt) * Math.sin(8.5 * tt);
    shown = ease(tt / 1.05);
  }
  g.save(); g.translate(ox, oy); g.scale(k, k);
  g.drawImage(img.scale_base, 40, 4, 120, 116);
  for (const s of [-1, 1]) {
    const ex = 100 + Math.cos(tilt) * 62 * s, ey = 24 + Math.sin(tilt) * 62 * s;
    if (load > 0) {
      const p = res.pans[s < 0 ? 0 : 1], b = p.box, f = Math.min(46 / (b[3] - b[1]), 46 / (b[2] - b[0]), 74);
      g.globalAlpha = clamp((t - WEIGH) / .12, 0, 1);
      put(p, ex - (b[0] + b[2]) / 2 * f, ey + 49 - (1 - load) * 40 - b[3] * f, 0, f, 0);
      g.globalAlpha = 1;
    }
    g.drawImage(img.scale_pan, ex - 36, ey - 2, 72, 72);
  }
  g.translate(100, 21); g.rotate(tilt); g.drawImage(img.scale_beam, -66.5, -14.8, 133, 29.6);
  g.restore();
  if (load > 0) {
    const [l, r] = res.pans, pl = l.w / o.g * 100, a = 50 + (pl - 50) * shown, lt = a.toFixed(1), fs = clamp(k * 21, 19, 34);
    const side = Math.max(38, (W / 2 - 100 * k) / 2);
    g.textAlign = 'center'; g.fillStyle = '#f5f2eb';
    for (const [x, v, w] of [[side, lt, a / 100 * o.g], [W - side, (100 - lt).toFixed(1), (1 - a / 100) * o.g]]) {
      g.font = '700 ' + fs + 'px Barlow,"Arial Narrow",sans-serif'; g.fillStyle = '#f5f2eb'; g.fillText(v + '%', x, H - strip / 2 + 2);
      g.font = '500 ' + fs * .72 + 'px Barlow,"Arial Narrow",sans-serif'; g.fillStyle = '#dcb765'; g.fillText(Math.round(w) + ' g', x, H - strip / 2 + fs * .9);
    }
  }
}
function stamp(t) {
  const d = res.dev, txt = d <= .1 ? 'FLAWLESS!' : d <= .5 ? 'PERFECTLY EVEN!' : d <= 2 ? 'MASTERFUL' : d <= 5 ? 'CLEAN CUT' : 'OFF BALANCE', good = d <= 5;
  const k = calm ? 1 : 1 + .5 * (1 - ease(t / .22)), fs = clamp(W * .06, 20, 32);
  g.save(); g.globalAlpha = calm ? 1 : clamp(t / .12, 0, 1); g.translate(W / 2, H - strip - fs * 1.35); g.scale(k, k);
  g.font = '700 ' + fs + 'px Barlow,"Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(txt).width + fs * 1.6, h = fs * 1.75;
  g.beginPath(); if (g.roundRect) g.roundRect(-w / 2, -h / 2, w, h, 8); else g.rect(-w / 2, -h / 2, w, h);
  g.fillStyle = good ? '#dcb765' : '#a94a2b'; g.fill(); g.lineWidth = 3; g.strokeStyle = good ? '#8a6a28' : '#dcb765'; g.stroke();
  g.fillStyle = good ? '#231f18' : '#fff6e6'; g.fillText(txt, 0, 1); g.restore();
}
function frame(now) {
  raf = 0; g.clearRect(0, 0, W, H);
  const t = (now - t0) / 1000; let more = false;
  if (ph === 'aim') {
    if (!whole) whole = wholeArt();
    g.drawImage(whole, cx - S / 2 + S * .014, cy - S / 2 + S * .022, S, S); g.drawImage(img[o.id], cx - S / 2, cy - S / 2, S, S);
    scale(0);
    if (line) dashes(line, 1, drag);
    else if (!touched) {
      // a finger showing the gesture
      const c = calm ? .7 : (now / 2200) % 1, m = ease(c / .6), a = calm ? .8 : clamp(c / .08, 0, 1) * clamp((.92 - c) / .16, 0, 1);
      const x0 = -.3, x1 = -.3 + .6 * m, y = .09;
      g.save(); g.beginPath(); g.rect(cx + x0 * S, 0, (x1 - x0) * S, H); g.clip(); dashes(through([x0, y], [.3, y]), a); g.restore();
      g.save(); g.globalAlpha = a; g.beginPath(); g.arc(cx + x1 * S, cy + y * S, 15, 0, 7); g.fillStyle = 'rgba(255,237,189,.35)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#ffedbd'; g.stroke(); g.restore();
      more = !calm;
    }
  } else {
    const w = ease((t - OPEN) / .45), l = res.line;
    for (const p of res.parts) put(p, cx + l.nx * p.sgn * w * S * o.gap, cy + l.ny * p.sgn * w * S * o.gap, w * (o.id === 'planet' ? 0 : .05) * p.sgn * (Math.abs(l.ny) > .5 ? 1 : -1), S, S * .014);
    if (t < OPEN + .12) {
      // the blade: a thin bright streak along the line
      const d = [l.ny, -l.nx], s = d[0] < 0 ? -1 : 1, f = [cx - l.nx * l.c * S, cy - l.ny * l.c * S], L = Math.max(W, S), h = clamp(t / OPEN, 0, 1) * 2 - 1, q = clamp((t - .06) / OPEN, 0, 1) * 2 - 1;
      const at = (u, v) => [f[0] + d[0] * s * u * L + l.nx * v, f[1] + d[1] * s * u * L + l.ny * v];
      g.beginPath(); g.moveTo(...at(q, 0)); g.lineTo(...at((q + h) / 2, 4)); g.lineTo(...at(h, 0)); g.lineTo(...at((q + h) / 2, -4)); g.closePath(); g.fillStyle = '#fff'; g.fill();
    }
    scale(t);
    if (!landed && t >= LAND) { landed = true; play('scale', .6); }
    if (t >= DONE) { if (ph === 'cut') verdict(); stamp(t - DONE); }
    more = t < DONE + 2.2;
  }
  if (more) ask();
}
let whole = null;
function wholeArt() { const c = document.createElement('canvas'); c.width = c.height = 512; const q = c.getContext('2d'); q.shadowColor = 'rgba(0,0,0,.6)'; q.shadowBlur = 11; q.shadowOffsetX = 1024; q.drawImage(img[o.id], -1024, 0, 512, 512); return c; }

/* input */
cv.addEventListener('pointerdown', e => {
  if (!map || e.button > 0) return;
  wake();
  if (ph === 'done') { reset(); }
  if (ph !== 'aim') return;
  touched = true; drag = [local(e), local(e)]; line = null; cv.setPointerCapture(e.pointerId); ask();
});
cv.addEventListener('pointermove', e => {
  if (!drag || ph !== 'aim') return;
  drag[1] = local(e);
  line = Math.hypot(drag[1][0] - drag[0][0], drag[1][1] - drag[0][1]) * S > 18 ? through(drag[0], drag[1]) : null; ask();
});
cv.addEventListener('pointerup', () => { if (!drag || ph !== 'aim') return; drag = null; if (line) cut(line); else ask(); });
cv.addEventListener('pointercancel', () => { drag = line = null; ask(); });
cv.addEventListener('keydown', e => {
  if (!map) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wake(); if (ph === 'done') reset(); else if (ph === 'aim' && line) cut(line); return; }
  const m = { ArrowUp: [0, -.01], ArrowDown: [0, .01], ArrowLeft: [-.03, 0], ArrowRight: [.03, 0] }[e.key];
  if (!m || ph === 'cut') return;
  e.preventDefault(); if (ph === 'done') reset();
  touched = true; key = key || [0, .09]; key = [key[0] + m[0], clamp(key[1] + m[1], -.45, .45)];
  line = through([0, key[1]], [Math.cos(key[0]), key[1] + Math.sin(key[0])]); ask();
});
$('retry').onclick = () => { if (at === OBJ.length - 1) { got.length = 0; open(0); } else reset(); };
$('go').onclick = async () => {
  if (at < OBJ.length - 1) { open(at + 1); return; }
  const all = got.reduce((x, y) => x + y, 0), url = 'https://evencut.github.io/?s=' + all, text = 'I scored ' + all + ' of 3000 cutting a hammer, an ice cream and planet Earth in half. Beat me:';
  try {
    if (navigator.share) { await navigator.share({ text, url }); return; }
    await navigator.clipboard.writeText(text + ' ' + url); $('go').textContent = 'Link copied';
  } catch (e) { if (e.name !== 'AbortError') prompt('Copy this link', url); }
};

const load = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => { img[n] = i; ok(); }; i.onerror = no; i.src = n + '.webp'; });
const mass = id => fetch(id + '.bin').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => { maps[id] = new Uint8Array(b); });
const asked = {}, need = id => asked[id] = asked[id] || Promise.all([load(id), mass(id)]).catch(e => { delete asked[id]; throw e; });
Promise.all([need('hammer'), ...['scale_base', 'scale_beam', 'scale_pan'].map(load)]).then(() => {
  new ResizeObserver(layout).observe(cv); open(0);
  for (const x of OBJ) need(x.id).catch(() => {});
  if (document.fonts) document.fonts.ready.then(ask);
}).catch(() => { $('sub').textContent = 'The game did not load. Check your connection and reload.'; });
}
