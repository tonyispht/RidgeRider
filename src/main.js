const $ = i => document.getElementById(i), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const touch = matchMedia('(pointer:coarse)').matches;

/* ---------- options ---------- */
const opt = Object.assign({ cruise: 25, exp: 1, dofA: 1, vol: .8, eng: 1, qual: 'auto', bloom: true, dof: true, mb: false, rays: true, grain: true, flow: true, inv: false, assist: 'none', stress: 1, voice: true, score: true, view: 'normal', fallGhost: false, gears: 'auto', pitch: 1 }, (() => { try { return JSON.parse(localStorage.getItem('ridgerider')) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem('ridgerider', JSON.stringify(opt)); } catch { } };
const PRE = { low: { px: .75, msaa: 0, q: .28, mist: 9, taps: 16, ssr: 0, sh: 1024 }, med: { px: 1.2, msaa: 0, q: .5, mist: 12, taps: 24, ssr: 1, sh: 2048 }, high: { px: 1.4, msaa: 4, q: 1, mist: 16, taps: 36, ssr: 1, sh: 2048 }, ultra: { px: 2, msaa: 4, q: 1.5, mist: 26, taps: 60, ssr: 1, sh: 4096 } };
let level = opt.qual === 'auto' ? (touch ? 'med' : 'high') : opt.qual, Q = PRE[level], dyn = 1;

/* ---------- renderer + shared uniforms ---------- */
const canvas = $('c'), R = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
R.autoClear = false; R.outputColorSpace = T.LinearSRGBColorSpace; R.setPixelRatio(1);
const u = v => ({ value: v }), HF = T.HalfFloatType; let NOISE = null; // the same noise the shaders read, for matching physics to pictures
const U = {
  uTime: u(0), uTime2: u(0), uNoise: u(null), uCam: u(V3()), uSunDir: u(V3(0, .1, -1)), uSunCol: u(V3()), uZen: u(V3()), uHor: u(V3()), uGlow: u(V3()), uMoonDir: u(V3(.35, .42, -.8).normalize()),
  uLight: u(V3()), uLightDir: u(V3(0, 1, 0)), uAmbS: u(V3()), uAmbG: u(V3()), uCover: u(.3), uOver: u(0), uNight: u(0), uSea: u(0), uFar: u(1), uWet: u(0), uWind: u(1), uShOn: u(1),
  uShM0: u(new T.Matrix4()), uShM1: u(new T.Matrix4()), uSh0: u(null), uSh1: u(null), uIVP: u(new T.Matrix4()), uVP: u(new T.Matrix4()), uPrevVP: u(new T.Matrix4()), uDCam: u(V3()), uNear: u(.2), uFarP: u(5200),
  uDepth: u(null), uMist: u(0), uMTop: u(0), uGate: u(0), uSteps: u(16), uHaze: u(.0005), uWatY: u(0), uWatT: u(0), uS0: u(0), uPathX: u(null), uSSR: u(1), uSunP: u(new T.Vector2()), uAsp: u(1), uSunV: u(0),
  uExp: u(1), uTint: u(V3(1, 1, 1)), uMote: u(1), uFocus: u(12), uUnder: u(0), uDim: u(1), uStress: u(0), uBeat: u(0), uTown: u(0), uRip: u(Array.from({ length: 20 }, () => new T.Vector4(0, 0, -99, 0))), uHead: u(new T.Vector4(0, 1, 0, 0)), uHeadD: u(V3(0, 0, -1)) };
{ // seamless noise; green is red shifted so one fetch reads two depth slices
  const n = 256, d = new Uint8Array(n * n * 4), r = new Uint8Array(n * n); let a = 12345; for (let i = 0; i < n * n; i++) { a = Math.imul(a ^ a >>> 15, 2246822519) + 3266489917 | 0; r[i] = (a ^ a >>> 13) >>> 0 & 255; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; d[i * 4] = r[i]; d[i * 4 + 1] = r[((y + 239) & 255) * n + ((x + 37) & 255)]; d[i * 4 + 3] = 255; }
  NOISE = r; const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; U.uNoise.value = t;
}
const mat = (vs, fs, o = {}) => { const { un = {}, def = {}, ...rest } = o; return new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: vs, fragmentShader: 'precision highp float;\n' + fs, uniforms: { ...U, ...un }, defines: def, ...rest }); };
const quad = new T.Mesh(new T.BufferGeometry(), null), qs = new T.Scene(), qc = new T.Camera(); quad.frustumCulled = false; qs.add(quad);
quad.geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); quad.geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const pass = (m, rt) => { quad.material = m; R.setRenderTarget(rt); R.render(qs, qc); };
const post = (fs, un) => mat(SH.fsq, fs, { un, depthTest: false, depthWrite: false });

/* ---------- baked material textures ---------- */
function bake(k, amp) {
  const o = { type: HF, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, depthBuffer: false }, a = new T.WebGLRenderTarget(1024, 1024, o), b = new T.WebGLRenderTarget(1024, 1024, { ...o, type: T.UnsignedByteType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, anisotropy: 8 });
  pass(post(SH.gen1, { uK: u(k) }), a); pass(post(SH.gen2, { uT: u(a.texture), uA: u(amp) }), b); a.dispose(); return b.texture;
}
const tRock = u(bake(0, 26)), tGrav = u(bake(1, 14)), tSoil = u(bake(2, 9));

