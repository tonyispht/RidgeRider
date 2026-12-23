/* Highline — the world generator.
   Runs twice: on the page (path, zones, mood) and in a Web Worker (terrain + scatter).
   s = metres walked. World z = -s. x = X(s) + sideways distance. */
function World(seed) {
  const K = 10;                                   // control points per side
  const hash = (x, y, z) => {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(seed, 974634777)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177); n = Math.imul(n ^ (n >>> 15), 1935289041);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const GX = [], GY = [], P = new Uint8Array(512);
  for (let i = 0; i < 256; i++) { const a = i / 256 * 6.28318; GX.push(Math.cos(a)); GY.push(Math.sin(a)); P[i] = i; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(hash(i, 7, 3) * (i + 1)), t = P[i]; P[i] = P[j]; P[j] = t; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const n2 = (x, y) => {                          // gradient noise, about -1..1
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = P[P[X] + Y], b = P[P[X + 1] + Y], c = P[P[X] + Y + 1], d = P[P[X + 1] + Y + 1];
    const p = GX[a] * fx + GY[a] * fy, q = GX[b] * (fx - 1) + GY[b] * fy,
      r = GX[c] * fx + GY[c] * (fy - 1), t = GX[d] * (fx - 1) + GY[d] * (fy - 1);
    return (p + (q - p) * u + ((r + (t - r) * u) - (p + (q - p) * u)) * v) * 1.5;
  };
  const fbm = (x, y, o) => { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= .5; } return s; };
  const ridged = (x, y, o) => {
    let a = .55, s = 0, w = 1;
    for (let i = 0; i < o; i++) { let r = 1 - Math.abs(n2(x, y)); r *= r; s += a * r * w; w = Math.min(1, r * 1.4); x = x * 2.07 + 31.3; y = y * 2.07 + 11.9; a *= .5; }
    return s;                                     // about 0..1
  };
  const cell3 = (x, y, z) => {                    // value of the nearest 3D cell: blocky fractured rock
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let best = 9, id = 0;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      const a = xi + i, b = yi + j, c = zi + k, h = hash(a, b, c);
      const dx = a + h - x, dy = b + ((h * 57.31) % 1) - y, dz = c + ((h * 913.7) % 1) - z, d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; id = (h * 7919.3) % 1; }
    }
    return id;
  };
  const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => Math.pow(v / 255, 2.2));

  /* Each scene: the cliff profile on both sides as [distance out, height, far-mountain amplitude],
     its colours, what grows there, and its air. */
  const BIOMES = [
    { key: 'ridge', name: 'Cascade traverse', len: 250, hw: 1.25, rough: 1, blocky: .9, vista: .3,
      L: [[.45, .35, 0], [1.4, 1.9, 0], [4, 5.2, 0], [11, 12, 0], [30, 27, 0], [90, 62, 14], [220, 90, 40], [500, 60, 70], [1200, 50, 130], [2800, 120, 200]],
      R: [[.9, -.4, 0], [2.4, -2.2, 0], [6, -7.5, 0], [16, -19, 0], [45, -46, 0], [130, -122, 14], [300, -195, 30], [700, -150, 90], [1400, -60, 190], [2800, 40, 300]],
      rock: 0x9a8b76, dirt: 0xb89a74, grass: 0x6a6f3c, tree: 0x2e4a2c, flower: 0xd9b04a,
      g: .32, shrub: .4, trees: .55, rocks: 1.1, peb: 1, forest: 1, snow: 0, far: 1, farSea: 0,
      haze: .00026, mist: 0, mTop: -120, cover: .22, over: 0, tint: [1, 1, 1] },
    { key: 'coast', name: 'Red cliffs above the sea', len: 360, hw: 2.1, rough: .8, blocky: .7, vista: -.35, water: { y: -42, type: 1 },
      L: [[.7, -.08, 0], [1.7, -1.1, 0], [3.4, -8, 0], [7, -25, 0], [17, -41, 0], [42, -50, 0], [130, -84, 62], [500, -100, 40], [1200, -120, 0], [2800, -140, 0]],
      R: [[.8, .2, 0], [2, 2, 0], [4.6, 5.4, 0], [12, 13, 0], [33, 29, 0], [90, 52, 14], [220, 72, 30], [500, 80, 50], [1200, 90, 90], [2800, 110, 140]],
      rock: 0x9c7156, dirt: 0xb48a66, grass: 0x66703a, tree: 0x35502a, flower: 0xe8a23c,
      g: .75, shrub: 1.5, trees: .06, rocks: .7, peb: 1.5, forest: .35, snow: 0, far: .5, farSea: 1,
      haze: .0005, mist: .05, mTop: -22, cover: .3, over: 0, tint: [1.04, 1, .95] },
    { key: 'cloud', name: 'The plank over the clouds', len: 260, hw: 1.25, rough: .9, blocky: .9, vista: 0,
      L: [[1.3, -.15, 0], [3.2, -1.3, 0], [7, -5, 0], [17, -18, 0], [48, -56, 0], [130, -135, 20], [320, -210, 60], [750, -140, 180], [1400, 10, 300], [2800, 120, 380]],
      R: [[1.4, .05, 0], [3.4, -.8, 0], [7.5, -4.4, 0], [18, -18, 0], [48, -55, 0], [130, -130, 20], [320, -205, 60], [750, -120, 200], [1400, 20, 320], [2800, 140, 380]],
      rock: 0x86888a, dirt: 0x81705f, grass: 0x66783f, tree: 0x2f4c33, flower: 0xf0c22e,
      g: 1.25, shrub: .5, trees: .3, rocks: 1, peb: .8, forest: .3, snow: .16, far: 1, farSea: 0,
      haze: .0004, mist: 1, mTop: -26, cover: .62, over: .35, tint: [.97, 1, 1.03] },
    { key: 'gorge', name: 'The gorge boardwalk', len: 270, hw: 1.35, rough: 1, blocky: 1.3, vista: .32, water: { y: -214, type: 2 },
      L: [[.35, .9, 0], [1, 3.4, 0], [2.4, 8, 0], [5, 21, 0], [11, 42, 0], [40, 72, 14], [150, 105, 35], [400, 90, 60], [1200, 80, 120], [2800, 120, 200]],
      R: [[.4, -.35, 0], [.95, -4.5, 0], [2.4, -17, 0], [8, -52, 0], [30, -100, 0], [84, -206, 10], [130, -212, 6], [215, -70, 40], [430, 60, 90], [2800, 130, 260]],
      rock: 0x8d8272, dirt: 0xa99c82, grass: 0x97984c, tree: 0x40562f, flower: 0xdccf8a,
      g: .5, shrub: .35, trees: .14, rocks: 1.7, peb: .9, forest: .5, snow: 0, far: .9, farSea: 0,
      haze: .0007, mist: .12, mTop: -130, cover: .2, over: .05, tint: [1.02, 1, .95] },
    { key: 'fjord', name: 'Spine of the fjord', len: 370, hw: 1.3, rough: 1, blocky: 1.1, vista: .2, water: { y: -152, type: 2 },
      L: [[.6, -.15, 0], [1.6, -1.9, 0], [4, -10, 0], [10, -40, 0], [27, -88, 0], [70, -143, 6], [170, -147, 6], [225, -10, 26], [310, 110, 60], [2800, 130, 120]],
      R: [[.6, -.1, 0], [1.5, -1.6, 0], [3.8, -11, 0], [9, -42, 0], [25, -90, 0], [62, -145, 4], [215, -148, 4], [268, -15, 26], [350, 115, 60], [2800, 140, 120]],
      rock: 0x7b7f82, dirt: 0x8b8277, grass: 0x6b6c3c, tree: 0x2b4a36, flower: 0xf2f0e4,
      g: .7, shrub: .3, trees: .05, rocks: 1.2, peb: 1, forest: .9, snow: .45, far: .6, farSea: 0,
      haze: .0004, mist: .2, mTop: -50, cover: .66, over: .4, tint: [.94, 1, 1.05], falls: 1 },
    { key: 'larch', name: 'Golden larches', len: 280, hw: 1.35, rough: .9, blocky: .6, vista: -.28, water: { y: -40, type: 3 },
      L: [[1, -.2, 0], [3, -1.4, 0], [8, -5, 0], [20, -13, 0], [50, -28, 0], [105, -46, 0], [260, -58, 6], [520, -10, 50], [1000, 70, 230], [2800, 160, 420]],
      R: [[1, .25, 0], [3, 1.4, 0], [8, 4.2, 0], [20, 10, 0], [55, 24, 0], [130, 55, 14], [320, 120, 60], [700, 200, 160], [1300, 220, 260], [2800, 240, 380]],
      rock: 0x8e8d8a, dirt: 0x8d7355, grass: 0x8a743c, tree: 0xb07f2e, flower: 0xc2452c,
      g: 1.2, shrub: .9, trees: 1.5, rocks: .8, peb: .7, forest: .5, snow: .3, far: 1, farSea: 0,
      haze: .0003, mist: .22, mTop: -30, cover: .34, over: 0, tint: [1.03, 1, .97] },
    { key: 'snow', name: 'The white arête', len: 230, hw: 1.25, rough: .8, blocky: .6, vista: .1,
      L: [[.7, -.1, 0], [1.9, -1.3, 0], [5, -5.6, 0], [13, -17, 0], [40, -58, 0], [120, -150, 26], [300, -230, 90], [700, -150, 240], [1400, -20, 400], [2800, 100, 460]],
      R: [[.6, .12, 0], [1.6, -.8, 0], [4.6, -5, 0], [12, -18, 0], [40, -60, 0], [120, -155, 26], [300, -230, 90], [700, -150, 240], [1400, -10, 400], [2800, 100, 460]],
      rock: 0x6e7076, dirt: 0xb9bcc2, grass: 0x8a8a60, tree: 0x2c4038, flower: 0xffffff,
      g: .04, shrub: 0, trees: .03, rocks: .8, peb: .35, forest: 0, snow: 1, far: 1, farSea: 0,
      haze: .00022, mist: .6, mTop: -95, cover: .34, over: 0, tint: [.97, 1, 1.04] },
    { key: 'woods', name: 'Deep woods singletrack', len: 900, hw: .46, rough: .32, blocky: .12, vista: 0, woods: 1,
      L: [[.6, .12, 0], [1.8, .5, 0], [4.5, 1.7, 0], [11, 5, 0], [27, 14, 0], [80, 42, 14], [220, 95, 40], [500, 130, 80], [1200, 120, 140], [2800, 140, 200]],
      R: [[.6, -.1, 0], [1.8, -.55, 0], [4.5, -2.1, 0], [11, -6.2, 0], [27, -16, 0], [80, -46, 12], [220, -80, 30], [500, -40, 90], [1200, 40, 180], [2800, 100, 260]],
      rock: 0x6f7368, dirt: 0x5f4a38, grass: 0x4a5a2c, tree: 0x24401f, flower: 0xe9e4d2,
      g: .5, shrub: .12, trees: 1, rocks: .9, peb: .5, forest: 1.4, snow: 0, far: 1, farSea: 0,
      haze: .0016, mist: .5, mTop: 6, cover: .5, over: .22, tint: [.93, 1.03, .96] },
  ];
  const WOODS = 7, SPAN = 6000;
  const COL = BIOMES.map(b => ({ rock: hex(b.rock), dirt: hex(b.dirt), grass: hex(b.grass), tree: hex(b.tree), flower: hex(b.flower) }));

  /* Zones: an endless shuffled list of scenes, each with its own length and bridges */
  const zones = [], ORDER = [1, 0, 2, 5, 6, 3, 4];
  let bag = [];
  function addZone() {
    const i = zones.length, last = i ? zones[i - 1].b : -1;
    if (!bag.length) {
      bag = ORDER.slice();
      if (i) for (let j = bag.length - 1; j > 0; j--) { const k = Math.floor(hash(i, j, 77) * (j + 1)); [bag[j], bag[k]] = [bag[k], bag[j]]; }
      if (bag[0] === last) bag.push(bag.shift());
    }
    const b = bag.shift(), B = BIOMES[b], s0 = i ? zones[i - 1].s1 : -400, len = B.len * (.85 + .4 * hash(i, 1, 5)) + (i ? 0 : 400);
    const z = { i, b, s0, s1: s0 + len, bridges: [], decks: [] }, a0 = i ? s0 : 0, L = z.s1 - a0;
    const put = (f, l, type) => { let c = 0, best = 1e9;                       // settle where the trail is straightest and most level
      for (let k = -9; k < 10; k++) { const q = a0 + L * f + k * 4, A = q - l / 2, E = q + l / 2, e = Math.abs(Yr(E) - Yr(A)) + 1.5 * Math.abs(Yr(q) - (Yr(A) + Yr(E)) / 2) + 2 * Math.abs(Xr(q) - (Xr(A) + Xr(E)) / 2) + 6 * Math.abs(Yr(A) - Yr(A - 5) - (Yr(E) - Yr(A)) * 5 / l); if (e < best) { best = e; c = q; } }
      z.bridges.push({ s0: c - l / 2, s1: c + l / 2, type, id: i * 10 + z.bridges.length }); };
    if (B.key === 'cloud') { put(.27, 12, 1); put(.68, 15, 1); }
    if (B.key === 'gorge') { put(.2, 17, 2); put(.46, 24, 2); put(.76, 19, 2); }
    if (B.key === 'fjord') put(.55, 9, 1);
    if (B.key === 'larch') put(.5, 10, 2);
    if (B.key === 'coast') for (const f of [.2, .42]) z.decks.push({ s: a0 + L * f, len: 17, id: i * 10 + z.decks.length });
    const FS = { coast: 1, ridge: -1, larch: 1 }[B.key]; if (FS && (i < 2 || hash(i, 4, 21) < .72)) { let q = a0 + L * (B.key === 'coast' ? .62 : B.key === 'larch' ? .7 : .55); while (z.bridges.some(b => q > b.s0 - 85 && q < b.s1 + 20)) q += 9; if (q < z.s1 - 100) z.fork = { s: q, side: FS, k: i % 10, back: z.s1 + 9, id: i }; }
    zones.push(z);
  }
  const wood = {}, woodsZone = s => { const k = Math.floor((-s - SPAN) / SPAN); return wood[k] ||= (() => { const s0 = -SPAN * (k + 2), z = { i: -k - 1, b: WOODS, s0, s1: s0 + SPAN, bridges: [], decks: [], start: s0 + 1500, end: s0 + 1500 + 780 + 300 * hash(k, 2, 8) }; for (let j = 0; j < 3; j++) { const c = z.start + (z.end - z.start) * (.22 + j * .27) + 30 * hash(k, j, 9); z.bridges.push({ s0: c - 4 - 2 * j, s1: c + 4 + 2 * j, type: 3, id: 'w' + k + j }); } return z; })(); };
  const zoneAt = s => {
    if (s < -SPAN) return woodsZone(s);
    while (!zones.length || zones[zones.length - 1].s1 < s + 10) addZone();
    let i = zones.length - 1; while (i > 0 && zones[i].s0 > s) i--; return zones[i];
  };
  const pair = (s, w) => {                        // which two scenes meet here, and how far across
    if (s < -SPAN) return [WOODS, WOODS, 0]; zoneAt(s + w + 10); const z = zoneAt(s);
    if (s - z.s0 < w && z.i > 0) return [zones[z.i - 1].b, z.b, ss(-w, w, s - z.s0)];
    if (z.s1 - s < w) return [z.b, zones[z.i + 1].b, ss(-w, w, s - z.s1)];
    return [z.b, z.b, 0];
  };
  const gate = s => { if (s < -SPAN) return 0; zoneAt(s + 60); const z = zoneAt(s); const d = Math.min(z.i ? s - z.s0 : 1e4, z.s1 - s); return Math.exp(-d * d / 230); };
  const Xr = s => 27 * n2(s / 97, 3.7) + 4.8 * n2(s / 36, 9.2);
  const Yr = s => 15 * n2(s / 118, 21.3) + 2.2 * n2(s / 29, 5.1);
  const bridgeAt = s => { for (const b of zoneAt(s).bridges) if (s > b.s0 - 1.5 && s < b.s1 + 1.5) return b; return null; };
  const Y = s => {                                // path height; bridges run straight between their ends
    for (const b of zoneAt(s).bridges) if (s > b.s0 && s < b.s1) return mix(Yr(b.s0), Yr(b.s1), (s - b.s0) / (b.s1 - b.s0));
    return Yr(s);
  };
  const X = s => { for (const b of zoneAt(s).bridges) if (s > b.s0 && s < b.s1) return mix(Xr(b.s0), Xr(b.s1), (s - b.s0) / (b.s1 - b.s0)); return Xr(s); };
  const deckAt = s => { for (const d of zoneAt(s).decks) { const k = Math.abs(s - d.s) / (d.len / 2); if (k < 1.3) return 1 - ss(.75, 1.25, k); } return 0; };

  const CO = BIOMES[1];
  const forkAt = s => { const f = zoneAt(s).fork; return f && s > f.s - 14 && s < f.s + 80 ? f : null; };
  const spur = (f, s) => 1.2 + 11.5 * ss(f.s - 2, f.s + 46, s);      // how far out the turn-off runs
  const BENCH = [[1.2, .02], [4.5, .12], [9, .3], [15, 1.4], [27, 9]];
  const GL = [[.5, 1.1], [1.2, 4], [2.6, 9], [6, 16], [18, 22]];
  function row(s) {                               // everything that depends only on s
    const [a, b, w] = pair(s, 26), [fa, fb, fw] = pair(s, 58), A = BIOMES[a], B = BIOMES[b], FA = BIOMES[fa], FB = BIOMES[fb], g = gate(s), z0 = zoneAt(s), fk = forkAt(s), fw2 = fk ? ss(fk.s - 14, fk.s + 6, s) * (1 - ss(fk.s + 60, fk.s + 79, s)) : 0, cs = z0.i < 0 ? 0 : z0.i && zones[z0.i - 1].b === 1 ? 1 - ss(60, 330, s - z0.s0) : z0.b === 1 && z0.i > 0 ? ss(0, 60, s - z0.s0) : z0.b === 1 ? 1 : 0;
    const side = k => {
      const t = [0], h = [0], m = [0];
      for (let i = 0; i < K; i++) {
        const near = i < 5, sea = !near && k === 'L' && cs > 0, p = near ? A[k][i] : sea ? CO.L[i] : FA[k][i], q = near ? B[k][i] : sea ? lerp3(FB[k][i], FA[k][i], 1 - fw) : FB[k][i], u = near ? w : sea ? 1 - cs : fw;
        let T = mix(p[0], q[0], u), H = mix(p[1], q[1], u);
        if (near) { T = mix(T, GL[i][0], g * .9); H = mix(H, GL[i][1], g * .9); if (fk && (k === 'L' ? -1 : 1) === fk.side) { T = mix(T, BENCH[i][0], fw2); H = mix(H, BENCH[i][1], fw2); } }
        t.push(T); h.push(H); m.push(mix(p[2], q[2], u));
      }
      return { t, h, m };
    };
    const br = bridgeAt(s), n = br ? ss(br.s0 - .4, br.s0 + 1.5, s) * (1 - ss(br.s1 - 1.5, br.s1 + .4, s)) : 0;
    const fj = (FA.falls ? 1 - fw : 0) + (FB.falls ? fw : 0), go = (FA.key === 'gorge' ? 1 - fw : 0) + (FB.key === 'gorge' ? fw : 0);
    return { s, X: X(s), Y: Y(s), L: side('L'), R: side('R'), hw: mix(A.hw, B.hw, w) * (s > 0 ? mix(1, .76, ss(500, 7000, s)) : 1), fk: fw2, fs: fk ? fk.side : 0, fo: fk ? spur(fk, s) : 0, woods: a === WOODS ? 1 : 0, deck: deckAt(s), rough: mix(A.rough, B.rough, w), blocky: mix(A.blocky, B.blocky, w) + g,
      n, nt: br ? br.type : 0, fj, go, a, b, w, fa, fb, fw,
      wob: .28 * n2(s * .55, 1.3) + .16 * n2(s * 1.9, 4.4) };
  }
  const river = (s, side) => side > 0 ? 122 + 44 * n2(s / 150, 55) : 118 + 14 * n2(s / 130, 66);
  function surf(u, R, o) {                        // surface point at sideways parameter u (|u|<1 is the tread)
    const side = u < 0 ? -1 : 1, a = Math.abs(u), hw = R.hw + (side < 0 ? R.deck * 2.6 : 0) + R.wob * Math.min(a, 1) * .6, s = R.s;
    let t, h, am = 0, v = 0, near = 1;
    if (a <= 1) { t = a * hw; h = -.05 * (1 - a * a) + .035 * n2(s * 1.4, u * 2.2) - (R.hw > 1.0 ? .045 * Math.exp(-Math.pow((a - .5) / .13, 2)) : 0); }
    else {
      v = Math.min(a - 1, K - .0001); const i = v | 0, f = v - i, S = side < 0 ? R.L : R.R;
      t = hw + S.t[i] + (S.t[i + 1] - S.t[i]) * f; h = S.h[i] + (S.h[i + 1] - S.h[i]) * f; am = S.m[i] + (S.m[i + 1] - S.m[i]) * f;
    }
    if (R.n > 0) {                                // the ground falls away under a bridge
      if (R.nt === 3) h -= 3.2 * R.n * (1 - ss(4, 6, v)); else if (R.nt === 1) h -= 19 * R.n * (1 - ss(5, 7.6, v)); else h -= (4.5 * R.n) * (side < 0 ? 1 - ss(0, 1.1, v) : 1 - ss(3, 5.5, v));
    }
    let x = R.X + side * t, y = mix(R.Y, 0, ss(10, 90, t)) + h, z = -s;
    const e = ss(0, 1.2, v) * R.rough * (R.fk && side === R.fs ? 1 - .9 * R.fk * (1 - ss(16, 26, t)) : 1);
    if (e > 0) {
      const q = ss(4, 40, t), far = ss(60, 200, t);
      y += e * (Math.min(.55, .1 + t * .06) * fbm(x * .42, z * .42, 3) + (1 - far) * (.8 + q * 7) * fbm(x * .045 + 5, z * .045, 4));
      x += side * e * (1 - far) * Math.min(6, t * .22) * n2(z * .045, 8.8 + side);
      if (t < 75) {
        const c = 1 - ss(35, 75, t), k = R.blocky * e * c * (R.lod ? .6 : 1);
        const b1 = cell3(x * .55, y * .42, z * .5) - .5, b2 = R.lod ? 0 : (cell3(x * 1.5 + 9, y * 1.15, z * 1.4) - .5) * .7, amp = Math.min(1.5, t * .3);
        x += side * k * (b1 * amp * 1.5 + b2 * amp * .5); z += k * b2 * amp * .35; y += k * (b1 * .5 + b2 * .28) * Math.min(1, t * .3);
      }
      if (am > 0) { const l = t > 400 ? 1 : ss(60, 400, t); y += am * ((ridged(x / 340 + 3, z / 340, 6) - .32) * 1.9 * mix(.35, 1, l) + (1 - l) * .8 * (ridged(x / 78, z / 78, 4) - .4)); }
      if (R.fj > 0 && t > 45 && t < 230) y -= R.fj * 12 * Math.exp(-Math.pow((t - river(s, side)) / 21, 2));
      if (R.go > 0 && side > 0 && t > 60 && t < 170) y -= R.go * 9 * Math.exp(-Math.pow((t - 104 - 16 * n2(s / 120, 55)) / 9, 2));
    }
    o[0] = x; o[1] = y; o[2] = z; o[3] = t; return o;
  }
  function terr(s, e, q = row(s)) {               // ground height beside the tread, without the fine relief
    const S = e < 0 ? q.L : q.R, w = q.hw + (e < 0 ? q.deck * 2.6 : 0), t = Math.abs(e) - w; if (t <= 0) return q.Y; let i = 0; while (i < K - 1 && S.t[i + 1] < t) i++; const f = clamp((t - S.t[i]) / (S.t[i + 1] - S.t[i]), 0, 1);
    return mix(q.Y, 0, ss(10, 90, w + t)) + mix(S.h[i], S.h[i + 1], f);
  }
  function lerp3(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }
  return { WOODS, SPAN, forkAt, spur, terr, woodsZone, K, hash, n2, fbm, mix, clamp, ss, BIOMES, COL, zones, zoneAt, pair, gate, X, Y, bridgeAt, deckAt, row, surf, river, lerp3 };
}