/* ---------- plant + stone shapes ---------- */
const rnd = (() => { let a = 99; return () => { a = Math.imul(a ^ a >>> 15, 2246822519) + 1 | 0; a ^= a >>> 13; return (a >>> 0) / 4294967296; }; })();
const geo = (p, n, ix, uv) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); if (uv) g.setAttribute('aUv', new T.Float32BufferAttribute(uv, 2)); if (ix) g.setIndex(ix); return g; };
function rockGeo(cuts, sub, flat) {
  const g = new T.IcosahedronGeometry(1, sub), p = g.attributes.position, pl = []; for (let i = 0; i < cuts; i++) { const a = rnd() * 6.28, z = rnd() * 2 - 1, r = Math.sqrt(1 - z * z); pl.push([Math.cos(a) * r, z, Math.sin(a) * r, sub > 2 ? .5 + rnd() * .22 : .42 + rnd() * .3]); }
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); for (const q of pl) { const d = x * q[0] + y * q[1] + z * q[2] - q[3]; if (d > 0) { x -= q[0] * d; y -= q[1] * d; z -= q[2] * d; } } p.setXYZ(i, x * 1.15, y * flat, z * .9); }
  g.deleteAttribute('uv'); return g;
}
function grassGeo(n) {
  const p = [], no = [], ix = []; for (let b = 0; b < n; b++) {
    const a = rnd() * 6.28, r = Math.sqrt(rnd()) * .55, h = .6 + rnd() * .55, la = rnd() * 6.28, l = .15 + rnd() * .5, w = .028 + rnd() * .022, x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(a + 1.57) * w, dz = Math.sin(a + 1.57) * w, s = p.length / 3;
    for (let i = 0; i < 4; i++) { const t = i / 3, k = 1 - t * t * .95, bx = x + Math.cos(la) * l * t * t * h, bz = z + Math.sin(la) * l * t * t * h, y = h * (t - l * .35 * t * t); if (i < 3) { p.push(bx - dx * k, y, bz - dz * k, bx + dx * k, y, bz + dz * k); no.push(dz * 9, .6, -dx * 9, dz * 9, .6, -dx * 9); } else { p.push(bx, y, bz); no.push(0, 1, 0); } }
    ix.push(s, s + 1, s + 2, s + 1, s + 3, s + 2, s + 2, s + 3, s + 4, s + 3, s + 5, s + 4, s + 4, s + 5, s + 6);
  } return geo(p, no, ix);
}
function shrubGeo() {
  const p = [], n = [], ix = []; for (let i = 0; i < 300; i++) {
    const a = rnd() * 6.28, y = rnd() * 1.15 - .15, r = Math.sqrt(Math.max(.02, 1 - y * y * .8)) * (.72 + .3 * rnd()), c = [Math.cos(a) * r, y * .8, Math.sin(a) * r], l = .062 + rnd() * .055, d = V3(rnd() - .5, rnd() * .7, rnd() - .5).add(V3(...c).multiplyScalar(.7)).normalize(), s = V3(rnd() - .5, rnd() - .5, rnd() - .5).cross(d).normalize(), k = p.length / 3;
    const q = (e, f) => p.push(c[0] + d.x * l * e + s.x * l * f, c[1] + d.y * l * e + s.y * l * f, c[2] + d.z * l * e + s.z * l * f); q(-1, 0); q(.1, .42); q(1.1, 0); q(.1, -.42); for (let j = 0; j < 4; j++) n.push(c[0] + s.y * .5, c[1] + .35, c[2] + s.x * .5); ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
  } return geo(p, n, ix);
}
function flowerGeo() {
  const p = [], n = [], ix = []; for (let f = 0; f < 3; f++) { const ox = (rnd() - .5) * 1.3, oz = (rnd() - .5) * 1.3, h = 1 + rnd() * .7, tx = (rnd() - .5) * .5, tz = (rnd() - .5) * .5 + .2; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, s = p.length / 3, c = Math.cos(a), d = Math.sin(a), r = .3; p.push(ox, h, oz, ox + (c * r - d * .11), h + .06 + c * tx * r + d * tz * r, oz + (d * r + c * .11), ox + (c * r + d * .11), h + .06 + c * tx * r + d * tz * r, oz + (d * r - c * .11)); for (let j = 0; j < 3; j++) n.push(tx * .5, 1, tz); ix.push(s, s + 1, s + 2); } }
  return geo(p, n, ix);
}
function treeGeo() {
  const p = [], n = [], uv = [], ix = [], W = 27;
  for (let w = 0; w < W; w++) { const y = .1 + .87 * Math.pow(w / (W - 1), .92), L = .205 * Math.pow(1 - y, .8) + .018, c = w > W - 5 ? 4 : 7; for (let b = 0; b < c; b++) {
    const a = b / c * 6.283 + w * 1.31 + rnd() * .4, l = L * (.6 + rnd() * .62), dr = .50 - .75 * y + rnd() * .22, ca = Math.cos(a), sa = Math.sin(a), wd = l * .36 + .010, yy = y + (rnd() - .5) * .06;
    for (let e = 0; e < 2; e++) { const s = p.length / 3; for (let i = 0; i < 3; i++) { const t = i / 2, r = l * t, yv = yy - dr * l * t * (1.35 - .55 * t); for (const k of [-1, 1]) { const ox = e ? 0 : -sa * wd * k, oz = e ? 0 : ca * wd * k, oy = e ? wd * .55 * k : (i - 1) * k * wd * (b % 2 ? .35 : -.35) - wd * .1; p.push(ca * r + ox, yv + oy, sa * r + oz); n.push(ca * .75 - sa * k * .25, .55, sa * .75 + ca * k * .25); uv.push(t, k * .5 + .5); } } ix.push(s, s + 1, s + 2, s + 1, s + 3, s + 2, s + 2, s + 3, s + 4, s + 3, s + 5, s + 4); }
  } }
  const s = p.length / 3; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, c = Math.cos(a), d = Math.sin(a); p.push(c * .013, 0, d * .013, c * .002, .95, d * .002); n.push(c, 0, d, c, 0, d); uv.push(.02, .5, .02, .5); const j = (i + 1) % 6; ix.push(s + i * 2, s + i * 2 + 1, s + j * 2, s + j * 2, s + i * 2 + 1, s + j * 2 + 1); }
  return geo(p, n, ix, uv);
}
function firGeo() { // tall trunk, bare below, drooping boughs above
  const p = [], n = [], uv = [], ix = [], W = 20; for (let w = 0; w < W; w++) { const f = w / (W - 1), y = .27 + .71 * f, L = .125 * Math.pow(1 - f, .62) + .012, c = w > W - 4 ? 4 : 6; for (let b = 0; b < c; b++) { if (w < 5 && rnd() < .45) continue; const a = b / c * 6.283 + w * 1.7 + rnd() * .5, l = L * (.6 + rnd() * .65), ca = Math.cos(a), sa = Math.sin(a), wd = l * .40 + .006, yy = y + (rnd() - .5) * .03, s = p.length / 3, dr = .42 + rnd() * .25; for (let i = 0; i < 3; i++) { const t = i / 2, q = l * t; for (const k of [-1, 1]) { p.push(ca * q - sa * wd * k, yy - dr * l * t * t + (i === 1 ? .004 : 0), sa * q + ca * wd * k); n.push(ca * .6, .7, sa * .6); uv.push(t, k * .5 + .5); } } ix.push(s, s + 1, s + 2, s + 1, s + 3, s + 2, s + 2, s + 3, s + 4, s + 3, s + 5, s + 4); } }
  const s = p.length / 3, N = 9; for (const [y, q] of [[0, .0195], [.012, .0142], [.05, .0125], [.4, .0088], [.98, .0015]]) for (let i = 0; i <= N; i++) { const a = i / N * 6.2832, fl = y < .01 ? 1 + .35 * Math.sin(a * 4) : 1; p.push(Math.cos(a) * q * fl, y, Math.sin(a) * q * fl); n.push(Math.cos(a), .1, Math.sin(a)); uv.push(-1, .5); } for (let j = 0; j < 4; j++) for (let i = 0; i < N; i++) { const a = s + j * (N + 1) + i, b = a + N + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } return geo(p, n, ix, uv);
}
function fernGeo() { const p = [], n = [], uv = [], ix = []; for (let f = 0; f < 9; f++) { const a = f / 9 * 6.283 + rnd() * .5, l = .75 + rnd() * .5, up = .55 + rnd() * .5, ca = Math.cos(a), sa = Math.sin(a), s = p.length / 3; for (let i = 0; i < 5; i++) { const t = i / 4, q = l * t, y = up * (t * 1.5 - t * t * 1.25) * l, w = .17 * l * Math.sin(Math.PI * Math.min(1, t * .82 + .16)); for (const k of [-1, 1]) { p.push(ca * q - sa * w * k, y - .02, sa * q + ca * w * k); n.push(ca * .3, 1, sa * .3); uv.push(t * .96 + .02, k * .5 + .5); } if (i < 4) { const e = s + i * 2; ix.push(e, e + 1, e + 2, e + 1, e + 3, e + 2); } } } return geo(p, n, ix, uv); }
const branch = (() => { // needle card: red = coverage, green = shade
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#006000'; g.fillRect(0, 0, 256, 128); g.lineCap = 'round';
  const twig = (x, y, a, l, w) => { const n = l / 3 | 0; for (let i = 0; i < n; i++) { const t = i / n, px = x + Math.cos(a) * l * t, py = y + Math.sin(a) * l * t; for (const s of [-1, 1]) { const q = a + s * (.95 - .35 * t) + (rnd() - .5) * .3, k = (10 + rnd() * 7) * (1 - t * .45); g.strokeStyle = `rgb(255,${70 + rnd() * 150 + t * 35 | 0},0)`; g.lineWidth = 1.25; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(q) * k, py + Math.sin(q) * k); g.stroke(); } } g.strokeStyle = 'rgb(255,45,0)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); };
  for (let i = 0; i < 12; i++) { const t = .05 + i / 13; for (const s of [-1, 1]) twig(t * 250, 64, s * (.72 - .2 * t), 62 * (1 - t * .62) * (.8 + rnd() * .3), 2); } twig(0, 64, 0, 240, 3.5);
  const t = new T.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4; t.colorSpace = T.NoColorSpace; return t;
})();
const G = { rock0: rockGeo(16, 4, .72), rock1: rockGeo(13, 4, .58), rock2: rockGeo(20, 4, .92), peb: rockGeo(6, 1, .62), grass: grassGeo(11), shrub: shrubGeo(), flower: flowerGeo(), tree: treeGeo(), fir: firGeo(), fern: fernGeo() };
const impTex = (() => { // far trees are pictures of the near tree
  const rt = new T.WebGLRenderTarget(128, 256, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, depthBuffer: true }), s = new T.Scene(), c = new T.OrthographicCamera(-.26, .26, 1.02, 0, -2, 2);
  const m = new T.ShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, uniforms: { uCard: u(branch) }, vertexShader: 'in vec2 aUv; out vec2 v; out vec3 l; void main(){ v=aUv; l=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; in vec2 v; in vec3 l; out vec4 o; uniform sampler2D uCard; void main(){ vec4 t=texture(uCard,v); if(t.r<.4) discard; o=vec4(1.,clamp((.25+.75*t.g)*mix(.45,1.,smoothstep(.02,.17,length(l.xz)))*(.8+.9*l.z),0.,1.),0.,1.); }' });
  s.add(new T.Mesh(G.tree, m)); R.setRenderTarget(rt); R.setClearColor(0x003000, 1); R.clear(); R.render(s, c); return rt.texture;
})();
G.ftree = (() => { const p = [], n = [], uv = [], ix = []; for (let q = 0; q < 2; q++) { const c = q ? 0 : 1, d = q ? 1 : 0, s = p.length / 3; for (const [x, y] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { p.push(x * .26 * c, y * 1.02, x * .26 * d); n.push(x * c * .8 + d * .3, .5, x * d * .8 + c * .3); uv.push(x * .5 + .5, y); } ix.push(s, s + 1, s + 2, s + 1, s + 3, s + 2); } return geo(p, n, ix, uv); })();

/* ---------- materials ---------- */
const DS = { side: T.DoubleSide }, LF = SH.noise + SH.light(), a2c = { alphaToCoverage: true };
const M = {
  terrain: mat(SH.terrainV, LF + SH.terrainF, { ...DS, un: { uRock: tRock, uGrav: tGrav, uSoil: tSoil } }),
  rock: mat(SH.instV, LF + SH.rockF, { un: { uRock: tRock } }),
  peb: mat(SH.instV, LF + SH.rockF, { un: { uRock: tRock, uFade: u(46) }, def: { FADE: 1 } }),
  grass: mat(SH.instV, LF + SH.leafF, { ...DS, un: { uFade: u(66) }, def: { FADE: 1, GRASS: 1, WIND: 1 } }),
  flower: mat(SH.instV, LF + SH.leafF, { ...DS, un: { uFade: u(60) }, def: { FADE: 1, WIND: 1 } }),
  shrub: mat(SH.instV, LF + SH.leafF, { ...DS, def: { WIND: 1 } }),
  tree: mat(SH.instV, LF + SH.leafF, { ...DS, ...a2c, un: { uCard: u(branch) }, def: { CARD: 1, WIND: 1, TREE: 1 } }),
  ftree: mat(SH.instV, LF + SH.leafF, { ...DS, ...a2c, un: { uCard: u(impTex) }, def: { CARD: 1, IMP: 1 } }),
  wood: mat(SH.woodV, LF + SH.woodF, {}), falls: mat(SH.fallV, LF + SH.fallF, DS),
};
M.rock0 = M.rock1 = M.rock2 = M.rock; M.fir = M.tree; M.fern = mat(SH.instV, LF + SH.leafF, { ...DS, ...a2c, un: { uCard: u(branch), uFade: u(74) }, def: { CARD: 1, WIND: 1, FADE: 1 } });
const D = {
  terrain: mat('void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', SH.depthF, DS), rock: mat(SH.instV, SH.depthF),
  shrub: mat(SH.instV, LF + SH.leafF, { ...DS, def: { WIND: 1, DEPTH: 1 } }), tree: mat(SH.instV, LF + SH.leafF, { ...DS, un: { uCard: u(branch) }, def: { CARD: 1, WIND: 1, TREE: 1, DEPTH: 1 } }) };
D.rock0 = D.rock1 = D.rock2 = D.rock; D.wood = D.terrain; D.fir = D.tree;

/* ---------- streaming world ---------- */
const scene = new T.Scene(), shScene = new T.Scene(); scene.matrixWorldAutoUpdate = shScene.matrixWorldAutoUpdate = true;
let seed = (Math.random() * 1e6) | 0, W, worker, gen = 0; const tiles = new Map(), LEN = [24, 96, 384, 384]; let busy = 0;
const hot = window.claude?.hot?.data || {}; if (hot.seed) seed = hot.seed;
function boot() {
  for (const t of tiles.values()) kill(t); tiles.clear(); for (const k of [...props.keys()]) dropProp(k); busy = 0; gen++; W = World(seed); W.zoneAt(1500);
  if (!worker) { worker = new Worker(URL.createObjectURL(new Blob([$('world').textContent], { type: 'text/javascript' }))); worker.onmessage = e => { if (e.data.gen === gen) build(e.data); }; worker.onerror = e => { $('msg').textContent = 'The terrain generator could not start in this browser.'; }; }
  worker.postMessage({ init: 1, seed, q: Q.q });
}
const props = new Map();
const kill = t => { if (t.grp) { scene.remove(t.grp); shScene.remove(t.sh); for (const g of t.geos) g.dispose(); } };
function build(d) {
  busy--; const t = tiles.get(d.level + ':' + d.idx); if (!t || t.grp) return;
  t.grp = new T.Group(); t.sh = new T.Group(); t.geos = []; t.inst = []; t.grp.position.set(d.ox, 0, d.oz); t.sh.position.copy(t.grp.position); let sph;
  for (const g of d.geo) {
    const b = new T.BufferGeometry(), at = (n, a, k, z) => b.setAttribute(n, new T.BufferAttribute(a, k, z)); at('position', g.P, 3); at('normal', g.N, 3); at('aM', g.M, 2); at('aC0', g.c0, 4, true); at('aC1', g.c1, 4, true); at('aC2', g.c2, 4, true); b.setIndex(new T.BufferAttribute(g.I, 1)); b.computeBoundingSphere();
    sph = sph ? new T.Sphere(sph.center.clone().lerp(b.boundingSphere.center, .5), Math.max(sph.radius, b.boundingSphere.radius) * 1.6) : b.boundingSphere; t.geos.push(b); t.grp.add(new T.Mesh(b, M.terrain)); if (d.level < 2) t.sh.add(new T.Mesh(b, D.terrain));
  }
  for (const k in d.inst) {
    const i = d.inst[k];
    if (k === 'falls') { const b = new T.BufferGeometry(), ib = new T.InterleavedBuffer(i, 6); b.setAttribute('position', new T.InterleavedBufferAttribute(ib, 3, 0)); b.setAttribute('aF', new T.InterleavedBufferAttribute(ib, 3, 3)); const m = new T.Mesh(b, M.falls); m.frustumCulled = false; t.geos.push(b); t.grp.add(m); continue; }
    const b = new T.InstancedBufferGeometry(), s = G[k]; b.index = s.index; for (const a in s.attributes) b.setAttribute(a, s.attributes[a]); const n = i.p.length / 4; if (!n) continue;
    b.setAttribute('iP', new T.InstancedBufferAttribute(i.p, 4)); b.setAttribute('iQ', new T.InstancedBufferAttribute(i.q, 4)); b.setAttribute('iC', new T.InstancedBufferAttribute(i.c, 3)); b.instanceCount = n; b.boundingSphere = new T.Sphere(sph.center, sph.radius + 14);
    const m = new T.Mesh(b, M[k]); t.grp.add(m); t.geos.push(b); if (k === 'grass' || k === 'peb') t.inst.push({ b, n, k, m }); if (D[k]) t.sh.add(new T.Mesh(b, D[k]));
  }
  if (d.level === 0) { t.trees = []; for (const [k, q] of [['fir', .0128], ['tree', .012]]) { const i = d.inst[k]; if (i) for (let j = 0; j < i.p.length; j += 4) t.trees.push(i.p[j] + d.ox, i.p[j + 2] + d.oz, i.p[j + 3] * q); } }
  t.grp.visible = t.sh.visible = false; scene.add(t.grp); shScene.add(t.sh);
}
function want(s, v) {
  const back = heading < 0, a = [], cov = (i, l, x, y) => back ? (i + 1) * l > 2 * s - y && i * l < 2 * s - x : (i + 1) * l > x && i * l < y;
  for (let i = Math.floor((s - (back ? 3000 : 400)) / 384); i * 384 < s + (back ? 400 : 3000); i++) {
    a.push([3, i]); if (!cov(i, 384, s - 110, s + 480)) { a.push([2, i]); continue; }
    for (let j = 0; j < 4; j++) { const q = i * 4 + j; if (!cov(q, 96, s - 26, s + 70 + v * 1.1)) { a.push([1, q]); continue; } for (let k = 0; k < 4; k++) a.push([0, q * 4 + k]); }
  } return a;
}
let wantAll = false, pre = null, heading = 1; // heading: which way along the trail you face
function stream(s) {
  { const c = Math.cos(ride.yaw - pathYaw(s)); if (c * heading < -.1) { heading = -heading; pathS = 1e9; } }
  const w = want(s, ride.v).concat(pre === null ? [] : want(pre, 0)), keys = new Set(w.map(k => k[0] + ':' + k[1])), miss = w.filter(k => !tiles.get(k[0] + ':' + k[1])?.grp);
  const d = ([l, i]) => { const c = (i + .5) * LEN[l]; return Math.abs(c - s) * ((c - s) * heading < 0 ? 1.7 : 1) + (l === 3 ? 60 : 0); };
  for (const k of miss.filter(k => !tiles.has(k[0] + ':' + k[1])).sort((a, b) => d(a) - d(b))) { if (busy > 3) break; busy++; tiles.set(k[0] + ':' + k[1], { l: k[0], i: k[1] }); worker.postMessage({ level: k[0], idx: k[1], gen }); }
  const hole = miss.filter(k => k[0] < 3).map(([l, i]) => [i * LEN[l], (i + 1) * LEN[l]]), keep = [];
  for (const [k, t] of tiles) if (!keys.has(k) && t.grp) { const a = t.i * LEN[t.l], b = a + LEN[t.l]; if (t.l < 3 && t.grp.visible && hole.some(h => h[0] < b && h[1] > a)) keep.push([a, b]); else { kill(t); tiles.delete(k); } }
  for (const [k, t] of tiles) if (t.grp) {
    const a = t.i * LEN[t.l], b = a + LEN[t.l], v = !keys.has(k) || t.l === 3 || !keep.some(h => h[0] < b && h[1] > a); t.grp.visible = t.sh.visible = v; const dist = Math.max(0, a - s, s - b);
    for (const g of t.inst) { const f = g.k === 'peb' ? 1 - ss(8, 44, dist) : 1 - .72 * ss(12, 52, dist); g.b.instanceCount = Math.ceil(g.n * f); g.m.visible = dist < 66; }
  }
  wantAll = !miss.length; let cover = true; for (const p of [s, s + 22 * heading]) if (![...tiles.values()].some(t => t.l < 3 && t.grp?.visible && t.i * LEN[t.l] <= p && (t.i + 1) * LEN[t.l] > p)) cover = false; return { cover, miss: miss.length, near: !miss.some(k => d(k) < 150 && k[0] < 3) && !miss.some(k => k[0] === 3 && Math.abs((k[1] + .5) * 384 - s) < 800) };
}

/* ---------- carpentry: bridges, boardwalks, lookout rails ---------- */
function carpenter() {
  const p = [], n = [], t = [], ix = []; let k = 0;
  const box = (c, r, up, f, w, h, l, along = 0, a0 = 0) => { // r,up,f unit axes; grain runs along the longest side
    const tint = rnd(), ax = [r, up, f], hs = [w / 2, h / 2, l / 2], g = along;
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, d = (a + 2) % 3, st = p.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = c.clone().addScaledVector(ax[a], s * hs[a]).addScaledVector(ax[b], x * hs[b]).addScaledVector(ax[d], y * hs[d]); p.push(v.x, v.y, v.z); n.push(ax[a].x * s, ax[a].y * s, ax[a].z * s); const co = [0, 0, 0]; co[a] = s * hs[a]; co[b] = x * hs[b]; co[d] = y * hs[d]; const o = co.filter((_, i) => i !== g); t.push(a0 + co[g], o[0] + o[1], 1, tint); } s > 0 ? ix.push(st, st + 1, st + 2, st, st + 2, st + 3) : ix.push(st, st + 2, st + 1, st, st + 3, st + 2); }
  };
  const fr = (s, e = .3) => { const a = V3(W.X(s - e), W.Y(s - e), -(s - e)), b = V3(W.X(s + e), W.Y(s + e), -(s + e)), f = b.clone().sub(a).normalize(), r = V3(-f.z, 0, f.x).normalize(), up = r.clone().cross(f).normalize(); return { c: V3(W.X(s), W.Y(s), -s), f, r, up }; };
  const done = () => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('aT', new T.Float32BufferAttribute(t, 4)); g.setIndex(ix); return g; };
  return { box, fr, done };
}
function bridge(b) {
  const { box, fr, done } = carpenter(), a = b.s0 - 1.3, z = b.s1 + 1.3, turn = (v, ax, q) => v.clone().applyAxisAngle(ax, q);
  if (b.type === 3) { for (let i = 0; i < 3; i++) for (let s = a - [0, 1.6, .7][i]; s < z; s += 3.1) { const e0 = Math.max(a, s), e1 = Math.min(z, s + 3.09); if (e1 - e0 < .2) continue; const q = fr((e0 + e1) / 2, (e1 - e0) / 2); q.c = V3(W.X(e0) + W.X(e1), W.Y(e0) + W.Y(e1), -e0 - e1).multiplyScalar(.5); box(q.c.addScaledVector(q.r, (i - 1) * .315).addScaledVector(q.up, .035 + rnd() * .012), q.r, q.up, q.f, .29, .07, e1 - e0, 2, s); } for (const x of [-.3, .3]) for (let s = a; s < z; s += 1.2) { const q = fr(s + .6); box(q.c.addScaledVector(q.r, x).addScaledVector(q.up, -.10), q.r, q.up, q.f, .17, .2, 1.22, 2, s); } }
  else if (b.type === 1) { for (let i = 0; i < 8; i++) for (let s = a - [0, 1.7, .8, 2.3, .4, 2.7, 1.2, 3][i]; s < z; s += 3.4) { const e0 = Math.max(a, s), e1 = Math.min(z, s + 3.39); if (e1 - e0 < .2) continue; const q = fr((e0 + e1) / 2, (e1 - e0) / 2), o = (i - 3.5) * .315; q.c = V3(W.X(e0) + W.X(e1), W.Y(e0) + W.Y(e1), -e0 - e1).multiplyScalar(.5); box(q.c.addScaledVector(q.r, o).addScaledVector(q.up, .035 + rnd() * .006), q.r, q.up, q.f, .292, .07, e1 - e0, 2, s); } for (const x of [-.98, 0, .98]) for (let s = a + .2; s < z; s += 1.15) { const q = fr(s + .575); box(q.c.addScaledVector(q.r, x).addScaledVector(q.up, -.11), q.r, q.up, q.f, .14, .2, 1.17, 2, s); } }
  else { for (let s = a; s < z; s += .385) { const q = fr(s), y = (rnd() - .5) * .05, r = turn(turn(q.r, q.up, y), q.f, (rnd() - .5) * .025), f = turn(q.f, q.up, y); box(q.c.addScaledVector(q.r, (rnd() - .5) * .10).addScaledVector(q.up, .05 + rnd() * .012), r, q.up, f, 3.02 + rnd() * .16, .06, .27 + rnd() * .035, 0, rnd() * 9); }
    for (const x of [-1.05, 0, 1.05]) for (let s = a; s < z; s += 1.2) { const q = fr(s + .6); box(q.c.addScaledVector(q.r, x).addScaledVector(q.up, -.075), q.r, q.up, q.f, .15, .19, 1.23, 2, s); }
    for (let s = b.s0 + 2; s < b.s1 - 1; s += 4.2) { const q = fr(s); for (const x of [-1.15, 1.2]) { const l = 6.5, up = turn(V3(0, 1, 0), q.f, x * .12); box(q.c.clone().addScaledVector(q.r, x * 1.05).addScaledVector(up, -l / 2), q.r, up, q.f, .16, l, .16, 1); } box(q.c.clone().addScaledVector(q.up, -.27), q.r, q.up, q.f, 2.9, .17, .17, 0); } }
  return done();
}
function kicker(k) { // a home-made plank jump
  const { box, fr, done } = carpenter(); for (const [a0, len, dn] of [[k.s0, k.len, 1], [k.s0 + k.len + KB, KB, -1]]) { const n = Math.round(len / .19), at = t => { const q = fr(a0 + dn * len * t); q.c.addScaledVector(V3(0, 1, 0), k.H * Math.pow(t, 1.4)); return q; }; for (let i = 0; i < n; i++) { const t = (i + .5) / n, q = at(t), a = at(Math.max(0, t - .02)).c, b = at(Math.min(1, t + .02)).c, f = b.sub(a).normalize().multiplyScalar(dn), up = q.r.clone().cross(f).normalize(), r = q.r.clone().applyAxisAngle(up, (rnd() - .5) * .03); box(q.c.addScaledVector(up, .02 + rnd() * .008), r, up, f, k.hw * 2 + (rnd() - .5) * .07, .045, len / n * .93, 0, rnd() * 9); if (i % 3 === 1 || i === n - 1) for (const e of [-1, 1]) { const h = k.H * Math.pow(t, 1.4); if (h > .07) box(q.c.clone().addScaledVector(q.r, e * (k.hw - .08)).add(V3(0, -h / 2 - .08, 0)), q.r, V3(0, 1, 0), q.f, .09, h + .12, .09, 1); } } } return done(); }
function lookout(d) {
  const { box, fr, done } = carpenter(), P = []; for (let s = d.s - d.len * .62; s <= d.s + d.len * .62 + .1; s += d.len * 1.24 / 9) { const q = fr(s), hw = W.row(s).hw + W.deckAt(s) * 2.6 - .12; P.push(q.c.clone().addScaledVector(q.r, -hw)); }
  P.forEach((c, i) => { const up = V3((rnd() - .5) * .08, 1, (rnd() - .5) * .08).normalize(), r = V3(1, 0, 0).cross(up).cross(up).negate().normalize(), f = r.clone().cross(up); box(c.clone().addScaledVector(up, .42), r, up, f, .13, 1.4, .13, 1); if (!i) return; const a = P[i - 1], v = c.clone().sub(a), l = v.length(), g = v.normalize(), q = V3(-g.z, 0, g.x).normalize(), w = q.clone().cross(g); for (const y of [.36, .68, 1.0]) box(a.clone().add(c).multiplyScalar(.5).addScaledVector(w, y + (rnd() - .5) * .03).addScaledVector(q, .08), q, w, g, .045, .13, l + .16, 2, i * 3); });
  return done();
}
const signTex = [[-1, 'Deep Woods', 'Singletrack'], [1, 'Deep Woods', 'Singletrack'], [-1, 'City', 'Streets'], [1, 'City', 'Streets']].map(([d, l1, l2]) => { const c = document.createElement('canvas'); c.width = 768; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#7a5a3a'; g.fillRect(0, 0, 768, 320); for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(${rnd() < .5 ? '40,26,14' : '170,130,88'},${.10 + rnd() * .2})`; g.lineWidth = 1 + rnd() * 3; const y = rnd() * 320; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(250, y + rnd() * 14 - 7, 500, y + rnd() * 14 - 7, 768, y + rnd() * 8 - 4); g.stroke(); } g.fillStyle = '#f3e6c4'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 92px Georgia, serif'; const x = 384 - d * 74; g.fillText(l1, x, 108, 540); g.font = '600 62px Georgia, serif'; g.fillText(l2, x, 214); const a = 384 + d * 292; g.beginPath(); g.moveTo(a + d * 58, 160); g.lineTo(a - d * 6, 92); g.lineTo(a - d * 6, 138); g.lineTo(a - d * 66, 138); g.lineTo(a - d * 66, 182); g.lineTo(a - d * 6, 182); g.lineTo(a - d * 6, 228); g.fill(); const t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.anisotropy = 8; return mat(SH.faceV, LF + SH.env + SH.faceF, { un: { uMap: u(t), uGlow2: u(0) }, side: T.DoubleSide }); });
function forkSign(f) { // a wooden arrow board where the trail splits
  const { box, fr, done } = carpenter(), s = f.s + 3, q = fr(s), row = W.row(s), side = f.side, base = q.c.clone().addScaledVector(q.r, side * (row.hw + .25)); base.y = W.Y(s); const up = V3(0, 1, 0), r = V3(1, 0, 0), b = V3(0, 0, -1); for (const x of [-.42, .42]) box(base.clone().add(V3(x, .72, 0)), r, up, b, .1, 1.75, .1, 1); box(base.clone().add(V3(0, 1.26, .07)), r, up, b, 1.24, .54, .045, 0); const g = new T.Group(), w = new T.Mesh(done(), M.wood), p = new T.Mesh(new T.PlaneGeometry(1.2, .5), signTex[(side < 0 ? 0 : 1) + (f.id % 2 ? 2 : 0)]); p.geometry.setAttribute('aUv', p.geometry.attributes.uv); p.position.copy(base).add(V3(0, 1.26, .096)); g.add(w, p); return { g, w: w.geometry }; }
const dropProp = k => { const o = props.get(k); scene.remove(o.a); shScene.remove(o.b); o.a.traverse(m => m.geometry?.dispose()); props.delete(k); };
function carpentry(s) {
  const lo = heading < 0 ? 420 : 60, hi = heading < 0 ? 60 : 420, seen = new Set(); for (const z of W.zones) if (z.fork && Math.abs(z.fork.s - s) < 200) { const k = 'f' + z.fork.id; seen.add(k); if (!props.has(k)) { const q = forkSign(z.fork), c = new T.Mesh(q.w, D.wood); scene.add(q.g); shScene.add(c); props.set(k, { a: q.g, b: c }); } }
  for (const z of s < -W.SPAN ? [W.zoneAt(s)] : W.zones) if (z.s1 > s - lo && z.s0 < s + hi) { for (const [L, f, n] of [[z.bridges, bridge, 'b'], [z.decks, lookout, 'd'], [kicks(z), kicker, 'k']]) for (const b of L) { const at = b.s ?? (b.s0 + b.s1) / 2; if (at < s - lo || at > s + hi) continue; const k = n + b.id; seen.add(k); if (!props.has(k)) { const g = f(b), a = new T.Mesh(g, M.wood), c = new T.Mesh(g, D.wood); scene.add(a); shScene.add(c); props.set(k, { a, b: c }); } } }
  for (const k of [...props.keys()]) if (!seen.has(k)) dropProp(k);
}

/* ---------- birds + drifting motes ---------- */
let birdMesh; const birds = (() => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, -.45, .55, .06, -.05, 0, 0, .3, .55, .06, -.05, 1.45, 0, .22, .4, 0, .16, 0, 0, -.45, 0, 0, .3, -.55, .06, -.05, -.55, .06, -.05, -.4, 0, .16, -1.45, 0, .22], 3)); g.setAttribute('iB', new T.InstancedBufferAttribute(new Float32Array(44), 4)); g.instanceCount = 11; const m = new T.Mesh(g, mat(SH.birdV, SH.birdF, DS)); m.frustumCulled = false; scene.add(m); birdMesh = m; return g; })();
const motes = new T.Scene(); { const g = new T.InstancedBufferGeometry(), N = 280, a = new Float32Array(N * 4).map(() => rnd()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('iM', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = N; const m = new T.Mesh(g, mat(SH.moteV, SH.rays + SH.moteF, { un: { uPx: u(new T.Vector2()) }, blending: T.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false })); m.frustumCulled = false; motes.add(m); motes.m = m; }

/* ---------- shadows: a sharp near map and a wide one ---------- */
const casc = [{ r: 26 }, { r: 210 }];
function shadowMaps() { casc.forEach((c, i) => { c.rt?.dispose(); const d = new T.DepthTexture(Q.sh, Q.sh, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; c.rt = new T.WebGLRenderTarget(Q.sh, Q.sh, { depthTexture: d, format: T.RedFormat }); c.cam ||= new T.OrthographicCamera(-c.r, c.r, c.r, -c.r, -900, 900); U['uSh' + i].value = d; c.t = 0; }); }
function drawShadow(i, cam, fwd) {
  const c = casc[i], tx = c.r * 2 / Q.sh, ctr = cam.position.clone().addScaledVector(V3(fwd.x, 0, fwd.z).normalize(), c.r * .72), L = U.uLightDir.value, q = c.cam; q.position.set(0, 0, 0); q.up.set(0, 1, 0); q.lookAt(L.clone().negate()); q.updateMatrixWorld();
  const l = ctr.applyMatrix4(q.matrixWorldInverse.copy(q.matrixWorld).invert()); l.x = Math.round(l.x / tx) * tx; l.y = Math.round(l.y / tx) * tx; q.position.copy(l.applyMatrix4(q.matrixWorld)); q.updateMatrixWorld(); q.matrixWorldInverse.copy(q.matrixWorld).invert(); q.updateProjectionMatrix();
  U['uShM' + i].value.multiplyMatrices(q.projectionMatrix, q.matrixWorldInverse); R.setRenderTarget(c.rt); R.clear(); R.render(City.on ? City.shScene : shScene, q);
}

/* ---------- light through the day (keyed by sun height in degrees) ---------- */
const KEY = [
  [-14, [.0035, .007, .020], [.010, .018, .042], [.01, .012, .03], [0, 0, 0]],
  [-6, [.022, .040, .115], [.13, .11, .20], [.55, .20, .16], [0, 0, 0]],
  [-2, [.055, .095, .25], [.36, .22, .29], [1.9, .56, .22], [.55, .14, .06]],
  [1, [.07, .135, .36], [.50, .33, .31], [2.1, .80, .26], [2.2, .92, .38]],
  [6, [.085, .185, .46], [.52, .43, .40], [1.75, .86, .34], [3.3, 1.85, .95]],
  [14, [.11, .25, .58], [.58, .62, .66], [1.05, .80, .52], [3.9, 2.75, 1.65]],
  [34, [.085, .235, .62], [.50, .64, .80], [.55, .52, .46], [4.1, 3.55, 2.85]]];
let tod = hot.tod ?? .70; const DAY = 460;
function sky() {
  const day = .87, x = tod / day; let el, az; if (tod < day) { el = -5 + 39 * Math.pow(Math.sin(Math.PI * x), 1.55); az = mix(.46, -.44, ss(0, 1, x) * .5 + x * .5); } else { const y = (tod - day) / (1 - day); el = -5 - 10 * Math.sin(Math.PI * y); az = mix(-.44, .46, y); }
  let i = 0; while (i < KEY.length - 2 && KEY[i + 1][0] < el) i++; const a = KEY[i], b = KEY[i + 1], t = clamp((el - a[0]) / (b[0] - a[0]), 0, 1), k = n => V3(...a[n]).lerp(V3(...b[n]), t);
  const e = el * Math.PI / 180, d = V3(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)), ov = U.uOver.value;
  U.uSunDir.value.copy(d); U.uZen.value.copy(k(1)); U.uHor.value.copy(k(2)); U.uGlow.value.copy(k(3)); U.uSunCol.value.copy(k(4)); U.uNight.value = 1 - ss(-9, -3.5, el);
  const moon = ss(-6.5, -10, el); if (el > -6) { U.uLightDir.value.copy(d); if (d.y < .035) U.uLightDir.value.setY(.035).normalize(); U.uLight.value.copy(k(4)).multiplyScalar((1 - ov * .5) * ss(-5, 0, el)); } else { U.uLightDir.value.copy(U.uMoonDir.value); U.uLight.value.set(.15, .21, .34).multiplyScalar(moon); }
  U.uAmbS.value.copy(U.uZen.value).multiplyScalar(.95).addScaledVector(U.uHor.value, .42).addScaledVector(U.uGlow.value, .07); const l = U.uAmbS.value.dot(V3(.3, .5, .2)); U.uAmbS.value.lerp(V3(l, l, l), .22 + ov * .4).multiplyScalar(1 + ov * .25 + .30 * ss(26, 8, el)); U.uAmbG.value.copy(U.uHor.value).multiply(V3(.30, .25, .20)).addScaledVector(U.uAmbS.value, .10);
  return { el, d };
}

/* ---------- mood of the place ---------- */
let lastZone = -99, shade0 = 0; const pathTex = new T.DataTexture(new Float32Array(1024 * 4), 1024, 1, T.RGBAFormat, T.FloatType); pathTex.magFilter = pathTex.minFilter = T.NearestFilter; U.uPathX.value = pathTex; let pathS = 1e9;
function mood(s, el) {
  const st = opt.stress, [a, b, w] = W.pair(s, 34), A = W.BIOMES[a], B = W.BIOMES[b], m = k => mix(A[k], B[k], w), gold = 1 - ss(4, 22, Math.abs(el - 2)), z = W.zoneAt(s), wa = W.BIOMES[z.b].water;
  U.uHaze.value = m('haze') * (1 + gold * .5); U.uMist.value = m('mist') * (1 - gold * .3) + gold * .07; U.uMTop.value = m('mTop'); U.uCover.value = m('cover') + gold * .12 + .20 * st; U.uOver.value = m('over') * (1 - gold * .55) + .17 * st; U.uSea.value = m('farSea'); U.uFar.value = m('far'); U.uWet.value = m('over') * 1.6 + W.gate(s) * .2; U.uGate.value = W.gate(s) * .55; U.uTint.value.set(...W.lerp3(A.tint, B.tint, w));
  U.uWatT.value = wa ? wa.type : 0; U.uWatY.value = wa ? wa.y : 0; U.uWind.value = .75 + .5 * W.n2(U.uTime.value * .05, 2) + m('mist') * .25;
  if (Math.abs(s - pathS) > 60) { pathS = s; const s0 = s - (heading < 0 ? 844 : 180); U.uS0.value = s0; for (let i = 0; i < 1024; i++) pathTex.image.data[i * 4] = W.X(s0 + i + .5); pathTex.needsUpdate = true; }
  if (A.woods) { U.uAmbS.value.multiplyScalar(.95); U.uAmbG.value.multiplyScalar(1.1); U.uLight.value.multiplyScalar(1.15); }
  shade0 += ((A.woods ? 1 : 0) - shade0) * .25; U.uDim.value = 1 - .72 * shade0;
  return { z };
}

/* ---------- the rider's eyes ---------- */
const cam = new T.PerspectiveCamera(60, 1, .2, 5200), look = { y: 0, p: 0, ty: 0, tp: 0, idle: 9 }, head = { y: 0, ty: 0, p: 0, roll: 0, turn: 0, fov: 0 }; const eye = V3(), eq = new T.Quaternion();
function shoot(dt) {
  const r = ride, t = U.uTime.value, s = -r.z, f = k => 1 - Math.exp(-dt * k), port = cam.aspect < 1; look.idle += dt; if (look.idle > 1.6 && r.v > 1.5) { const k = Math.exp(-dt * 2.2); look.ty *= k; look.tp *= k; } look.y += (look.ty - look.y) * f(14); look.p += (look.tp - look.p) * f(14);
  const a = 7 + r.v * .75, al = City.on ? clamp(r.k * a * .55, -.6, .6) : wrap(Math.atan2(W.X(s + a * heading) - r.x, a * heading) - r.yaw); head.turn += (clamp(al, -.7, .7) * .42 * (r.fall ? 0 : 1) - head.turn) * f(2.4); head.b = (head.b || 0) + ((r.pit - r.slope) * .22 - (head.b || 0)) * f(5); head.s = (head.s || 0) + (r.slope * (r.slope > 0 ? 1 : .74) - (head.s || 0)) * f(r.slope > (head.s || 0) ? 6 : 3.5); const climb = r.fall ? 0 : ss(.02, .22, head.s); head.p = r.fall ? head.p + (r.pit * .72 - head.p) * f(7) : head.s + head.b; // the neck and eyes steady the view; the bike shakes under it
  head.roll += (r.lean - head.roll) * f(6);
  head.vy = (head.vy || 0) + ((r.fall || r.air > .05 ? r.vy : r.v * Math.sin(clamp(r.slope, -.6, .6))) - (head.vy || 0)) * f(12); head.gy = (head.gy ?? r.y) + head.vy * dt; head.gy += (r.y - head.gy) * f(8); if (Math.abs(r.y - head.gy) > 2) head.gy = r.y; head.gy = clamp(head.gy, r.y - .05, r.y + .10); /* moves with the climb, so only the bumps are smoothed */ const buzz = calm ? 0 : .0007 * r.load + .0004;
  eq.setFromEuler(new T.Euler(head.p, -r.yaw, -head.roll * .86, 'YXZ')); eye.set(clamp(r.steer, -1, 1) * .03, (port ? 1.64 : 1.60) + .09 * climb, (port ? .46 : .31) - .03 * climb).applyQuaternion(eq); cam.position.set(r.x + eye.x, head.gy + eye.y + buzz * Math.sin(t * r.rpm * .1047), r.z + eye.z); if (r.fall && r.body) { const b = r.body; cam.position.set(b.x, b.y, b.z); cam.rotation.set(b.p, -b.ya, b.ro, 'YXZ'); cam.updateMatrixWorld(); } else if (r.fall) { const cx = cam.position.x, cz = cam.position.z, g = City.on ? City.surf(cx, cz, r.y + .1, .5).y : W.terr(-cz, (cx - W.X(-cz)) * Math.cos(pathYaw(-cz))); cam.position.y = Math.max(cam.position.y, g + .42); } // your head stays above ground too
  const gate = City.on ? 1 : 1 - ss(.4, 1, W.gate(s)), idle = 1 - ss(0, 3, r.v); cam.rotation.set(clamp(head.p * mix(.85, 1.04, climb) - (port ? .20 : .175) * (1 - .15 * climb) + look.p - (head.a = (head.a || 0) + (clamp(r.acc, -7, 4) - (head.a || 0)) * f(4)) * .004 + (calm ? 0 : stress * .008 * W.n2(t * 6.1, 35)) + (r.fall ? -.25 * Math.min(1, r.fall) : 0), -1.45, 1.45), -(r.yaw + head.turn + look.y + .05 * W.n2(t * .07, 13) * idle * gate), -head.roll * .52 + (calm ? 0 : .004 * W.n2(t * 2.1, 5) * Math.min(1, r.v / 12) + stress * .010 * W.n2(t * 5.3, 15) + (r.fall ? .10 * W.n2(t * 7, 25) : 0) + gust.a * .035), 'YXZ'); cam.updateMatrixWorld();
  head.fov += (Math.min(1, r.v / 28) * 7 + stress * 5 - head.fov) * f(1.5); const fv = (port ? 80 : cam.aspect < 1.4 ? 72 : 68) + head.fov; if (Math.abs(fv - cam.fov) > .02) { cam.fov = fv; cam.updateProjectionMatrix(); }
}

/* ---------- render targets + post chain ---------- */
const RT = {}, P2 = () => u(new T.Vector2()), k1 = v => u(v);
const post_ = {
  ghost: post(SH.ghostF, { uT: k1(), uF1: k1(), uF2: k1(), uH: k1(), uRate: k1(.16), uGain: k1(1), uOn: k1(0) }), trip: post(SH.rays + SH.tripF, { uT: k1(), uH: k1(), uRate: k1(1), uOn: k1(0) }), style: post(SH.rays + SH.styleF, { uT: k1(), uH: k1(), uPx: P2(), uMode: k1(0) }),
  taa: post(SH.rays + SH.taaF, { uT: k1(), uH: k1(), uPx: P2(), uOn: k1(1) }),
  mist: post(SH.noise + SH.rays + SH.mistF), mblur: post(SH.rays + SH.mistB, { uT: k1(), uPx: P2() }), comp: post(SH.noise + SH.rays + SH.sky + SH.compF, { uScene: k1(), uMistT: k1(), uLow: P2() }), coc: post(SH.rays + SH.cocF, { uT: k1(), uPx: P2(), uNearB: k1(1), uFarB: k1(.3) }), dof: post(SH.noise + SH.dofF, { uT: k1(), uPx: P2(), uMaxR: k1(12), uTaps: k1(36) }),
  mb: post(SH.noise + SH.rays + SH.mbF, { uT: k1(), uB: k1(), uShut: k1(.5), uMB: k1(1), uDof: k1(1), uPx: P2() }), down: post(SH.downF, { uT: k1(), uPx: P2(), uFirst: k1(0) }), up: post(SH.upF, { uT: k1(), uB: k1(), uPx: P2() }), shaft: post(SH.noise + SH.shaftF, { uT: k1() }),
  fin: post(SH.finalF.replace('c+=f*uSunV*', 'c+=f*uSunV*clamp(textureLod(uR,uSunP,0.).g*.55,0.,1.)*'), { uT: k1(), uB: k1(), uR: k1(), uBloom: k1(.1), uShaft: k1(.5), uCA: k1(.006), uSat: k1(1.1) }), fxaa: post(SH.fxaaF, { uT: k1(), uPx: P2(), uGrain: k1(.05), uFade: k1(1) }) };
let RW = 0, RH = 0, modeWas = -1, ghosted = 0; const VIEWS = { normal: 0, ghost: 1, neon: 2, sepia: 3, trip: 4, noir: 5, comic: 6, night: 7, heat: 8, retro: 9 };
function resize(force) {
  const w = innerWidth, h = innerHeight, dp = devicePixelRatio || 1, px = Math.max(.35, Math.min(dp, Math.min(dp, Q.px) * dyn)), x = Math.max(16, w * px | 0), y = Math.max(16, h * px | 0); if (x === RW && y === RH && !force) return; RW = x; RH = y; R.setSize(x, y, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  for (const k in RT) RT[k].dispose(); const mk = (d, o = {}) => new T.WebGLRenderTarget(Math.max(2, x / d | 0), Math.max(2, y / d | 0), { type: HF, depthBuffer: false, ...o });
  const dt = new T.DepthTexture(x, y, T.UnsignedIntType); RT.scene = mk(1, { depthBuffer: true, depthTexture: dt, samples: Q.msaa }); U.uDepth.value = dt; RT.mist0 = mk(4); RT.mist = mk(4); RT.comp = mk(1); RT.ta = mk(1); RT.tb = mk(1); RT.coc = mk(2); RT.dof = mk(2); RT.mb = mk(1); RT.shaft = mk(4); for (const k of ['fin', 'f1', 'f2', 'sty']) RT[k] = mk(1, { type: T.UnsignedByteType }); RT.ga = mk(1); RT.gb = mk(1); modeWas = -1; for (let i = 0; i < 6; i++) { RT['d' + i] = mk(2 << i); if (i < 5) RT['u' + i] = mk(2 << i); }
  U.uAsp.value = x / y; prevOk = false;
}
const VPn = new T.Matrix4(); let prevOk = false, frameN = 0, fade = 0, fadeT = 0; const pCam = V3(), rot = new T.Matrix4(), VP = new T.Matrix4(), fwd = V3();
const on = (m, o) => { for (const k in o) { const q = post_[m].uniforms[k]; q.value?.isVector2 ? q.value.set(...o[k]) : q.value = o[k]; } return post_[m]; };
function view(dt) { // the chosen look, applied to the finished picture
  const mode = opt.fallGhost && ride.fall > .3 && started ? 1 : VIEWS[opt.view] || 0, t = RT.f2; if (mode !== modeWas) { ghosted = 0; modeWas = mode; } const cur = RT.fin; if (mode === 1 || mode === 4) { const h = RT.ga; RT.ga = RT.gb; RT.gb = h; const k = clamp(dt * 60, .5, 3); mode === 1 ? pass(on('ghost', { uT: cur.texture, uF1: RT.f1.texture, uF2: RT.f2.texture, uH: RT.gb.texture, uRate: clamp(.15 * k, .08, .4), uGain: Math.pow(1 / k, .8) * (ride.fall ? .42 : 1.25), uOn: ghosted < 2 ? -1 : ghosted < 3 ? 0 : 1 }), RT.ga) : pass(on('trip', { uT: cur.texture, uH: RT.gb.texture, uOn: ghosted ? 1 : 0 }), RT.ga); ghosted++; }
  RT.f2 = RT.f1; RT.f1 = cur; RT.fin = t; if (!mode) return cur; pass(on('style', { uT: cur.texture, uH: RT.ga.texture, uPx: [1 / RW, 1 / RH], uMode: mode }), RT.sty); return RT.sty; }
function render(dt) {
  cam.getWorldDirection(fwd); rot.copy(cam.matrixWorldInverse.copy(cam.matrixWorld).invert()); rot.elements[12] = rot.elements[13] = rot.elements[14] = 0; U.uPrevVP.value.copy(VPn); VPn.multiplyMatrices(cam.projectionMatrix, rot); const first = !prevOk; VP.copy(VPn); if (!prevOk) { U.uPrevVP.value.copy(VPn); pCam.copy(cam.position); prevOk = true; }
  U.uVP.value.copy(VP); U.uIVP.value.copy(VP).invert(); U.uDCam.value.copy(cam.position).sub(pCam); pCam.copy(cam.position); U.uCam.value.copy(cam.position); U.uSteps.value = Q.mist; U.uSSR.value = City.on ? Math.max(Q.ssr, .6) : Q.ssr;
  const sd = U.uSunDir.value, sp = sd.clone().applyMatrix4(VP), front = sd.dot(fwd) > .05; U.uSunP.value.set(sp.x * .5 + .5, sp.y * .5 + .5); const off = Math.max(Math.abs(sp.x), Math.abs(sp.y)); U.uSunV.value = front ? 1 - ss(.85, 1.15, off) : 0;
  R.setClearColor(0, 1); drawShadow(0, cam, fwd); if (frameN % 3 === 0 || !wantAll) drawShadow(1, cam, fwd);
  R.setRenderTarget(RT.scene); R.clear(); R.render(City.on ? City.scene : scene, cam); if (window.HL_TEST) highline.tri = R.info.render.triangles + '/' + R.info.render.calls;
  pass(post_.mist, RT.mist0); pass(on('mblur', { uT: RT.mist0.texture, uPx: [1 / RT.mist.width, 1 / RT.mist.height] }), RT.mist); pass(on('comp', { uScene: RT.scene.texture, uMistT: RT.mist.texture, uLow: [RT.mist.width, RT.mist.height] }), RT.comp);
  { const t = RT.ta; RT.ta = RT.tb; RT.tb = t; pass(on('taa', { uT: RT.comp.texture, uH: RT.tb.texture, uPx: [1 / RW, 1 / RH], uOn: first ? 0 : 1 }), RT.ta); } const lit = RT.ta; // steadies distant detail over several frames
  const dofOn = opt.dof && opt.dofA > .02; if (dofOn) { pass(on('coc', { uT: lit.texture, uPx: [1 / RW, 1 / RH], uNearB: 1, uFarB: 0 }), RT.coc); pass(on('dof', { uT: RT.coc.texture, uPx: [1 / RT.coc.width, 1 / RT.coc.height], uMaxR: RH / 72 * opt.dofA, uTaps: Q.taps }), RT.dof); }
  pass(on('mb', { uT: lit.texture, uB: RT.dof.texture, uDof: dofOn ? 1 : 0, uMB: opt.mb ? 1 : 0, uShut: clamp(.011 / Math.max(dt, .004), .1, 1.6), uPx: [1 / RW, 1 / RH] }), RT.mb);
  if (dofOn) { motes.m.material.uniforms.uPx.value.set(1 / RW, 1 / RH); R.render(motes, cam); }
  let src = RT.mb; if (opt.bloom) { for (let i = 0; i < 6; i++) { pass(on('down', { uT: src.texture, uPx: [1 / src.width, 1 / src.height], uFirst: i ? 0 : 1 }), RT['d' + i]); src = RT['d' + i]; } for (let i = 4; i >= 0; i--) { pass(on('up', { uT: src.texture, uB: RT['d' + i].texture, uPx: [1 / src.width, 1 / src.height] }), RT['u' + i]); src = RT['u' + i]; } }
  const ray = opt.rays && front ? 1 - ss(1., 2.2, off) : 0; pass(on('shaft', { uT: lit.texture }), RT.shaft);
  const el = Math.asin(sd.y) * 57.3; U.uExp.value = (1 + .85 * shade0) * opt.exp * mix(mix(3.7, 1.08, ss(-9, -1, el)), .76, ss(6, 26, el)); 
  pass(on('fin', { uT: RT.mb.texture, uB: RT.u0.texture, uR: RT.shaft.texture, uBloom: opt.bloom ? .085 : 0, uShaft: ray * .42, uSat: 1.14 }), RT.fin); fade += (fadeT - fade) * Math.min(1, dt * (warp ? 11 : 3.2)); pass(on('fxaa', { uT: view(dt).texture, uPx: [1 / RW, 1 / RH], uGrain: opt.grain && !modeWas ? .035 : 0, uFade: fade }), null); frameN++;
}

/* ---------- sound: engine, tyres, air, water, birds and an optional slow pad ---------- */
let au, mine = null; function sound() {
  if (au) { au.c.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = new C(), out = c.createGain(); out.gain.value = 0; out.connect(c.destination); const nb = c.createBuffer(2, c.sampleRate * 4, c.sampleRate); for (let k = 0; k < 2; k++) { const d = nb.getChannelData(k); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .96 + (Math.random() * 2 - 1) * .25; d[i] = b; } }
  const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; }, ns = (type, f, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const F = c.createBiquadFilter(), g = gain(0, out); F.type = type; F.frequency.value = f; F.Q.value = q; s.connect(F).connect(g); s.start(0, Math.random() * 3); return { F, g: g.gain }; };
  const ir = c.createBuffer(2, c.sampleRate * 3, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); } const rv = c.createConvolver(); rv.buffer = ir; rv.connect(gain(.5, out)); const mus = gain(0, rv); mus.connect(out);
  const eng = gain(0, out), low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 3000; low.connect(eng); const echo = gain(.05, rv); low.connect(echo);
  const play = (data, sr) => { const b = c.createBuffer(1, data.length, sr); b.copyToChannel(data, 0); const s = c.createBufferSource(), g = gain(0, low); s.buffer = b; s.loop = true; s.connect(g); s.start(0, Math.random() * b.duration); return { s, g: g.gain, r: s.playbackRate }; };
  au = { c, bus: out, out: out.gain, eng: eng.gain, echo: echo.gain, low, play, bank: RPMS.map(r => ({ rpm: r, on: play(exhaustLoop(r, 1, c.sampleRate), c.sampleRate), off: play(exhaustLoop(r, 0, c.sampleRate), c.sampleRate) })), wind: ns('bandpass', 380, .5), air: ns('bandpass', 700, .35), dirt: ns('bandpass', 1500, .5), rum: ns('lowpass', 130, .5), sea: ns('lowpass', 620, .3), riv: ns('bandpass', 950, .35), whine: (() => { const o = c.createOscillator(), g = gain(0, out); o.type = 'triangle'; o.connect(g); o.start(); return { f: o.frequency, g: g.gain }; })(), nb, mus, rv, next: c.currentTime + 1, beat: 0 }; score(gain); loadMine(); voices();
}
async function loadMine(buf) { // the rider's own recording, kept in this browser only
  try { buf ||= await box.do('readonly', o => o.get('exhaust')); if (!buf || !au) return false; const q = steadyLoop(await au.c.decodeAudioData(buf.slice(0))); if (!q) return false; dropMine(); mine = { ...au.play(q.data, q.sr), rpm: q.rpm }; mineUI(); return true; } catch { return false; }
}
function dropMine() { if (mine) { mine.s.stop(); mine = null; } mineUI(); }
const mineUI = () => { $('mineOff').hidden = $('pitchRow').hidden = !mine; $('mineMsg').textContent = mine ? `Playing your recording. It measured about ${Math.round(mine.rpm / 50) * 50} rpm; use Pitch if it sounds high or low.` : 'A few seconds of your own TW200 holding a steady rev works best. It stays in this browser.'; };

/* a low, uneasy drone with a grinding half-step in it, a high tremble, and a pulse that tracks your heart */
function score(gain) { const c = au.c, f = c.createBiquadFilter(), g = gain(0, au.mus), hi = gain(0, au.mus), tr = c.createGain(), l = c.createOscillator(), lg = c.createGain(); f.type = 'lowpass'; f.Q.value = 3; f.connect(g); for (const [h, v] of [[36.7, .5], [36.9, .5], [73.4, .28], [77.8, .22], [110.4, .16], [116.5, .13]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(gain(v, f)); o.start(); } l.frequency.value = 7.3; lg.gain.value = .5; tr.gain.value = .5; l.connect(lg).connect(tr.gain); l.start(); tr.connect(hi); for (const h of [622, 659, 1245]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = h; o.connect(tr); o.start(); } au.dr = { f: f.frequency, g: g.gain, hi: hi.gain }; }
const V = {}; async function voices() { // recorded voices and the recorded TW200
  for (const k in AUDIO) try { V[k] = await au.c.decodeAudioData(Uint8Array.from(atob(AUDIO[k]), x => x.charCodeAt(0)).buffer); } catch { } if (V.tw200) { const c = au.c, bank = []; for (const [rpm, on, at, dur] of TWLOOPS) { const s = c.createBufferSource(), g = c.createGain(); g.gain.value = 0; s.buffer = V.tw200; s.loop = true; s.loopStart = at; s.loopEnd = at + dur; s.connect(g).connect(au.low); s.start(0, at + Math.random() * dur); let b = bank.find(q => q.rpm === rpm); if (!b) bank.push(b = { rpm }); b[on ? 'on' : 'off'] = { g: g.gain, r: s.playbackRate }; } au.tw = bank; } if (V.breath) { const c = au.c, s = c.createBufferSource(), g = c.createGain(); g.gain.value = 0; s.buffer = V.breath; s.loop = true; s.loopStart = .1; s.loopEnd = V.breath.duration - .15; s.connect(g).connect(c.destination); s.start(); au.breath = { g: g.gain, r: s.playbackRate }; } }
let lastV = '', crying = null; const speak = (names, vol, echo = .5) => { if (!au || !sndOn || !started || !opt.voice) return; const o = names.filter(n => V[n] && n !== lastV), n = o[Math.random() * o.length | 0]; if (!n) return; lastV = n; const c = au.c, s = c.createBufferSource(), g = c.createGain(), e = c.createGain(); s.buffer = V[n]; s.playbackRate.value = .94 + Math.random() * .1; g.gain.value = vol * opt.vol; e.gain.value = echo; s.connect(g); g.connect(c.destination); g.connect(e).connect(au.rv); s.start(); return g; };
const hush = () => { crying?.gain.setTargetAtTime(0, au.c.currentTime, .035); crying = null; };
function heart(v) { if (!au || !sndOn || !started) return; const c = au.c; for (const [d, k] of [[0, 1], [.17, .7]]) { const t = c.currentTime + d, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(74, t); o.frequency.exponentialRampToValueAtTime(36, t + .11); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * k * opt.vol, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .17); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .2); } }
function thunder(v) { if (!au || !sndOn) return; const c = au.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = au.nb; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(900 * v + 160, t); f.frequency.exponentialRampToValueAtTime(70, t + 3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(2.4 * v, t + .06); g.gain.linearRampToValueAtTime(.7 * v, t + .4); g.gain.linearRampToValueAtTime(1.5 * v, t + .8); g.gain.exponentialRampToValueAtTime(.001, t + 5.5); s.connect(f).connect(g).connect(au.out.value !== undefined ? au.bus : c.destination); s.start(t, Math.random() * 3); s.stop(t + 5.6); }
function hear(dt, z, el) {
  if (!au) return; const c = au.c, t = c.currentTime, r = ride, set = (p, v, k = .3) => p.setTargetAtTime(v, t, k), town_ = City.on, key = town_ ? 'city' : W.BIOMES[z.b].key, gu = .5 + .5 * W.n2(U.uTime.value * .21, 41), v = r.v / 28, live = sndOn && started && !r.dead ? 1 : 0; set(au.out, live * opt.vol, .15);
  const n = clamp(r.rpm, 1150, 9700), ld = clamp(r.load * 1.15, 0, 1); set(au.eng, opt.eng * (.42 + .40 * ld + .22 * n / 9000), .04); set(au.low.frequency, (au.tw && !mine ? 5200 + 7000 * ld : 1300 + 2600 * ld) + n * .35, .05); set(au.echo, .05 + (town_ ? .10 + .42 * (r.under || 0) : .22 * W.gate(-r.z)), .3);
  /* recorded TW200, blended between neighbouring rev levels and between throttle on and off; the computed engine only stands in until it has loaded */
  const blend = (bank, amt, off) => { let i = 0; while (i < bank.length - 2 && bank[i + 1].rpm < n) i++; const f = clamp((n - bank[i].rpm) / (bank[i + 1].rpm - bank[i].rpm), 0, 1); bank.forEach((b, j) => { const w = amt * (j === i ? Math.cos(f * 1.5708) : j === i + 1 ? Math.sin(f * 1.5708) : 0); set(b.on.g, w * Math.sqrt(ld), .035); set(b.off.g, w * Math.sqrt(1 - ld) * off, .035); set(b.on.r, n / b.rpm, .02); set(b.off.r, n / b.rpm, .02); }); };
  blend(au.bank, mine || au.tw ? 0 : 1, .8); if (au.tw) blend(au.tw, mine ? 0 : 1.3, .72); if (mine) { set(mine.g, .55 + .5 * ld, .04); set(mine.r, clamp(n / mine.rpm * opt.pitch, .2, 5), .02); }
  const down = r.air > .05 || r.fall ? 0 : 1, br = town_ ? null : W.bridgeAt(-r.z), snow = !town_ && W.BIOMES[z.b].snow > .9; set(au.dirt.g, down * (br ? .05 : snow ? .10 : town_ && !r.on2 ? .07 : .24) * Math.min(1, v * 2.2) * (1 + r.slip * 3 + r.brk) + r.scrape * .4, .06); set(au.dirt.F.frequency, 900 + 1500 * v, .1); set(au.rum.g, down * Math.min(1.6, v * 1.4 + (br ? 1.3 * Math.min(1, v * 4) : 0) + r.bump * .7), .05); set(au.air.g, (r.fall ? .5 + r.fall * .3 : 0) + .75 * v * v * (.8 + .4 * gu), .15); set(au.air.F.frequency, 420 + 900 * v, .2); set(au.whine.g, r.gear ? .012 * Math.min(1, v * 3) * (.4 + ld) : 0, .1); set(au.whine.f, 30 + r.v * 31, .03);
  set(au.wind.g, .07 + .12 * U.uWind.value * gu + 1.1 * Math.abs(gust.a) + (r.fall ? .5 : 0), .12); set(au.wind.F.frequency, 260 + 420 * gu); set(au.sea.g, key === 'coast' ? .20 + .20 * Math.sin(U.uTime.value * .55) : town_ ? .13 + .04 * gu : 0, 1.2); set(au.riv.g, town_ ? .55 * (r.wet || 0) * Math.min(1, v * 2.4) : key === 'fjord' ? .14 : key === 'gorge' ? .05 : 0, town_ ? .06 : 1.5); set(au.mus.gain, opt.score ? .8 : 0, 1); set(au.dr.f, 90 + 620 * stress * stress + 60 * U.uBeat.value, .15); set(au.dr.g, .035 + .11 * stress, .4); set(au.dr.hi, .010 * Math.max(0, stress - .35), .4); if (au.breath) { set(au.breath.g, live && opt.voice ? opt.vol * .5 * Math.max(0, stress - .28) * (r.fall ? 0 : 1) : 0, .25); set(au.breath.r, .92 + .22 * stress, .3); }
  if (r.land) { thud(r.land); r.land = 0; } if (r.thump) { thud(r.thump * 1.3); knock('bandpass', 420, 2, 1.6 * r.thump * opt.vol, .16); knock('highpass', 2400, 1, .5 * r.thump * opt.vol, .3); r.thump = 0; }
}
const knock = (type, fr, q, v, len) => { if (!au || !sndOn || !started) return; const c = au.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = au.nb; f.type = type; f.frequency.value = fr; f.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(f).connect(g); g.connect(c.destination); s.start(t, Math.random() * 3, len + .05); };
const clunk = () => { knock('bandpass', 1900, 5, .55 * opt.vol, .035); knock('bandpass', 240, 4, 1.3 * opt.vol, .08); }, thud = v => { knock('lowpass', 95, 2, 3 * v * opt.vol, .22); knock('bandpass', 700, 2, .8 * v * opt.vol, .06); };

/* ---------- loop ---------- */
let started = false, sndOn = true, last = 0, ready = false, jump = null, slow = 0, acc = 0, nF = 0, good = 0, bad = 0, ceil_ = 1.35, near = false, auto = false, hud = '', stress = 0, warp = null, backTo = 30, gaspAt = 0, lastFall = 0, deadT = 0, beatAt = 0, boltAt = 14, near1 = 9; const gust = { t: 6, a: 0, d: 1, n: 0, on: 0 };
const log = Object.assign({ miles: 0, falls: 0, jump: 0 }, (() => { try { return JSON.parse(localStorage.getItem('ridgerider-log')) || {}; } catch { return {}; } })()); for (const k of ['miles', 'falls', 'jump']) if (!Number.isFinite(log[k])) log[k] = 0; let logged = 0; const keep = () => { try { localStorage.setItem('ridgerider-log', JSON.stringify(log)); } catch { } }; ride.odo = log.miles; addEventListener('pagehide', keep);
const inp = { thr: 0, brk: 0, steer: 0 }, keys = {}, pad = { thr: 0, steer: 0, id: null }, GN = ['N', '1st', '2nd', '3rd', '4th', '5th'];
const bike = buildBike();
/*CITY*/
function controls(dt) {
  const ax = (v, d = .12) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d); let thr = keys.w || keys.arrowup ? 1 : 0, brk = keys.s || keys.arrowdown || keys[' '] ? 1 : 0, st = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
  if (thr) thr = Math.min(1, (inp.kt = (inp.kt || .15) + dt * .9)); else inp.kt = 0; thr = Math.max(thr, pad.thr); brk = Math.max(brk, -pad.thr); inp.ks = (inp.ks || 0) + clamp(st - (inp.ks || 0), -dt * 3.2, dt * 3.2); let steer = Math.abs(pad.steer) > .01 ? pad.steer : inp.ks;
  let gp = null; try { gp = [...navigator.getGamepads()].find(g => g?.connected); } catch { } if (gp) { const b = i => gp.buttons[i]?.value || 0; thr = Math.max(thr, b(7)); brk = Math.max(brk, b(6)); const x = ax(gp.axes[0] || 0); if (x) steer = x * Math.abs(x) * .5 + x * .5; const lx = ax(gp.axes[2] || 0), ly = ax(gp.axes[3] || 0); if (lx || ly) turn(lx, ly, dt * 2.6); inp.gb ||= {}; const hit = (i, f) => { const p = b(i) > .5; if (p && !inp.gb[i]) f(); inp.gb[i] = p; }; hit(5, () => shift(1)); hit(4, () => shift(-1)); hit(3, act.auto); hit(2, act.view); hit(8, act.next); if (!started && b(0) > .5) $('go').click(); }
  if (auto && (thr > .1 || brk > .1 || Math.abs(steer) > .25)) act.auto(); inp.thr = clamp(thr, 0, 1); inp.brk = clamp(brk, 0, 1); inp.steer = clamp(steer, -1, 1);
}
function onCrash() { if (!started) return; log.falls++; keep(); hush(); if (ride.tree) speak(['gasp1', 'gasp2'], 1); else crying = speak(['scream1', 'scream2', 'scream3', 'scream4'], 1.15, .8); stress = 1; }
function onJump(d, t) { if (!started || auto) return; const ft = Math.round(d * 3.281), best = ft > log.jump; if (best) { log.jump = ft; keep(); } if (best || ft >= 14) say(`${ft} foot jump`, best ? 'Your longest yet' : `Best ${log.jump} feet, ${t.toFixed(1)} seconds in the air`, 1900); }
function trees(dt) { // solid trunks: the near ones are measured every frame
  const r = ride; near1 = 9; if (r.fall) return; for (const t of tiles.values()) if (t.trees && t.grp.visible) { const a = t.trees; for (let i = 0; i < a.length; i += 3) { const dx = r.x - a[i], dz = r.z - a[i + 1], d = Math.hypot(dx, dz) - a[i + 2]; if (d < near1) near1 = d; if (d < .30) { if (started && !auto && opt.assist === 'none' && r.v > 2.2) { const l = Math.hypot(dx, dz) || 1; impact(dx / l, dz / l, 'You hit a tree', 'pole'); return; } const k = (.30 - d) / (Math.hypot(dx, dz) || 1); r.x += dx * k; r.v *= Math.exp(-dt * 5); r.scrape = .7; } } }
}
function nerves(dt, S) { // how scared the rider should be, and what that does
  const r = ride, q = W.row(S), br = W.bridgeAt(S), on = br && S > br.s0 && S < br.s1, wide = on ? (br.type === 3 ? .44 : 1.12) : 0, wl = wide || q.hw + q.deck * 2.4, wr = wide || q.hw, exp = (d, h) => on ? 1 : ss(-1, -4, h[3]) * (.45 + .55 * ss(-12, -60, h[6])), L = exp(-1, q.L.h) * (1 - clamp((r.e + wl) / wl, 0, 1)), R = exp(1, q.R.h) * (1 - clamp((wr - r.e) / wr, 0, 1)), side = L > R ? -1 : 1, edge = Math.max(L, R), go = ss(1.5, 11, r.v), sl = Math.sin(r.yaw - pathYaw(S)) * r.v * side, tree = ss(1.3, .35, near1) * go;
  const want = r.fall ? 1 : clamp(.16 + .62 * edge * (.35 + .65 * go) + .30 * ss(7, 21, r.v) + .55 * tree + (on ? .22 : 0) + .5 * Math.abs(gust.a) + (r.air > .1 ? .3 : 0), 0, 1) * (started && !auto ? 1 : .25); stress += (want * opt.stress - stress) * Math.min(1, dt * (want * opt.stress > stress ? 3.2 : .55));
  if (started && !auto && !r.fall && U.uTime.value > gaspAt && (edge > .66 && sl > .22 && r.v > 1.5 || tree > .75)) { gaspAt = U.uTime.value + 4 + Math.random() * 3; speak(['gasp1', 'gasp2', 'gasp3', 'gasp4'], .95, .15); }
  if (started && edge > .72 && !on && r.v > 1 && !r.fall && Math.random() < dt * 9) knock('bandpass', 700 + Math.random() * 2600, 5, (.12 + Math.random() * .4) * opt.vol, .05); // stones going over
  if (on && started && Math.random() < dt * r.v * .28) knock('bandpass', 170 + Math.random() * 260, 9, .9 * opt.vol, .14); // boards complaining
  if (U.uTime.value > beatAt) { beatAt = U.uTime.value + 60 / (68 + 98 * stress); U.uBeat.value = 1; if (stress > .22 && !r.dead) heart(1.5 * (stress - .12)); } U.uBeat.value *= Math.exp(-dt * 6.5); U.uStress.value += ((calm ? stress * .5 : stress) - U.uStress.value) * Math.min(1, dt * .7);
  gust.t -= dt; if (gust.t < 0) { if (gust.on) { gust.on = 0; gust.t = 7 + Math.random() * 12; } else { gust.on = 1; gust.t = 1.1 + Math.random() * 1.1; gust.d = q.L.h[3] < -1 && (q.R.h[3] > -1 || Math.random() < .5) ? -1 : 1; gust.n = .55 + Math.random() * .45 + Math.min(.4, r.trip * .05); } } const blow = gust.on && started && !auto && !q.woods && opt.assist !== 'full' ? gust.n * opt.stress * (gust.t < .35 ? gust.t / .35 : 1) : 0; gust.a += (blow * gust.d - gust.a) * Math.min(1, dt * 2.6); if (!r.fall && !r.air && r.v > 2) { r.x += gust.a * dt * .55; r.yaw += gust.a * dt * .10; }
  boltAt -= dt * opt.stress; if (boltAt < 0) { boltAt = 16 + Math.random() * 30; const far = .7 + Math.random() * 2; if (started) setTimeout(() => thunder(1.15 - far * .3), far * 1000); }
}
function turnoffs(S) { // forks into the deep woods and back out again
  const r = ride; if (S < -W.SPAN) { const z = W.zoneAt(S); pre = S > z.end - 260 ? backTo : null; if ((S > z.end || S < z.start - 45) && !warp && !r.fall) warp = { s: backTo }; return; }
  const z = W.zoneAt(S), f = z.fork; pre = null; if (!f) return; const w = W.woodsZone(-W.SPAN * (f.k + 1) - 10); if (S > f.s - 170 && S < f.s + 90 && !(f.id % 2)) pre = w.start; if (started && S > f.s - 62 && S < f.s - 40 && z.told !== 1) { z.told = 1; say('Turn-off ahead', `${f.id % 2 ? 'City streets' : 'Deep woods singletrack'}, on the ${f.side < 0 ? 'left' : 'right'}`); }
  if (S > f.s + 49 && r.e * f.side > 6 && !warp && !r.fall) { backTo = f.back; warp = f.id % 2 ? { city: 1 } : { s: w.start }; }
}
function world(dt) {
  U.uTime.value += dt; U.uTime2.value = (U.uTime2.value + dt * 7.13) % 61; if (opt.flow && started) tod = (tod + dt / DAY) % 1; controls(dt); if (City.on) return town(dt); let S = -ride.z;
  const paused = started && !$('panel').hidden; if (paused) { inp.thr = 0; ride.load *= .9; ride.rpm += (TW.idle - ride.rpm) * .05; } // settings pause the ride
  if (near && !paused && dt > .002) { const set = { auto: auto || !started, manual: opt.gears === 'manual' && started && !auto, cruise: started ? opt.cruise / 2.23694 : 4.5, help: opt.assist === 'full' ? 1 : opt.assist === 'some' ? .5 : 0 }, n = Math.max(1, Math.round(dt * 120)), t0 = ride.trip; for (let i = 0; i < n; i++) rideStep(dt / n, inp, set); trees(dt); if (started) { log.miles += ride.trip - t0; logged += ride.trip - t0; if (logged > .05) { logged = 0; keep(); } } else ride.trip = 0; if (!Number.isFinite(ride.x + ride.y + ride.z + ride.v)) { placeRider(30); ride.trip = 0; ride.rpm = TW.idle; } if (!Number.isFinite(log.miles)) log.miles = 0; ride.odo = log.miles; S = -ride.z;
    if (ride.dead) { if (!deadT) { hush(); fade = 0; fadeT = 0; deadT = 2.3; stress = 1; const ft = Math.max(0, Math.round((ride.y0 - ride.y) * 3.281)), run = ride.trip - lastFall; lastFall = ride.trip; say(ride.why || (ride.tree ? 'You hit a tree' : `You fell ${ft} feet`), `Fall ${log.falls}, ${run < .1 ? Math.round(run * 5280) + ' feet' : run.toFixed(1) + ' miles'} since the last one`, 3000); } deadT -= dt; if (deadT <= 0) { const hd = heading, at = Math.max(S < -W.SPAN ? W.zoneAt(S).start : -W.SPAN + 500, S - 9 * hd), ba = W.bridgeAt(at); placeRider(ba ? hd > 0 ? ba.s0 - 6 : ba.s1 + 6 : at); if (hd < 0) ride.yaw += Math.PI; head.gy = null; prevOk = false; deadT = 0; stress = .5; } } }
  turnoffs(S); const st = stream(S); near = near ? st.cover : st.near; carpentry(S); const el0 = sky().el, md = mood(S, el0); if (!paused) nerves(dt, S); const dark = 1 - ss(-3, 7, el0), wd = W.BIOMES[md.z.b].woods ? .5 : 0; U.uHead.value.w = .10 + Math.max(dark, wd) * 2.6; bike.glow.value = Math.max(dark, wd); bike.update(U.uTime.value); shoot(dt); hear(dt, md.z, el0);
  const B = birds.attributes.iB, t = U.uTime.value; for (let i = 0; i < 11; i++) { const g = i < 7 ? 0 : 1, a = t * (g ? .07 : .10) + g * 2.4 + i * .13, r = 55 + g * 60; B.setXYZW(i, W.X(S + 95) + Math.sin(a) * r + Math.sin(i * 7.7) * 7 - 14, W.Y(S) + 13 + g * 16 + Math.sin(a * 1.7 + i) * 5, -(S + 105) + Math.cos(a) * r + Math.cos(i * 4.1) * 6, i * .37); } B.needsUpdate = true;
  if (md.z.i !== lastZone && started && near && !deadT && !warp) { lastZone = md.z.i; say(W.BIOMES[md.z.b].name, ride.trip < .04 ? 'One wrong move and you are over the edge' : ride.trip.toFixed(1) + ' miles this ride'); }
  tail();
}
function town(dt) { // the same loop, for the city
  const r = ride, paused = started && !$('panel').hidden; if (paused) { inp.thr = 0; r.load *= .9; r.rpm += (TW.idle - r.rpm) * .05; }
  if (near && !paused && dt > .002) { const set = { auto: auto || !started, manual: opt.gears === 'manual' && !auto, cruise: opt.cruise / 2.23694, help: opt.assist === 'full' ? 1 : opt.assist === 'some' ? .5 : 0 }, n = Math.max(1, Math.round(dt * 120)), t0 = r.trip; if (!City.still) City.traffic(dt); else City.cars.length = 0; for (let i = 0; i < n; i++) City.step(dt / n, inp, set); log.miles += r.trip - t0; logged += r.trip - t0; if (logged > .05) { logged = 0; keep(); } if (!Number.isFinite(r.x + r.y + r.z + r.v)) { City.seat(-City.P / 2, 2.6, Math.PI / 2); r.trip = t0 || 0; log.miles = log.miles || 0; } r.odo = log.miles;
    if (r.dead) { if (!deadT) { hush(); fade = 0; fadeT = 0; deadT = 2.3; stress = 1; const run = r.trip - lastFall; lastFall = r.trip; say(r.why || 'You went down', `Fall ${log.falls}, ${run < .1 ? Math.round(run * 5280) + ' feet' : run.toFixed(1) + ' miles'} since the last one`, 3000); } deadT -= dt; if (deadT <= 0) { City.seat(...City.lane(r.x, r.z, r.yaw, 14)); head.gy = null; prevOk = false; deadT = 0; stress = .5; } } }
  const st = City.stream(r.x, r.z); near = near ? st.cover : st.near; const el = sky().el; City.mood(el); if (!paused) City.nerves(dt); const dark = 1 - ss(-3, 7, el); U.uHead.value.w = .10 + dark * 1.7; bike.glow.value = dark; bike.update(U.uTime.value); shoot(dt); hear(dt, null, el); if (near || !started) { City.dress(paused ? .0001 : dt); if (!paused) City.splashes(dt); }
  const B = birds.attributes.iB, t = U.uTime.value; for (let i = 0; i < 11; i++) { const a = t * .09 + i * .16 + (i > 6 ? 2.5 : 0); B.setXYZW(i, r.x + Math.sin(a) * 40 + Math.sin(i * 7.7) * 5, r.y + 26 + Math.sin(a * 1.7 + i) * 4, r.z - 50 + Math.cos(a) * 40 + Math.cos(i * 4.1) * 5, i * .37); } B.needsUpdate = true; tail(); }