/* ---------- worker side ---------- */
if (typeof document === 'undefined' && typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let W, Q = 1;
  const cols = (from, to, seg) => { const u = []; for (let i = 0; i < seg.length; i++) for (let j = 0; j < seg[i]; j++) u.push(from + i + j / seg[i]); u.push(to); return u; };
  const sym = (r, tread) => { const c = []; for (let i = -tread; i <= tread; i++) c.push(i / tread); return [...r.slice(1).reverse().map(x => -x), ...c, ...r.slice(1)]; };
  const NEAR = [sym(cols(1, 6, [7, 12, 18, 22, 18]), 6), sym(cols(1, 6, [3, 4, 7, 9, 8]), 2), sym(cols(1, 6, [1, 1, 2, 3, 4]), 1)];
  const FAR = cols(5.9, 11, [10, 16, 20, 22, 24]).map((u, i, a) => 5.9 + (u - 5.9) * (5.1 / (a[a.length - 1] - 5.9)));
  const SPEC = [{ len: 24, rows: 66 }, { len: 96, rows: 56 }, { len: 384, rows: 56 }, { len: 384, rows: 72 }];

  function tile(level, idx) {
    const sp = SPEC[level], s0 = idx * sp.len, nr = sp.rows + 1, ox = W.X(s0), oz = -s0, o = [0, 0, 0, 0];
    const parts = level === 3 ? [FAR.map(u => -u).reverse(), FAR] : [NEAR[level]], out = [], inst = {};
    const rows = []; for (let r = -1; r <= nr; r++) { const q = W.row(s0 + r * sp.len / sp.rows); q.lod = level; rows.push(q); }
    for (const U of parts) {
      const nc = U.length, R = nr + 2, C = nc, pos = new Float32Array((R) * (C) * 3), tt = new Float32Array(R * C);
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { W.surf(U[c], rows[r], o); const i = r * C + c, tuck = level === 3 && Math.abs(U[c]) < 6.12 ? 4 * (6.12 - Math.abs(U[c])) / .22 : 0; pos[i * 3] = o[0] - ox; pos[i * 3 + 1] = o[1] - tuck; pos[i * 3 + 2] = o[2] - oz; tt[i] = o[3]; }
      const N = nr * nc, sk = 2 * nc + 2 * nr, P = new Float32Array((N + sk) * 3), Nn = new Float32Array((N + sk) * 3), M = new Float32Array((N + sk) * 2),
        c0 = new Uint8Array((N + sk) * 4), c1 = new Uint8Array((N + sk) * 4), c2 = new Uint8Array((N + sk) * 4);
      const at = (r, c) => ((r + 1) * C + Math.max(0, Math.min(C - 1, c))) * 3;
      const enc = v => Math.max(0, Math.min(255, Math.sqrt(v) * 255 + .5 | 0));
      for (let r = 0; r < nr; r++) {
        const q = rows[r + 1], far = level === 3, A = far ? q.fa : q.a, B = far ? q.fb : q.b, w = far ? q.fw : q.w, bA = W.BIOMES[A], bB = W.BIOMES[B];
        const rk = W.lerp3(W.COL[A].rock, W.COL[B].rock, w), dt = W.lerp3(W.COL[A].dirt, W.COL[B].dirt, w), gr = W.lerp3(W.COL[A].grass, W.COL[B].grass, w);
        const g = W.mix(Math.min(1, bA.g), Math.min(1, bB.g), w), sn = W.mix(bA.snow, bB.snow, w * w * w), fo = W.mix(bA.forest, bB.forest, w);
        for (let c = 0; c < nc; c++) {
          const i = r * nc + c, p = at(r, c), a = at(r, c - 1), b = at(r, c + 1), d = at(r - 1, c), e = at(r + 1, c);
          const ax = pos[b] - pos[a], ay = pos[b + 1] - pos[a + 1], az = pos[b + 2] - pos[a + 2], bx = pos[e] - pos[d], by = pos[e + 1] - pos[d + 1], bz = pos[e + 2] - pos[d + 2];
          let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
          Nn[i * 3] = nx; Nn[i * 3 + 1] = ny; Nn[i * 3 + 2] = nz;
          P[i * 3] = pos[p]; P[i * 3 + 1] = pos[p + 1]; P[i * 3 + 2] = pos[p + 2];
          const k = level === 0 ? 3 : 1, a2 = at(r, c - k), b2 = at(r, c + k), rr = Math.max(-1, r - k), r2 = Math.min(nr, r + k), d2 = at(rr, c), e2 = at(r2, c);
          const mx = (pos[a2] + pos[b2] + pos[d2] + pos[e2]) / 4 - pos[p], my = (pos[a2 + 1] + pos[b2 + 1] + pos[d2 + 1] + pos[e2 + 1]) / 4 - pos[p + 1], mz = (pos[a2 + 2] + pos[b2 + 2] + pos[d2 + 2] + pos[e2 + 2]) / 4 - pos[p + 2];
          const span = Math.hypot(pos[b2] - pos[a2], pos[b2 + 1] - pos[a2 + 1]) + .5, cav = (mx * nx + my * ny + mz * nz) / span;
          { let a = U[c]; if (q.fk > .02 && level < 3 && (a < 0 ? -1 : 1) === q.fs) { const d = Math.abs(tt[(r + 1) * C + c] - q.fo) / .85; if (d < Math.abs(a)) a = Math.sign(a) * Math.max(.2, d); } M[i * 2] = a; } M[i * 2 + 1] = W.clamp(1 - cav * 5, .22, 1.12);
          c0.set([enc(rk[0]), enc(rk[1]), enc(rk[2]), g * 255], i * 4); c1.set([enc(dt[0]), enc(dt[1]), enc(dt[2]), sn * 255], i * 4); c2.set([enc(gr[0]), enc(gr[1]), enc(gr[2]), fo * 255], i * 4);
        }
      }
      const ix = []; for (let r = 0; r < nr - 1; r++) for (let c = 0; c < nc - 1; c++) { const a = r * nc + c, b = a + 1, d = a + nc, e = d + 1; (r + c) & 1 ? ix.push(a, b, d, b, e, d) : ix.push(a, b, e, a, e, d); }
      let n = N; const drop = [.7, 3, 9, 14][level];   // skirts hide the seams between detail levels
      const skirt = (list) => { const st = n; for (const i of list) { P.set([P[i * 3], P[i * 3 + 1] - drop, P[i * 3 + 2]], n * 3); Nn.set(Nn.subarray(i * 3, i * 3 + 3), n * 3); M.set(M.subarray(i * 2, i * 2 + 2), n * 2); for (const q of [c0, c1, c2]) q.set(q.subarray(i * 4, i * 4 + 4), n * 4); n++; }
        for (let j = 0; j < list.length - 1; j++) ix.push(list[j], list[j + 1], st + j, list[j + 1], st + j + 1, st + j); };
      const rng = (n, f) => Array.from({ length: n }, (_, i) => f(i));
      skirt(rng(nc, c => c)); skirt(rng(nc, c => (nr - 1) * nc + c)); skirt(rng(nr, r => r * nc)); skirt(rng(nr, r => r * nc + nc - 1));
      out.push({ P, N: Nn, M, c0, c1, c2, I: new Uint32Array(ix) });
      scatter(level, s0, sp, U, nc, nr, out[out.length - 1], tt, C, inst);
      if (level === 3 ) falls(s0, sp, ox, oz, U[0] < 0 ? -1 : 1, inst);
    }
    const packed = {}; for (const k in inst) packed[k] = k === 'falls' ? new Float32Array(inst[k]) : { p: new Float32Array(inst[k].p), q: new Float32Array(inst[k].q), c: new Float32Array(inst[k].c) };
    return { level, idx, ox, oz, geo: out, inst: packed };
  }

  function scatter(level, s0, sp, U, nc, nr, G, tt, C, inst) {
    const samp = (u, s, o) => {                   // read position + normal back from the finished grid
      let lo = 0, hi = nc - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; U[m] <= u ? lo = m : hi = m; }
      const f = W.clamp((u - U[lo]) / (U[lo + 1] - U[lo]), 0, 1), rr = W.clamp((s - s0) / sp.len * sp.rows, 0, nr - 1.001), r = rr | 0, g = rr - r, i = r * nc + lo;
      for (let k = 0; k < 3; k++) { const m = (A) => W.mix(W.mix(A[i * 3 + k], A[i * 3 + 3 + k], f), W.mix(A[(i + nc) * 3 + k], A[(i + nc) * 3 + 3 + k], f), g); o[k] = m(G.P); o[k + 3] = m(G.N); }
      o[6] = tt[(r + 1) * C + lo]; return o;
    };
    const add = (k, x, y, z, sc, rot, tint, nx, nz, c) => { const b = inst[k] || (inst[k] = { p: [], q: [], c: [] }); b.p.push(x, y, z, sc); b.q.push(rot, tint, nx, nz); b.c.push(c[0], c[1], c[2]); };
    const o = [0, 0, 0, 0, 0, 0, 0], cell = 24, onSpur = (s, d, t, m) => { const f = W.forkAt(s); return f && d === f.side && s > f.s - 8 && Math.abs(t - W.spur(f, s)) < m; };
    if (level < 2) for (let cs = s0; cs < s0 + sp.len; cs += cell) {
      let n = 0; const id = cs / cell, rnd = () => W.hash(id, n++, 991);
      const [a, b, w] = W.pair(cs + 12, 26), A = W.BIOMES[a], B = W.BIOMES[b], g = W.gate(cs + 12), pick = () => rnd() < w ? b : a, mx = k => W.mix(A[k], B[k], w);
      const bridge = s => { const z = W.bridgeAt(s); return z && s > z.s0 - .5 && s < z.s1 + .5; };
      const put = (cnt, f) => { for (let i = 0; i < cnt; i++) f(cs + rnd() * cell, rnd() < .5 ? -1 : 1, rnd()); };
      if (A.woods) {                                // big firs, ferns, saplings
        put(level ? 95 : 118, (s, d, r) => { const u = d * (1.5 + Math.pow(r, .85) * 4.4); samp(u, s, o); const t = o[6] - .46, h = 17 + rnd() * 13; if (o[4] < .35 || t < 1.15 + rnd() * .9 || bridge(s) && t < 4) return; const c = W.lerp3(W.COL[7].tree, W.COL[0].tree, rnd() * .7);
          add(!level && t < 19 ? 'fir' : 'ftree', o[0], o[1] - .3, o[2], h, rnd() * 6.28, .7 + rnd() * .5, 0, 0, c); });
        if (!level) put(330 * (.4 + .6 * Q), (s, d, r) => { const u = d * (1.25 + r * r * 3.1); if (W.n2(s * .16, u * .9 + 11) < -.35 || bridge(s) && Math.abs(u) < 2.5) return; samp(u, s, o); if (o[4] < .5 || o[6] < .95) return; const k = .7 + rnd() * .6; add('fern', o[0], o[1] - .03, o[2], .45 + rnd() * .55, rnd() * 6.28, k, o[3] * .7, o[5] * .7, [.085, .17, .035]); });
      }
      const fkz = W.forkAt(cs + 12); if (fkz) put(level ? 60 : 110, (s, d, r) => { // the dark mouth of the woods at the end of a turn-off
        if (d !== fkz.side || s < fkz.s + 16 || s > fkz.s + 79) return; const u = d * (1.8 + r * 3.9); samp(u, s, o); const t = o[6]; if (t < 5.5 - 2.5 * W.ss(fkz.s + 40, fkz.s + 60, s) + 2 || onSpur(s, d, t, 1.9)) return; add(level ? 'ftree' : 'fir', o[0], o[1] - .3, o[2], 13 + rnd() * 11, rnd() * 6.28, .65 + rnd() * .5, 0, 0, W.COL[0].tree); });
      if (!A.woods) put(1.6 * mx('trees') * 16 * (1 - g), (s, d, r) => {          // conifers near the trail
        const u = d * (2.6 + r * 3.3); samp(u, s, o); const k = pick(), h = 3.5 + rnd() * rnd() * 11; if (o[4] < .45 || o[6] < mx('hw') + 1.7 + h * .22 || onSpur(s, d, o[6], 3) || W.n2(s * .06, u) < -.25) return;
        add('tree', o[0], o[1] - .25, o[2], h, rnd() * 6.28, .75 + rnd() * .5, 0, 0, k === 5 && rnd() < .3 ? W.COL[0].tree : W.COL[k].tree); });
      put(105 * mx('rocks') + 90 * g, (s, d, r) => {
        const u = d * (1.05 + Math.pow(r, 1.4) * 4.6), big = rnd(), sc = .1 + Math.pow(big, 5) * (1.5 + Math.abs(u) * .35); samp(u, s, o); const room = o[6] - mx('hw') - W.deckAt(s) * 2.6; if (o[4] < .3 || bridge(s) && Math.abs(u) < 2.5 || sc > .1 + room * .55 || sc > .09 && onSpur(s, d, o[6], 1.2 + sc)) return;
        if (level && sc < .45) return; const k = pick();
        add('rock' + (rnd() * 3 | 0), o[0], o[1] + sc * .12, o[2], sc, rnd() * 6.28, .8 + rnd() * .5, o[3] * .8, o[5] * .8, W.lerp3(W.COL[k].rock, [.3, .3, .29], .25)); });
      put(46 * mx('shrub'), (s, d, r) => {
        const u = d * (1.35 + r * 3.8); samp(u, s, o); const k = pick(), sc = .35 + rnd() * .75; if (o[4] < .35 || sc > o[6] - mx('hw') - W.deckAt(s) * 2.6 + .12 || onSpur(s, d, o[6], 1.6) || bridge(s) && Math.abs(u) < 3 || W.n2(s * .13, u * .8 + 40) < -.1) return;
        const gr = W.COL[k].grass, v = .5 + rnd() * .35; add('shrub', o[0], o[1] + sc * .15, o[2], sc, rnd() * 6.28, .8 + rnd() * .4, o[3] * .7, o[5] * .7, [gr[0] * v, gr[1] * (v + .12), gr[2] * v]); });
      if (level) continue;
      put(300 * mx('peb') + 60, (s, d, r) => {
        const u = d * Math.pow(r, .7) * 1.8, e = rnd(), sc = .012 + e * e * e * e * .085; if (bridge(s)) return; samp(u, s, o); if (o[4] < .45) return; const k = pick();
        add('peb', o[0], o[1] + sc * .2, o[2], sc, rnd() * 6.28, .7 + rnd() * .75, o[3], o[5], W.lerp3(W.COL[k].dirt, W.COL[k].rock, .3 + rnd() * .6)); });
      put(4900 * Q * mx('g') * (1 - .5 * g), (s, d, r) => {
        const u = d * (.88 + Math.pow(r, 1.15) * 3.6), pt = W.n2(s * .28 + u * 1.7, u * 2.1 + 3) + .6 * W.n2(s * 1.1, u * 5); if (pt < -.18 - mx('g') * .3 || bridge(s) && Math.abs(u) < 2.4) return;
        samp(u, s, o); if (o[4] < .52 || onSpur(s, d, o[6], .8)) return; const k = pick(), c = W.COL[k].grass, y = rnd(), dry = y * y * .75, sc = (.14 + rnd() * .2) * (.75 + .5 * W.clamp(pt + .5, 0, 1.3)) * Math.min(1, .45 + (Math.abs(u) - .88) * 1.2);
        add('grass', o[0], o[1] - .02, o[2], sc, rnd() * 6.28, .7 + rnd() * .55, o[3], o[5], W.lerp3(c, [.36, .25, .085], dry)); });
      put(80 * mx('g') + 8, (s, d, r) => {
        const u = d * (1.08 + r * 2.4); if (W.n2(s * .16, u * .5 + 90) < .12 || bridge(s)) return; samp(u, s, o); if (o[4] < .62) return; const k = pick();
        add('flower', o[0], o[1], o[2], .065 + rnd() * .06, rnd() * 6.28, .85 + rnd() * .4, o[3], o[5], W.COL[k].flower); });
    }
    else {                                         // the far forest
      const side = U[0] < 0 && level === 3 ? -1 : 1, two = level === 2; let n = 0; const rnd = () => W.hash(s0 / 384, n++, 1300 + level * 7 + side);
      const cnt = (two ? 700 : 5200) * Math.min(1, .35 + Q * .65);
      for (let i = 0; i < cnt; i++) {
        const s = s0 + rnd() * sp.len, d = two ? (rnd() < .5 ? -1 : 1) : side, u = d * (two ? 3.4 + rnd() * 2.6 : 6 + Math.pow(rnd(), .8) * 3.1), q = W.pair(s, 60), k = rnd() < q[2] ? q[1] : q[0], B = W.BIOMES[k];
        if (rnd() > B.forest + B.trees * .4) continue; samp(u, s, o);
        const zi = W.zoneAt(s).i, wy = Math.max(...[zi - 1, zi, zi + 1].map(j => { const w = W.zones[j] && W.BIOMES[W.zones[j].b].water; return w && (j === zi || w.type === 1) ? w.y + 2.5 : -1e3; })); if (o[4] < .5 || o[1] < wy || o[1] > 110 || W.n2((o[0] + W.X(s0)) * .012, s * .012) + .55 * W.n2(o[0] * .05, s * .05) < -.28) continue;
        add('ftree', o[0], o[1] - .4, o[2], 7 + rnd() * 9, rnd() * 6.28, .7 + rnd() * .55, 0, 0, k === 5 && rnd() < .42 ? W.COL[0].tree : W.COL[k].tree);
      }
    }
  }

  function falls(s0, sp, ox, oz, side, inst) {     // waterfalls trace the opposite wall from rim to river
    for (let c = Math.ceil(s0 / 74); c * 74 < s0 + sp.len; c++) {
      const s = c * 74 + W.hash(c, side + 4, 12) * 50, r0 = W.row(s); if (r0.fj < .8 || W.hash(c, side, 4) < .2) continue;
      const a = [0, 0, 0, 0], M = 46, wd = 3 + W.hash(c, side, 6) * 5, L = []; let len = 0, px, py;
      for (let i = 0; i <= M; i++) { const u = side * (9.75 - 2.62 * i / M); W.surf(u, r0, a); if (i) len += Math.hypot(a[0] - px, a[1] - py); px = a[0]; py = a[1]; L.push([a[0], a[1], a[2], len]); }
      for (let i = 1; i <= M; i++) L[i][1] = Math.min(L[i][1], L[i - 1][1] - .2);
      const b = inst.falls || (inst.falls = []);
      const v = (i, e) => { const q = L[i], w = wd * (.55 + 1.1 * i / M); b.push(q[0] - ox - side * 2.4, q[1] + 1.6, q[2] - oz + e * w, e * .5 + .5, q[3], c); };
      for (let i = 0; i < M; i++) { v(i, -1); v(i, 1); v(i + 1, -1); v(i, 1); v(i + 1, 1); v(i + 1, -1); }
    }
  }
  onmessage = e => {
    const m = e.data; if (m.init) { W = World(m.seed); Q = m.q; W.gen = m.gen; return; }
    const t = tile(m.level, m.idx), tr = []; t.gen = m.gen;
    for (const g of t.geo) for (const k in g) tr.push(g[k].buffer);
    for (const k in t.inst) k === 'falls' ? tr.push(t.inst[k].buffer) : tr.push(t.inst[k].p.buffer, t.inst[k].q.buffer, t.inst[k].c.buffer);
    postMessage(t, tr);
  };
}