function goCity() { if (warp || jump || ride.fall) return; if (City.on) { warp = { s: backTo }; } else { backTo = -ride.z < -W.SPAN ? backTo : Math.max(20, -ride.z); warp = { city: 1 }; } fadeT = 0; }
const cityUI = () => { $('cityL').textContent = City.on ? 'Go to the mountains' : 'Go to the city'; };
function tail() {
  const h = Math.round(ride.v * 2.23694) + ' mph  ' + GN[ride.gear], l = log.miles.toFixed(1) + ' mi ridden   ' + log.falls + (log.falls === 1 ? ' fall' : ' falls'); if (h + l !== hud) { hud = h + l; $('hudA').textContent = h; $('hudB').textContent = l; } $('thrF').style.transform = `scaleY(${ride.thr.toFixed(2)})`; $('brkF').style.transform = `scaleY(${ride.brk.toFixed(2)})`;
  if (warp && fade < .05 && warp.city) { warp = null; near = false; prevOk = false; head.gy = null; lastFall = ride.trip; City.enter(); City.seat(24, City.P + 2.6, Math.PI / 2, 5); cityUI(); say('The city', 'Curbs, stairs, ramps and traffic that will not wait'); }
  if (warp && fade < .05) { const s = warp.s; warp = null; if (City.on) { City.leave(); cityUI(); lastZone = -99; } Object.assign(ride, { x: W.X(s), z: -s, yaw: pathYaw(s), k: 0, lean: 0, y: W.Y(s), vy: 0, g0: undefined, v: Math.min(ride.v, 9) }); head.gy = null; prevOk = false; near = false; pathS = 1e9; }
  if (jump && fade < .02) { if (jump.town) { const k = City.P, a = Math.round(ride.x / k) + 4 + (Math.random() * 3 | 0), b = Math.round(ride.z / k) + (Math.random() * 7 | 0) - 3; City.cars.length = 0; City.seat(a * k + 24, b * k + 2.6, Math.PI / 2, 4); } else placeRider(jump.s); head.gy = null; jump = null; prevOk = false; near = false; } if (warp) fadeT = 0; else if (!jump && !deadT) fadeT = near ? 1 : 0;
}
function say(a, b, ms = 5500) { const e = $('title'), q = document.createElement('small'); e.textContent = a; q.textContent = b; e.append(q); e.classList.add('on'); clearTimeout(e.t); e.t = setTimeout(() => e.classList.remove('on'), ms); }
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000, dt = clamp(raw, .003, .05); last = now; resize(); world(dt); if (near && !ready) { ready = true; const b = $('go'); b.disabled = $('goC').disabled = false; b.textContent = 'Ride the mountains'; $('goC').hidden = false; } if (near || fade > .01) render(dt);
  if (raw < .5 && ready) { acc += raw; if (++nF >= 45) { const ms = acc / nF * 1000; acc = nF = 0; if (opt.qual === 'auto') { // find a resolution this device holds, then stay there: hopping up and down reads as flicker
    if (ms > 23) { good = 0; if (++bad >= 2) { bad = 0; ceil_ = Math.max(.6, dyn * .92); dyn = Math.max(.6, dyn * .85); if (dyn <= .601 && ++slow > 2 && level !== 'low') { setQ(level === 'high' ? 'med' : 'low'); dyn = ceil_ = 1; slow = 0; } } } else { bad = 0; if (ms < 17.8 && ++good >= 6 && dyn * 1.09 <= ceil_) { good = 0; dyn *= 1.09; } } } else dyn = 1; } }
}
function setQ(l) { const q = Q.q; level = l; Q = PRE[l]; shadowMaps(); resize(true); if (q !== Q.q) { boot(); near = false; fadeT = 0; } }

/* ---------- controls ---------- */
let idleT; const wake = () => { document.body.classList.remove('quiet'); clearTimeout(idleT); idleT = setTimeout(() => { if (started && $('panel').hidden) document.body.classList.add('quiet'); }, 3200); };
const full = async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch { } };
const act = {
  view() { const k = Object.keys(VIEWS); opt.view = k[(k.indexOf(opt.view) + 1) % k.length]; $('oView').value = opt.view; save(); say($('oView').selectedOptions[0].textContent, 'View mode', 1800); },
  auto() { auto = !auto; $('bAuto').setAttribute('aria-pressed', auto); }, city: goCity, next() { if (!jump && !warp && !ride.fall && City.on) { jump = { town: 1 }; fadeT = 0; } else if (!jump && !warp && !ride.fall) { jump = { s: -ride.z < -W.SPAN ? backTo : W.zoneAt(-ride.z).s1 + 10 }; W.zoneAt(jump.s + 900); fadeT = 0; } },
  sun() { const a = [.085, .775]; tod = a.find(x => x > tod + .02) ?? a[0]; }, snd() { sndOn = !sndOn; $('bSnd').setAttribute('aria-pressed', sndOn); }, set() { const p = $('panel'); p.hidden = !p.hidden; $('bSet').setAttribute('aria-expanded', !p.hidden); if (!p.hidden) { document.exitPointerLock?.(); $('oTime').value = tod; } wake(); }, full };
for (const [b, f] of [['bAuto', 'auto'], ['bNext', 'next'], ['bCity', 'city'], ['bSun', 'sun'], ['bSnd', 'snd'], ['bFull', 'full'], ['bSet', 'set'], ['bBack', 'set']]) $(b).onclick = e => { e.currentTarget.blur(); act[f](); if (/auto|next|city|sun|full/.test(f) && !$('panel').hidden) act.set(); wake(); };
const gearsUI = () => document.body.classList.toggle('manual', opt.gears === 'manual'), touchy = () => document.body.classList.add('touch'); if (touch) touchy(); addEventListener('touchstart', touchy, { once: true, passive: true });
$('goC').onclick = () => { $('go').click(); goCity(); };
$('go').onclick = () => { if (started) return; started = true; document.body.classList.add('on'); $('start').classList.add('off'); $('bSet').hidden = false; $('go').blur(); sound(); if (!document.fullscreenElement) full(); wake(); };
const bind = (id, k, f) => { const e = $(id), c = e.type === 'checkbox'; c ? e.checked = opt[k] : e.value = opt[k]; e.oninput = () => { opt[k] = c ? e.checked : e.type === 'range' ? +e.value : e.value; save(); f?.(); }; };
bind('oFlow', 'flow'); bind('oInv', 'inv'); bind('oCruise', 'cruise'); bind('oHelp', 'assist'); bind('oGears', 'gears', gearsUI); bind('oEng', 'eng'); bind('oPitch', 'pitch'); bind('oExp', 'exp'); bind('oVol', 'vol'); bind('oBloom', 'bloom'); bind('oDof', 'dof'); bind('oMb', 'mb'); bind('oRays', 'rays'); bind('oGrain', 'grain'); bind('oMusic', 'score'); bind('oStress', 'stress'); bind('oView', 'view'); bind('oDeath', 'fallGhost'); bind('oVoice', 'voice'); bind('oQual', 'qual', () => { dyn = 1; slow = 0; ceil_ = 1.35; setQ(opt.qual === 'auto' ? (touch ? 'med' : 'high') : opt.qual); }); $('oTime').oninput = e => tod = +e.target.value; gearsUI();
$('oNew').onclick = () => { if (City.on) { City.leave(); cityUI(); } seed = (Math.random() * 1e6) | 0; lastZone = -99; fade = 0; near = false; warp = null; pre = null; deadT = 0; pathS = 1e9; boot(); placeRider(30); head.gy = null; act.set(); };
{ let sure = 0; $('oZero').onclick = e => { if (!sure) { sure = 1; e.target.textContent = 'Tap again to erase miles and falls'; setTimeout(() => { sure = 0; e.target.textContent = 'Reset miles and falls'; }, 3500); return; } log.miles = log.falls = log.jump = 0; keep(); lastFall = ride.trip; sure = 0; e.target.textContent = 'Reset miles and falls'; }; }
$('mineOn').onclick = () => $('mineF').click(); $('mineF').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('mineMsg').textContent = 'Listening to your recording'; sound(); const b = await f.arrayBuffer(); if (await loadMine(b)) { try { await box.do('readwrite', o => o.put(b, 'exhaust')); } catch { } } else $('mineMsg').textContent = 'I could not find a steady engine note in that file. Try a few seconds held at one rev.'; }; $('mineOff').onclick = async () => { dropMine(); try { await box.do('readwrite', o => o.delete('exhaust')); } catch { } };
const drive = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']);
addEventListener('keydown', e => { if (!started || /INPUT|SELECT/.test(e.target.tagName) && e.key !== 'Escape') return; const k = e.key.toLowerCase(); if (drive.has(k)) { keys[k] = true; e.preventDefault(); if (e.target.tagName === 'BUTTON') e.target.blur(); return; } if (e.repeat) return; if (k === 'e') { shift(1); return; } if (k === 'q') { shift(-1); return; } const m = { r: 'auto', n: 'next', c: 'city', g: 'sun', m: 'snd', f: 'full', v: 'view' }[k]; if (m) act[m](); if (k === 'escape' && !document.pointerLockElement) act.set(); wake(); });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && started && $('panel').hidden) act.set(); }); // Esc frees the mouse and opens settings
let drag = null; const turn = (x, y, k) => { if (opt.inv) k = -k; look.ty = clamp(look.ty + x * k, -2.6, 2.6); look.tp = clamp(look.tp - y * k, -1.1, 1.2); look.idle = 0; };
const hold = (id, start, move, end) => { const e = $(id); let p = null; e.addEventListener('pointerdown', v => { v.preventDefault(); if (p) return; p = { id: v.pointerId, x: v.clientX, y: v.clientY }; try { e.setPointerCapture(v.pointerId); } catch { } start?.(v); }); e.addEventListener('pointermove', v => { if (p && p.id === v.pointerId) move?.(v.clientX - p.x, v.clientY - p.y); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, v => { if (p && p.id === v.pointerId) { p = null; end?.(); } }); };
hold('padT', null, (x, y) => { const v = clamp(-y / 120, -1, 1); pad.thr = Math.abs(v) < .06 ? 0 : v; }, () => pad.thr = 0); hold('padS', null, x => { const v = clamp(x / 85, -1, 1); pad.steer = v * (.45 + .55 * Math.abs(v)); $('knob').style.transform = `translateX(${v * 44}px)`; }, () => { pad.steer = 0; $('knob').style.transform = ''; }); $('gUp').onpointerdown = () => shift(1); $('gDn').onpointerdown = () => shift(-1);
canvas.addEventListener('pointerdown', e => { wake(); if (!$('panel').hidden) { act.set(); return; } drag = { x: e.clientX, y: e.clientY, id: e.pointerId, m: 0 }; try { canvas.setPointerCapture(e.pointerId); } catch { } });
addEventListener('pointermove', e => { if (document.pointerLockElement) { turn(e.movementX, e.movementY, .0022); return; } if (e.pointerType === 'mouse') wake(); if (drag && drag.id === e.pointerId) { const x = e.clientX - drag.x, y = e.clientY - drag.y; drag.m += Math.abs(x) + Math.abs(y); turn(x, y, .0042); drag.x = e.clientX; drag.y = e.clientY; } });
addEventListener('pointerup', e => { if (drag && drag.id === e.pointerId) { if (drag.m < 5 && e.pointerType === 'mouse' && started) { try { canvas.requestPointerLock()?.catch?.(() => { }); } catch { } } drag = null; } }); addEventListener('pointercancel', () => drag = null); addEventListener('contextmenu', e => { if (e.target === canvas || e.target.closest?.('.pad')) e.preventDefault(); });
/* the GitHub copy checks whether a newer version is out, past any browser cache */
if (/github\.io$/.test(location.hostname)) fetch('version.txt?' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => { const v = t.trim(); if (/^\d+\.\d+$/.test(v) && v.split('.')[0] * 1e4 + +v.split('.')[1] > VERSION.split('.')[0] * 1e4 + +VERSION.split('.')[1]) { const b = $('fresh'); b.textContent = `Version ${v} is out. Tap to load it`; b.hidden = false; b.onclick = () => location.replace(location.pathname + '?v=' + v); } }).catch(() => { });
window.claude?.hot?.snapshot?.(() => ({ seed, s: -ride.z, tod }));

shadowMaps(); boot(); placeRider(hot.s > 0 ? hot.s : 30); resize(true); mineUI();
window.highline = { buried, frame(dt) { world(dt); fade = 1; render(dt); }, goCity, resize: () => resize(true), snap() { prevOk = false; frameN = 0; fade = 1; render(1 / 60); world(1 / 60); render(1 / 60); }, dbg: () => [fade, fadeT, near, warp, started, ready, frameN], autoOn: () => act.auto(), kicks, place: placeRider, log, pad, async tick(sec, f) { for (let i = 0; i < sec * 30; i++) { const r = f?.(ride, W); if (r) return r; world(1 / 30); fade += (fadeT - fade) * Math.min(1, (warp ? 11 : 3.2) / 30); if (i % 6 === 0 || !near) await new Promise(q => setTimeout(q, near ? 4 : 40)); } }, begin() { started = true; }, turn: turnoffs, V, stress: () => stress, cam, U, W: () => W, R, ride, opt, au: () => au, mine: () => mine, zones: () => W.zones, City, async cityShot(x, z, yaw, t, o = {}) { started = true; tod = t; opt.flow = false; if (!City.on) { City.enter(); } City.seat(x, z, yaw, (o.mph || 0) / 2.237); if (o.y0) ride.y += o.y0; auto = false; for (;;) { City.stream(x, z, true); if (City.ready) break; } near = true; fade = 1; Object.assign(look, { y: o.y || 0, ty: o.y || 0, p: o.p || 0, tp: o.p || 0, idle: -9 }); head.gy = null; for (let i = 0; i < (o.n || 40); i++) { City.traffic(1 / 30); } if (o.car !== undefined) { const c = City.cars.filter(c => c.t < 60 && c.t > 25)[o.car]; City.seat(c.x - c.s * (o.gap || 9), c.z + c.c * (o.gap || 9), c.yaw, c.v); x = c.x; z = c.z; } for (let i = 0; i < (o.k || 3); i++) world(1 / 60); City.stream(x, z, true); fade = 1; prevOk = false; frameN = 0; render(1 / 60); world(1 / 60); render(1 / 60); return City.kind(Math.floor(x / 88), Math.floor(z / 88)); }, async shot(s, t, o = {}) { if (o.seed && o.seed !== seed) { seed = o.seed; boot(); } tod = t; opt.flow = false; placeRider(s); Object.assign(ride, { v: (o.mph || 0) / 2.23694, gear: o.mph ? Math.min(5, 1 + Math.ceil(o.mph / 14)) : 0, rpm: 4500, thr: o.thr || 0, brk: o.brk || 0 }); fade = 1; auto = true; opt.cruise = o.mph || 1; Object.assign(look, { y: o.y || 0, ty: o.y || 0, p: o.p || 0, tp: o.p || 0, idle: -9 }); U.uTime.value = 40; pathS = 1e9; head.gy = null; for (;;) { stream(s); if (wantAll) break; await new Promise(r => setTimeout(r, 30)); } near = true; for (let i = 0; i < (o.mph ? 70 : 25); i++) world(1 / 60); for (;;) { stream(-ride.z); if (wantAll) break; await new Promise(r => setTimeout(r, 30)); } fade = 1; prevOk = false; frameN = 0; render(1 / 60); world(1 / 60); render(1 / 60); return W.BIOMES[W.zoneAt(-ride.z).b].key; } };
if (!window.HL_TEST) requestAnimationFrame(frame);
