import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWeapons, casingGeo, MAT, applyModels } from './weapons.js?v=20';
import { createSoldier } from './soldier.js?v=20';
import { createPost } from './post.js?v=20';
import { decorate } from './decor.js?v=20';

// ================= Grundgerüst =================
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.autoClear = false;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe9cfa3, 30, 140);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 400);
let BASE_FOV = 75;
const settings = { vol: +(localStorage.getItem('wf_vol') ?? 0.8), fov: +(localStorage.getItem('wf_fov') ?? 78), quality: +(localStorage.getItem('wf_q') ?? 2), aim: localStorage.getItem('wf_aim') || 'cs2' };
BASE_FOV = settings.fov;
let CS2 = settings.aim === 'cs2';
// Spray-Muster (rad): up = Schüsse nach oben, v = Steigung je Schuss, dann seitliches Pendeln (h Weite, f Tempo)
const SPRAY = {
  // Wie in CS2: AK steigt stark (≈10 Schüsse) und zieht dann rechts→links, M4 ist ruhiger,
  // MPs steigen wenig, Pistole trifft beim Tippen, Schrot hat festen Streukegel, Scharfschütze nur mit Zielfernrohr genau
  ar:     { up: 8,  v: 0.0095, h: 0.026, f: 0.40, ph: 0.2 },   // M4A1: sanft, leicht links/rechts
  ak:     { up: 10, v: 0.0140, h: 0.045, f: 0.33, ph: 1.4 },   // AK-47: stark hoch, dann kräftig nach rechts, dann links
  smg:    { up: 7,  v: 0.0055, h: 0.020, f: 0.60, ph: 0 },     // Suomi: schnell, wenig Rückstoß
  grease: { up: 6,  v: 0.0075, h: 0.018, f: 0.50, ph: 0.6 },   // Grease Gun: langsam & stabil
  pistol: { up: 3,  v: 0.0150, h: 0.010, f: 0.80, ph: 0 },     // Pistole: spammen = ungenau
  shotgun:{ up: 1,  v: 0, h: 0, f: 1, ph: 0 },
  sniper: { up: 1,  v: 0, h: 0, f: 1, ph: 0 },
};
function applyQuality() {
  const q = settings.quality;
  // -1 = KARTOFFEL: winzige Auflösung, pixelig, keine Schatten/Effekte, kurze Sicht
  renderer.setPixelRatio(q < 0 ? 0.3 : Math.min(devicePixelRatio, q === 0 ? 1 : 1.5));
  renderer.domElement.style.imageRendering = q < 0 ? 'pixelated' : '';
  if (scene.fog && scene.fog.near !== undefined) { const F = scene.fog; if (F._n === undefined) { F._n = F.near; F._f = F.far; } F.near = q < 0 ? 15 : F._n; F.far = q < 0 ? 55 : F._f; }
  scene.traverse(o => { if (o.isMesh && o.material) [].concat(o.material).forEach(m => { if (m.userData.map === undefined) m.userData.map = m.map || null; m.map = q < 0 ? null : m.userData.map; m.flatShading = q < 0; }); if (o.isInstancedMesh) o.visible = q >= 0 || o.count < 20; });
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = q > 0; renderer.toneMappingExposure = q < 0 ? 1.15 : renderer.toneMappingExposure;
  if (typeof sun !== 'undefined') { sun.shadow.mapSize.set(q === 2 ? 2048 : 1024, q === 2 ? 2048 : 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  if (typeof post !== 'undefined' && post) { post.bloom.enabled = q === 2; post.setSize(innerWidth, innerHeight); }
}

const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 10);
vmScene.add(new THREE.HemisphereLight(0xfff3dd, 0x6b5332, 1.4));
const vmSun = new THREE.DirectionalLight(0xffe2b0, 3.2);
const vmRim = new THREE.DirectionalLight(0xbfd8ff, 1.6); vmRim.position.set(-2, 1, -1); vmScene.add(vmRim); vmSun.position.set(1, 2, 1); vmScene.add(vmSun);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = vmCam.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
});

// ---------- Himmel & Licht ----------
{
  const g = new THREE.SphereGeometry(300, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: new THREE.Vector3(0.5, 0.55, 0.3).normalize() } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vp; uniform vec3 sun;
      void main(){ float h = max(vp.y,0.);
        vec3 c = mix(vec3(0.95,0.83,0.64), vec3(0.36,0.6,0.88), pow(h,0.55));
        float s = max(dot(vp,sun),0.); c += vec3(1.,0.85,0.55)*pow(s,300.)*3. + vec3(1.,0.7,0.4)*pow(s,8.)*0.35;
        gl_FragColor = vec4(pow(c, vec3(2.2)) * 1.25, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  scene.add(new THREE.Mesh(g, m));
}
scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x8a6a3e, 1.1));
const sun = new THREE.DirectionalLight(0xffe0b0, 3.2);
sun.position.set(40, 55, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
scene.add(sun);

// ---------- Prozedurale Texturen ----------
function canvasTex(size, draw, rep = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); draw(x, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function noise(x, s, base, vari, n = 9000, r = 2) {
  x.fillStyle = base; x.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - 0.5) * vari;
    x.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 240 : 0},${v > 0 ? 220 : 0},${Math.abs(v)})`;
    x.fillRect(Math.random() * s, Math.random() * s, r * Math.random() + 1, r * Math.random() + 1);
  }
}
const sandTex = canvasTex(512, (x, s) => {
  noise(x, s, '#d8b47a', 0.12, 26000, 2);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(150,110,60,${Math.random() * 0.12})`; x.beginPath(); x.ellipse(Math.random() * s, Math.random() * s, 20 + Math.random() * 60, 10 + Math.random() * 30, Math.random() * 3, 0, 7); x.fill(); }
}, 18);
const wallTex = canvasTex(256, (x, s) => {
  noise(x, s, '#cfae80', 0.16, 9000, 3);
  for (let i = 0; i < 12; i++) { x.fillStyle = `rgba(90,60,30,${0.05 + Math.random() * 0.1})`; x.fillRect(Math.random() * s, s * 0.75 + Math.random() * s * 0.25, 40 + Math.random() * 80, s); }
  x.strokeStyle = 'rgba(80,55,30,.25)'; x.lineWidth = 1;
  for (let i = 0; i < 8; i++) { x.beginPath(); let px = Math.random() * s, py = Math.random() * s; x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (Math.random() - .5) * 30; py += Math.random() * 20; x.lineTo(px, py); } x.stroke(); }
});
function containerTex(col) {
  return canvasTex(256, (x, s) => {
    x.fillStyle = col; x.fillRect(0, 0, s, s);
    for (let i = 0; i < s; i += 16) { x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(i, 0, 4, s); x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(i + 8, 0, 3, s); }
    for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(110,55,20,${Math.random() * .35})`; x.fillRect(Math.random() * s, Math.random() * s, Math.random() * 10, Math.random() * 14); }
  });
}
const crateTex = canvasTex(256, (x, s) => {
  noise(x, s, '#9a6b3a', 0.15, 5000, 2);
  x.fillStyle = 'rgba(40,20,5,.5)'; for (let i = 0; i < s; i += 42) x.fillRect(0, i, s, 3);
  x.strokeStyle = '#5c3a17'; x.lineWidth = 18; x.strokeRect(9, 9, s - 18, s - 18);
  x.beginPath(); x.moveTo(18, 18); x.lineTo(s - 18, s - 18); x.stroke();
});
const sandbagTex = canvasTex(128, (x, s) => {
  noise(x, s, '#b39b6c', 0.2, 2500, 2);
  x.strokeStyle = 'rgba(60,45,20,.5)'; x.lineWidth = 3;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { x.beginPath(); x.roundRect(c * 44 + (r % 2) * 22 - 22, r * 32 + 2, 42, 28, 10); x.stroke(); }
});

const M = {
  sand: new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.95 }),
  wall: new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 }),
  wallDark: new THREE.MeshStandardMaterial({ map: wallTex, color: 0xb89a74, roughness: 0.9 }),
  crate: new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8 }),
  bag: new THREE.MeshStandardMaterial({ map: sandbagTex, roughness: 1 }),
  cont: [containerTex('#8e3b22'), containerTex('#2f6b6a'), containerTex('#5d6b33'), containerTex('#a8761e')].map(t => new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0.3 })),
  metal: new THREE.MeshStandardMaterial({ color: 0x3b3b3b, roughness: 0.5, metalness: 0.6 }),
};

// ================= Map =================
const boxes = []; // {min:Vector3,max:Vector3}
const world = new THREE.Group(); scene.add(world);
const MAP = 34;

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), M.sand);
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; world.add(ground);

// Schüsse prüfen bei runden/schrägen Sachen die sichtbare Form (objs) statt des eckigen Kastens, sonst gibt es unsichtbare Wände
function precise(b, objs) {
  b.objs = []; const bb = new THREE.Box3();
  for (const o of objs) { o.updateWorldMatrix(true, true); o.traverse(m => { if (m.isMesh) b.objs.push(m); }); bb.expandByObject(o); }
  b.ray = { min: bb.min, max: bb.max }; return b;
}
function box(x, z, w, d, h, mat, y = 0, solid = true) {
  const geo = new THREE.BoxGeometry(w, h, d);
  // UVs an Weltgröße anpassen, damit Texturen nicht gestreckt werden
  const uv = geo.attributes.uv, pos = geo.attributes.position, nor = geo.attributes.normal;
  if (mat.map && mat !== M.crate) for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    const px = pos.getX(i) + x, py = pos.getY(i) + y + h / 2, pz = pos.getZ(i) + z;
    const k = 0.25;
    if (ny > 0.5) uv.setXY(i, px * k, pz * k); else if (nx > 0.5) uv.setXY(i, pz * k, py * k); else uv.setXY(i, px * k, py * k);
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; world.add(m);
  if (solid) boxes.push({ min: new THREE.Vector3(x - w / 2, y, z - d / 2), max: new THREE.Vector3(x + w / 2, y + h, z + d / 2) });
  return m;
}
function building(cx, cz, w, d, h, doors) {
  const t = 0.4, gap = 2.2;
  const side = (key, x, z, len, horiz) => {
    if (doors.includes(key)) {
      const seg = (len - gap) / 2;
      if (horiz) { box(cx + x - (gap + seg) / 2, cz + z, seg, t, h, M.wall); box(cx + x + (gap + seg) / 2, cz + z, seg, t, h, M.wall); box(cx + x, cz + z, gap, t, h - 2.6, M.wall, 2.6); }
      else { box(cx + x, cz + z - (gap + seg) / 2, t, seg, h, M.wall); box(cx + x, cz + z + (gap + seg) / 2, t, seg, h, M.wall); box(cx + x, cz + z, t, gap, h - 2.6, M.wall, 2.6); }
    } else if (horiz) box(cx + x, cz + z, len, t, h, M.wall); else box(cx + x, cz + z, t, len, h, M.wall);
  };
  side('n', 0, -d / 2, w, true); side('s', 0, d / 2, w, true);
  side('w', -w / 2, 0, d - t, false); side('e', w / 2, 0, d - t, false);
  box(cx, cz, w + 0.6, d + 0.6, 0.35, M.wallDark, h);
  // Fenster-Simsrand oben
  box(cx, cz, w + 0.9, d + 0.9, 0.15, M.wallDark, h + 0.35, false);
}
function container(x, z, along, matI, y = 0) { along ? box(x, z, 6.1, 2.45, 2.6, M.cont[matI], y) : box(x, z, 2.45, 6.1, 2.6, M.cont[matI], y); }
function crate(x, z, y = 0, s = 1.2) { const m = box(x, z, s, s, s, M.crate, y); m.rotation.y = 0; }
function bags(x, z, w, d) { box(x, z, w, d, 1.05, M.bag); }

// Außenmauer
box(0, -MAP - 0.5, MAP * 2 + 2, 1, 5, M.wallDark); box(0, MAP + 0.5, MAP * 2 + 2, 1, 5, M.wallDark);
box(-MAP - 0.5, 0, 1, MAP * 2, 5, M.wallDark); box(MAP + 0.5, 0, 1, MAP * 2, 5, M.wallDark);
// ---- Map-Auswahl: alle Maps nutzen dasselbe 68x68-Feld, Blau spawnt im Süden, Rot im Norden ----
const MAPS = { dorf: 'WÜSTENDORF', hafen: 'HAFEN', ruinen: 'RUINENSTADT' };
const MAPID = MAPS[localStorage.getItem('wf_map')] ? localStorage.getItem('wf_map') : 'dorf';
if (MAPID === 'dorf') {
building(-19, -13, 12, 9, 4.5, 'se');
building(19, 13, 12, 9, 4.5, 'nw');
building(-20, 16, 9, 9, 4.5, 'ne');
building(20, -16, 9, 9, 4.5, 'sw');
// Mitte: Container
container(0, -6, true, 0); container(0, 6, true, 1); container(-7, 0, false, 2); container(7, 0, false, 3);
container(0, -6, true, 1, 2.6);
// Kisten (manche gestapelt zum Hochklettern)
[[-3, -2], [3, 2], [-10, -24], [10, 24], [-26, 2], [26, -2], [-12, 8], [12, -8], [5, -22], [-5, 22], [-28, -27], [28, 27], [0, 0]].forEach(([x, z]) => crate(x, z));
crate(-3, -2, 1.2, 1.0); crate(3, 2, 1.2, 1.0); crate(-1.8, -2, 0, 1.2); crate(1.8, 2, 0, 1.2);
// Sandsäcke
bags(-14, -2, 4, 1); bags(14, 2, 4, 1); bags(0, -17, 5, 1); bags(0, 17, 5, 1); bags(-28, 8, 1, 4); bags(28, -8, 1, 4);
bags(-9, 27, 4, 1); bags(9, -27, 4, 1);
// Mauerreste
box(-27, -14, 1, 6, 2.6, M.wall); box(27, 14, 1, 6, 2.6, M.wall); box(-10, 12, 6, 0.8, 2.2, M.wall); box(10, -12, 6, 0.8, 2.2, M.wall);
box(15, 26, 0.8, 6, 2.8, M.wall); box(-15, -26, 0.8, 6, 2.8, M.wall);
} else if (MAPID === 'hafen') {
  // Beton statt Sand, Lagerhalle in der Mitte, Containerstapel als Gassen
  const concTex = canvasTex(512, (x, s) => { noise(x, s, '#8f8b84', 0.12, 26000, 2); x.strokeStyle = 'rgba(40,40,40,.35)'; x.lineWidth = 3; for (let i = 0; i < s; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, s); x.moveTo(0, i); x.lineTo(s, i); x.stroke(); } for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(30,25,20,${Math.random() * .15})`; x.beginPath(); x.ellipse(Math.random() * s, Math.random() * s, 10 + Math.random() * 40, 6 + Math.random() * 20, Math.random() * 3, 0, 7); x.fill(); } x.fillStyle = 'rgba(230,190,40,.7)'; x.fillRect(0, s / 2 - 4, s, 8); }, 14);
  ground.material = new THREE.MeshStandardMaterial({ map: concTex, roughness: 0.9 });
  const concWall = new THREE.MeshStandardMaterial({ map: canvasTex(256, (x, s) => { noise(x, s, '#9d9a92', 0.14, 8000, 3); for (let i = 0; i < 6; i++) { x.fillStyle = `rgba(70,60,50,${Math.random() * .2})`; x.fillRect(Math.random() * s, 0, 4 + Math.random() * 10, s); } }), roughness: 0.9 });
  M.wall.map = concWall.map; M.wall.color.setHex(0xffffff); M.wallDark.map = concWall.map; M.wallDark.color.setHex(0xb0aca4); M.wall.needsUpdate = M.wallDark.needsUpdate = true;
  building(0, 0, 14, 9, 6, 'nsew');
  container(-22, -12, true, 0); container(-22, -12, true, 1, 2.6); container(-14, -12, true, 2);
  container(22, 12, true, 3); container(22, 12, true, 0, 2.6); container(14, 12, true, 1);
  container(14, -12, true, 1); container(-14, 12, true, 3); container(-28, 2, false, 2); container(28, -2, false, 0); container(28, -2, false, 3, 2.6);
  container(-6, -21, true, 2); container(6, 21, true, 1); container(21, -23, false, 0); container(-21, 23, false, 3);
  container(-12, 0, false, 1); container(12, 0, false, 2);
  [[-9, -7], [9, 7], [-4, 13], [4, -13], [-25, -24], [25, 24], [-18, 4], [18, -4], [0, -27], [0, 27], [-30, 15], [30, -15]].forEach(([x, z]) => crate(x, z));
  crate(9, 7, 1.2, 1.0); crate(-9, -7, 1.2, 1.0); crate(-10.2, -7, 0, 1.2); crate(10.2, 7, 0, 1.2);
  bags(-8, 27, 4, 1); bags(8, -27, 4, 1); bags(-20, -3, 1, 4); bags(20, 3, 1, 4);
  // Kräne und Wasser außerhalb (nur Kulisse)
  const craneM = new THREE.MeshStandardMaterial({ color: 0xd8a21c, roughness: 0.6, metalness: 0.4 });
  for (const [x, z, r] of [[-46, -10, 0.3], [46, 12, -2.6], [-8, -48, 1.4]]) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r;
    for (const [lx, lz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 26, 0.7), craneM); leg.position.set(lx, 13, lz); g.add(leg); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(8, 2.5, 8), craneM); top.position.y = 26; g.add(top);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 44), craneM); boom.position.set(0, 28, 10); g.add(boom);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 2.5, 3), M.metal); cab.position.set(0, 24, -4); g.add(cab);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g);
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 160), new THREE.MeshStandardMaterial({ color: 0x1f4a5c, roughness: 0.15, metalness: 0.3 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.05, -120); scene.add(water);
} else {
  // Ruinenstadt: zerschossene Häuser ohne Dach, enge Gassen, Schutt
  M.wall.color.setHex(0xc9b9a0); M.wallDark.color.setHex(0x9c8e78);
  function ruin(cx, cz, w, d, seed) {
    let r = seed; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const t = 0.45, segs = (len, fn) => { const n = Math.max(2, Math.round(len / 2)); for (let i = 0; i < n; i++) { if (rnd() < 0.22) continue; const h = 1.3 + rnd() * 3.2; fn(-len / 2 + (i + 0.5) * len / n, len / n, h); } };
    segs(w, (o, l, h) => box(cx + o, cz - d / 2, l, t, h, M.wall)); segs(w, (o, l, h) => box(cx + o, cz + d / 2, l, t, h, M.wall));
    segs(d, (o, l, h) => box(cx - w / 2, cz + o, t, l, h, M.wall)); segs(d, (o, l, h) => box(cx + w / 2, cz + o, t, l, h, M.wall));
    for (let i = 0; i < 4; i++) box(cx + (rnd() - .5) * w * 0.6, cz + (rnd() - .5) * d * 0.6, 0.8 + rnd(), 0.8 + rnd(), 0.4 + rnd() * 0.4, M.wallDark);
  }
  ruin(-19, -14, 11, 8, 11); ruin(19, 14, 11, 8, 23); ruin(-19, 14, 9, 9, 37); ruin(19, -14, 9, 9, 51);
  building(0, 0, 8, 8, 5.5, 'nsew');
  ruin(-6, -24, 7, 5, 71); ruin(6, 24, 7, 5, 89);
  box(-9, -5, 0.8, 7, 2.4, M.wall); box(9, 5, 0.8, 7, 2.4, M.wall); box(-27, 0, 5, 0.8, 2.6, M.wall); box(27, 0, 5, 0.8, 2.6, M.wall);
  bags(-12, 22, 4, 1); bags(12, -22, 4, 1); bags(0, -12, 5, 1); bags(0, 12, 5, 1);
  [[-4, -8], [4, 8], [-28, -27], [28, 27], [-24, 6], [24, -6], [14, 25], [-14, -25]].forEach(([x, z]) => crate(x, z));
  // ausgebrannte Autos
  const burnt = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 0.9, metalness: 0.3 });
  for (const [x, z, a] of [[-10, 8, 0.3], [11, -9, -0.2], [-28, -12, 1.5], [28, 12, 1.4]]) {
    const c = box(x, z, 4, 1.8, 1.1, burnt, 0, false); c.rotation.y = a; const top = box(x, z, 2, 1.6, 0.6, burnt, 1.1, false); top.rotation.y = a;
    // Kollision aus kleinen Stücken entlang der gedrehten Längsachse
    const co = Math.cos(a), si = Math.sin(a), ac = Math.abs(co), as = Math.abs(si);
    const part = (o, hl, hw, y0, y1, vis) => { const px = x + co * o, pz = z - si * o, hx = hl * ac + hw * as, hz = hl * as + hw * ac; boxes.push(precise({ min: new THREE.Vector3(px - hx, y0, pz - hz), max: new THREE.Vector3(px + hx, y1, pz + hz) }, [vis])); };
    for (const o of [-1.6, -0.8, 0, 0.8, 1.6]) part(o, 0.4, 0.9, 0, 1.1, c);
    for (const o of [-0.6, 0, 0.6]) part(o, 0.4, 0.8, 1.1, 1.7, top);
  }
  // tote Bäume
  const treeM = new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 1 });
  for (const [x, z] of [[-30, -30], [30, 30], [-2, 30], [2, -30], [-31, 20], [31, -20]]) { const g = new THREE.Group(); g.position.set(x, 0, z); const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.3, 5, 7), treeM); tr.position.y = 2.5; g.add(tr); for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 2, 5), treeM); b.position.set(0, 3 + i * 0.5, 0); b.rotation.set(0.9, i * 1.7, 0); b.translateY(0.9); g.add(b); } g.traverse(o => o.castShadow = true); scene.add(g); boxes.push(precise({ min: new THREE.Vector3(x - .3, 0, z - .3), max: new THREE.Vector3(x + .3, 5, z + .3) }, [g])); }
}

// Deko: Palmen, Fässer, Steine (ohne/kleine Kollision)
const palmTrunk = new THREE.MeshStandardMaterial({ color: 0x7a5a36, roughness: 1 });
const palmLeaf = new THREE.MeshStandardMaterial({ color: 0x4f7a2c, roughness: 0.8, side: THREE.DoubleSide });
function palm(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  let px = 0, py = 0; const bend = (Math.random() - .5) * 0.3;
  for (let i = 0; i < 8; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.17 - i * 0.01, 0.2 - i * 0.01, 0.9, 7), palmTrunk); s.position.set(px, py + 0.45, 0); s.rotation.z = bend * i * 0.4; s.castShadow = true; g.add(s); py += 0.88; px -= Math.sin(bend * i * 0.4) * 0.88; }
  const trunk = g.children.slice();
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 3.2, 1, 4), palmLeaf);
    const p = leaf.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const yy = p.getY(k); p.setZ(k, -((yy + 1.6) ** 2) * 0.12); }
    leaf.geometry.translate(0, 1.6, 0); leaf.geometry.computeVertexNormals();
    leaf.position.set(px, py, 0); leaf.rotation.set(-1.1, i / 9 * Math.PI * 2, 0, 'YXZ'); leaf.castShadow = true; g.add(leaf);
  }
  scene.add(g); boxes.push(precise({ min: new THREE.Vector3(x - .25, 0, z - .25), max: new THREE.Vector3(x + .25, 6, z + .25) }, trunk));
}
if (MAPID === 'dorf') [[-30, -30], [30, 30], [-30, 25], [31, -24], [-6, -30], [6, 30], [24, 4], [-24, -4]].forEach(p => palm(...p));
const barrelM = [0x9b2c1f, 0x2a5a8a, 0x4b5a2a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.5 }));
function barrel(x, z) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.25, 16), barrelM[(Math.random() * 3) | 0]); b.position.set(x, 0.625, z); b.castShadow = b.receiveShadow = true; scene.add(b); boxes.push(precise({ min: new THREE.Vector3(x - .42, 0, z - .42), max: new THREE.Vector3(x + .42, 1.25, z + .42) }, [b])); }
({ dorf: [[-16, -2.2], [16, 2.2], [-5, -18], [5, 18], [-23, 10], [23, -10], [-29, 12], [29, -12]], hafen: [[-17, -9.5], [17, 9.5], [-3, 17], [3, -17], [-31, -6], [31, 6], [-24, 28], [24, -28]], ruinen: [[-3, -14], [3, 14], [-22, 0], [22, 0], [-31, 10], [31, -10]] })[MAPID].forEach(p => barrel(...p));
const rockM = new THREE.MeshStandardMaterial({ color: 0xa88a63, roughness: 1, flatShading: true });
for (let i = 0; i < 40; i++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2 + Math.random() * 0.4, 0), rockM); r.position.set((Math.random() - .5) * 66, 0.05, (Math.random() - .5) * 66); r.scale.y = 0.5; r.rotation.y = Math.random() * 6; r.castShadow = r.receiveShadow = true; scene.add(r); }
// Berge in der Ferne
{
  const mm = new THREE.MeshStandardMaterial({ color: 0xc49a66, roughness: 1, flatShading: true });
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, r = 110 + Math.random() * 40; const h = 15 + Math.random() * 25; const m = new THREE.Mesh(new THREE.ConeGeometry(25 + Math.random() * 20, h, 6), mm); m.position.set(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r); m.rotation.y = Math.random(); scene.add(m); }
}

const ambient = decorate(scene, { box, boxes, precise, M, MAP, renderer, mapId: MAPID });
function updateAmbient(dt) { ambient.update(dt, camera); }

// ---------- Kollision & Strahlen ----------
const tmpV = new THREE.Vector3();
function groundHeight(x, z, feet, rad) {
  let g = 0;
  for (const b of boxes) if (x + rad > b.min.x && x - rad < b.max.x && z + rad > b.min.z && z - rad < b.max.z && b.max.y <= feet + 0.55 && b.max.y > g) g = b.max.y;
  return g;
}
function collide(p, rad, feet, height) {
  for (const b of boxes) {
    if (b.max.y <= feet + 0.55 || b.min.y >= feet + height) continue;
    const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < rad * rad) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2), push = rad - d; p.x += dx / d * push; p.z += dz / d * push; }
      else { // Mittelpunkt in der Box: über kürzeste Achse raus
        const opts = [[b.min.x - rad - p.x, 0], [b.max.x + rad - p.x, 0], [0, b.min.z - rad - p.z], [0, b.max.z + rad - p.z]];
        opts.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1])); p.x += opts[0][0]; p.z += opts[0][1];
      }
    }
  }
}
function rayBox(o, d, b, maxT) {
  let t0 = 0, t1 = maxT;
  for (const ax of ['x', 'y', 'z']) {
    const inv = 1 / d[ax]; let ta = (b.min[ax] - o[ax]) * inv, tb = (b.max[ax] - o[ax]) * inv;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t1 < t0) return -1;
  }
  return t0;
}
const rayC = new THREE.Raycaster();
function rayWorld(o, d, maxT) {
  let best = maxT, hitB = null;
  for (const b of boxes) { let t = rayBox(o, d, b.ray || b, best);
    if (t >= 0 && b.objs) { // sichtbare Form prüfen
      rayC.set(o, d); rayC.far = best; const h = rayC.intersectObjects(b.objs, false)[0];
      t = h ? h.distance : -1; if (h) b.hitN = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    }
    if (t >= 0 && t < best) { best = t; hitB = b; }
  }
  if (o.y + d.y * best < 0 || (d.y < 0 && -o.y / d.y < best)) { const t = -o.y / d.y; if (t > 0 && t < best) { best = t; hitB = 'ground'; } }
  return { t: best, box: hitB };
}
function boxNormal(p, b) {
  if (b === 'ground') return new THREE.Vector3(0, 1, 0);
  if (b.objs && b.hitN) return b.hitN.clone();
  const e = 0.02, n = new THREE.Vector3();
  if (Math.abs(p.x - b.min.x) < e) n.x = -1; else if (Math.abs(p.x - b.max.x) < e) n.x = 1;
  else if (Math.abs(p.z - b.min.z) < e) n.z = -1; else if (Math.abs(p.z - b.max.z) < e) n.z = 1;
  else n.y = p.y > (b.min.y + b.max.y) / 2 ? 1 : -1;
  return n;
}
function lineOfSight(a, b) { const d = tmpV.copy(b).sub(a); const len = d.length(); d.divideScalar(len); return rayWorld(a, d, len).t >= len - 0.05; }

// ---------- Navigations-Gitter (A*) ----------
const GN = MAP * 2, blocked = new Uint8Array(GN * GN);
for (let gz = 0; gz < GN; gz++) for (let gx = 0; gx < GN; gx++) {
  const x = gx - MAP + 0.5, z = gz - MAP + 0.5;
  for (const b of boxes) if (b.min.y < 1.6 && x > b.min.x - 0.6 && x < b.max.x + 0.6 && z > b.min.z - 0.6 && z < b.max.z + 0.6) { blocked[gz * GN + gx] = 1; break; }
}
const cellOf = (x, z) => [Math.max(0, Math.min(GN - 1, Math.floor(x + MAP))), Math.max(0, Math.min(GN - 1, Math.floor(z + MAP)))];
function findPath(sx, sz, tx, tz) {
  const [ax, az] = cellOf(sx, sz), [bx, bz] = cellOf(tx, tz);
  if (blocked[bz * GN + bx]) return null;
  const start = az * GN + ax, goal = bz * GN + bx;
  const g = new Float32Array(GN * GN).fill(1e9), came = new Int32Array(GN * GN).fill(-1), closed = new Uint8Array(GN * GN);
  const heap = []; const push = (n, f) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top[1]; };
  g[start] = 0; push(start, 0);
  const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let it = 0;
  while (heap.length && it++ < 6000) {
    const cur = pop(); if (cur === goal) break; if (closed[cur]) continue; closed[cur] = 1;
    const cx = cur % GN, cz = (cur / GN) | 0;
    for (const [dx, dz, c] of dirs) {
      const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= GN || nz >= GN) continue;
      const n = nz * GN + nx; if (blocked[n]) continue;
      if (dx && dz && (blocked[cz * GN + nx] || blocked[nz * GN + cx])) continue;
      const ng = g[cur] + c; if (ng < g[n]) { g[n] = ng; came[n] = cur; push(n, ng + Math.hypot(nx - bx, nz - bz)); }
    }
  }
  if (came[goal] < 0) return null;
  const path = []; for (let n = goal; n !== start && n >= 0; n = came[n]) path.push(new THREE.Vector3(n % GN - MAP + 0.5, 0, ((n / GN) | 0) - MAP + 0.5));
  return path.reverse();
}
function randomFreePoint(zMin, zMax) {
  for (let i = 0; i < 200; i++) { const x = (Math.random() - .5) * (GN - 4), z = zMin + Math.random() * (zMax - zMin); const [gx, gz] = cellOf(x, z); if (!blocked[gz * GN + gx]) return new THREE.Vector3(gx - MAP + 0.5, 0, gz - MAP + 0.5); }
  return new THREE.Vector3(0, 0, 0);
}

// ================= Audio =================
let actx = null, noiseBuf = null, master = null;
function initAudio() {
  if (actx) return; actx = new (window.AudioContext || window.webkitAudioContext)(); master = actx.createGain(); master.gain.value = settings.vol; master.connect(actx.destination);
  noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.6, actx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function sndShot(vol = 1, kind = 'rifle', pan = 0) {
  if (!actx || vol < 0.01) return; const t = actx.currentTime;
  const out = actx.createGain(); out.gain.value = vol; const p = actx.createStereoPanner(); p.pan.value = pan; out.connect(p).connect(master);
  const n = actx.createBufferSource(); n.buffer = noiseBuf;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(kind === 'rifle' ? 4200 : 3000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.25);
  const g = actx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'rifle' ? 0.32 : 0.22));
  n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 0.4);
  const o = actx.createOscillator(); o.frequency.setValueAtTime(kind === 'rifle' ? 140 : 180, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
  const og = actx.createGain(); og.gain.setValueAtTime(0.8, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  o.connect(og).connect(out); o.start(t); o.stop(t + 0.2);
}
function beep(freq, dur, vol = 0.2, type = 'square') {
  if (!actx) return; const t = actx.currentTime; const o = actx.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = actx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}
function click(vol = 0.3) { if (!actx) return; const t = actx.currentTime; const n = actx.createBufferSource(); n.buffer = noiseBuf; const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500; const g = actx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + 0.06); }

// ================= Effekte =================
const fx = [];
const sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.04);
const sparkM = new THREE.MeshBasicMaterial({ color: 0xffc860 });
const dustM = new THREE.MeshBasicMaterial({ color: 0xc9a774, transparent: true, opacity: 0.8 });
const NO_BLOOD = window.WF_PORTAL === 'poki'; // Poki: kein Blut, stattdessen Staub
const bloodM = new THREE.MeshBasicMaterial({ color: NO_BLOOD ? 0xe8c98a : 0x8a0a0a });
function particles(p, n, mat, speed, life, grav = 9, size = 1) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(sparkGeo, mat); m.position.copy(p); m.scale.setScalar(size * (0.6 + Math.random()));
    scene.add(m); fx.push({ m, v: new THREE.Vector3((Math.random() - .5), Math.random() * 0.8 + 0.2, (Math.random() - .5)).multiplyScalar(speed), life, max: life, grav });
  }
}
const decals = []; const decalGeo = new THREE.CircleGeometry(0.06, 8);
const decalM = new THREE.MeshBasicMaterial({ color: 0x1a1208, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -4 });
function decal(p, n) {
  const d = new THREE.Mesh(decalGeo, decalM); d.position.copy(p).addScaledVector(n, 0.01); d.lookAt(tmpV.copy(d.position).add(n)); scene.add(d); decals.push(d);
  if (decals.length > 80) scene.remove(decals.shift());
}
const tracerM = new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9 });
const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4); tracerGeo.rotateX(Math.PI / 2); tracerGeo.translate(0, 0, 0.5);
function tracer(a, b) {
  const len = a.distanceTo(b); if (len < 1) return;
  const m = new THREE.Mesh(tracerGeo, tracerM); m.position.copy(a); m.lookAt(b); m.scale.z = Math.min(len, 6);
  scene.add(m); fx.push({ m, tracer: true, from: a.clone(), dir: b.clone().sub(a).normalize(), len, d: 0, life: 1, max: 1 });
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    if (f.tracer) {
      f.d += dt * 260; const seg = Math.min(6, f.len);
      if (f.d > f.len) { scene.remove(f.m); fx.splice(i, 1); continue; }
      f.m.position.copy(f.from).addScaledVector(f.dir, Math.max(0, f.d - seg)); continue;
    }
    f.life -= dt; if (f.life <= 0) { scene.remove(f.m); fx.splice(i, 1); continue; }
    f.v.y -= f.grav * dt; f.m.position.addScaledVector(f.v, dt); if (f.m.position.y < 0.02) { f.m.position.y = 0.02; f.v.set(0, 0, 0); }
    f.m.scale.multiplyScalar(f.grav < 3 ? 1 + dt * 2 : 1);
  }
}
const flashLight = new THREE.PointLight(0xffb050, 0, 8, 2); scene.add(flashLight);

// ================= Waffen (Ansichtsmodell) =================
const gunDark = new THREE.MeshStandardMaterial({ color: 0x26282b, roughness: 0.45, metalness: 0.7 });
const gunTan = new THREE.MeshStandardMaterial({ color: 0x9c8460, roughness: 0.7, metalness: 0.1 });
const glove = new THREE.MeshStandardMaterial({ color: 0x3d3a2c, roughness: 0.9 });
const sleeve = new THREE.MeshStandardMaterial({ color: 0x8b7a55, roughness: 1 });
const P = (g, w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
const C = (g, r, len, m, x, y, z) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), m); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); g.add(c); return c; };

function makeFlash() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,220,1)'); gr.addColorStop(0.3, 'rgba(255,190,80,.9)'); gr.addColorStop(1, 'rgba(255,120,0,0)');
  x.fillStyle = gr; x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = i % 2 ? 14 : 32; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.fill();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(0.14); s.visible = false; return s;
}

// ================= Soldaten (Bots) =================
const NAMES_R = ['Frank', 'Raphael', 'Kevin', 'Boris', 'Chad', 'Igor', 'Dieter', 'Rocky', 'Viktor', 'Bruno'], NAMES_B = ['Solo', 'Mia', 'Udo', 'Jonas', 'Lena', 'Tom', 'Ali', 'Nico', 'Paula', 'Emil'];
const skinM = new THREE.MeshStandardMaterial({ color: 0xc89878, roughness: 0.8 });
const teamM = { b: [new THREE.MeshStandardMaterial({ color: 0x4f5a3a, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0x2b5aa8, roughness: 0.8 })], r: [new THREE.MeshStandardMaterial({ color: 0x8c7148, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0xa8332b, roughness: 0.8 })] };
const bootM = new THREE.MeshStandardMaterial({ color: 0x2a2219, roughness: 0.9 });
const vestM = new THREE.MeshStandardMaterial({ color: 0x3a3a30, roughness: 0.9 });
function nameSprite(text, col) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d');
  x.font = 'bold 30px Segoe UI, Arial'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#000a'; x.strokeText(text, 128, 34); x.fillStyle = col; x.fillText(text, 128, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); s.scale.set(1.6, 0.3, 1); s.renderOrder = 10; return s;
}
function makeSoldier(team) {
  const [cloth, band] = teamM[team];
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.95; root.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  const body = P(torso, 0.44, 0.58, 0.26, cloth, 0, 0.3, 0); body.castShadow = true;
  P(torso, 0.47, 0.42, 0.3, vestM, 0, 0.32, 0).castShadow = true;
  P(torso, 0.48, 0.07, 0.31, band, 0, 0.5, 0); // Teamfarbe
  const head = new THREE.Group(); head.position.y = 0.72; torso.add(head);
  P(head, 0.22, 0.24, 0.24, skinM, 0, 0.1, 0).castShadow = true;
  P(head, 0.27, 0.13, 0.29, cloth, 0, 0.24, 0).castShadow = true; // Helm
  P(head, 0.2, 0.05, 0.02, new THREE.MeshStandardMaterial({ color: 0x111111 }), 0, 0.13, -0.125);
  const limb = (parent, x, y, w, len, m, lower) => {
    const j = new THREE.Group(); j.position.set(x, y, 0); parent.add(j);
    P(j, w, len, w, m, 0, -len / 2, 0).castShadow = true;
    const k = new THREE.Group(); k.position.y = -len; j.add(k); P(k, w * 0.95, len, w * 0.95, lower, 0, -len / 2, 0).castShadow = true;
    return [j, k];
  };
  const [lLeg, lKnee] = limb(hips, -0.12, 0, 0.16, 0.46, cloth, bootM);
  const [rLeg, rKnee] = limb(hips, 0.12, 0, 0.16, 0.46, cloth, bootM);
  const [lArm, lElb] = limb(torso, -0.29, 0.55, 0.12, 0.3, cloth, skinM);
  const [rArm, rElb] = limb(torso, 0.29, 0.55, 0.12, 0.3, cloth, skinM);
  // Gewehr in den Händen
  const gun = new THREE.Group(); gun.position.set(0.1, 0.34, -0.3); torso.add(gun);
  P(gun, 0.06, 0.1, 0.7, gunDark, 0, 0, 0).castShadow = true; P(gun, 0.05, 0.14, 0.06, gunDark, 0, -0.1, 0.05);
  const muzzle = makeFlash(); muzzle.scale.setScalar(0.5); muzzle.position.set(0, 0, -0.42); gun.add(muzzle);
  lArm.rotation.set(-1.2, 0, -0.4); lElb.rotation.x = -0.5; rArm.rotation.set(-0.9, 0, 0.2); rElb.rotation.x = -0.9;
  return { root, hips, torso, head, lLeg, lKnee, rLeg, rKnee, lArm, rArm, gun, muzzle };
}

class Soldier {
  constructor(team, name, isPlayer = false) {
    this.team = team; this.name = name; this.isPlayer = isPlayer;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.hp = 100; this.alive = true;
    this.kills = 0; this.deaths = 0; this.lastFire = -9; this.lastShotSeen = -9;
    this.m = createSoldier(team); this.m.root.visible = false; scene.add(this.m.root);
    this.flash = makeFlash(); this.flash.scale.setScalar(0.45); this.m.muzzle.add(this.flash);
    this.gunKey = isPlayer ? 'ar' : ['ar', 'ak', 'smg', 'sniper', 'ar', 'ak', 'grease', 'shotgun'][Math.floor(Math.random() * 8)];
    if (!isPlayer) {
      this.tag = nameSprite('BOT ' + name, team === 'b' ? '#6fb8ff' : '#ff6a6a'); this.tag.position.y = 2.15; this.m.root.add(this.tag);
      this.path = null; this.pi = 0; this.target = null; this.seeT = 0; this.thinkT = Math.random(); this.burst = 0; this.strafe = 0; this.ammo = 30; this.reloadT = 0; this.deathT = 0; this.nades = 1;
    }
  }
  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + (this.isPlayer ? player.eyeH : 1.6), this.pos.z); }
}
const bots = []; const soldiers = [];

// ================= Waffen (Ansichtsmodelle aus weapons.js) =================
const pmrem = new THREE.PMREMGenerator(renderer);
vmScene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const ALL = buildWeapons();
for (const w of Object.values(ALL)) { w.ammo = w.mag; w.res = w.reserve; w.model.g.visible = false; vmScene.add(w.model.g); }
applyModels(ALL).then(() => {
  // Bots bekommen echte Waffenmodelle in die Hände
  for (const s of soldiers) giveGun(s);
}).catch(e => console.error('Modelle konnten nicht geladen werden', e)).finally(() => { renderPickImages().catch(e => console.warn(e)); const L = $('loading'); L.style.opacity = 0; setTimeout(() => L.remove(), 700); });
function giveGun(s) {
  const src = ALL[s.gunKey].model; if (!src.rhHome) return;
  const g = new THREE.Group();
  for (const c of src.g.children) { if (c === src.rhand || c === src.lhand || c === src.flash || !c.children.length && !c.isMesh) continue; g.add(c.clone(true)); }
  g.traverse(o => { if (o.isMesh && o.material && o.material.blending === THREE.AdditiveBlending) o.visible = false; });
  // Griff an den Ankerpunkt (0,-0.08,-0.2) im Halter setzen
  const off = new THREE.Vector3(0, -0.06, -0.2).sub(new THREE.Vector3(0, src.rhHome.y - 0.05, src.rhHome.z));
  g.position.copy(off);
  const r = new THREE.Vector3(0, src.rhHome.y - 0.05, src.rhHome.z).add(off), l = src.lhHome.clone().add(off);
  s.m.setGun(g, r, l, src.flash.position.z + off.z, src.flash.position.y + off.y);
}
let primaryKey = localStorage.getItem('wf_primary') || 'ar'; if (!['ar', 'ak', 'smg', 'grease', 'shotgun', 'sniper'].includes(primaryKey)) primaryKey = 'ar';
const casings = [];
const casingM = MAT.brass;

// ================= Spieler =================
const player = new Soldier('b', 'Du', true);
Object.assign(player, { pitch: 0, eyeH: 1.65, onGround: true, wi: 0, ads: 0, reloading: 0, reloadMax: 1, emptyReload: false, switching: 0, boltT: 0, recoilP: 0, recoilY: 0, sprayN: 0, sprayT: 0, punchP: 0, punchY: 0, punchS: 0, punchSY: 0, spreadAdd: 0, regenT: 0, bobT: 0, lastStep: 0, crouch: false, deadT: 0, nades: 2, streak: 0, lastKiller: null, loadout: [] });
soldiers.push(player);
NAMES_B.forEach(n => { const b = new Soldier('b', n); bots.push(b); soldiers.push(b); });
NAMES_R.forEach(n => { const b = new Soldier('r', n); bots.push(b); soldiers.push(b); });

function spawnPoint(team) {
  for (let i = 0; i < 40; i++) {
    const p = team === 'b' ? randomFreePoint(22, 32) : randomFreePoint(-32, -22);
    if (soldiers.every(s => !s.alive || s.team === team || s.pos.distanceTo(p) > 14)) return p;
  }
  return team === 'b' ? randomFreePoint(22, 32) : randomFreePoint(-32, -22);
}
function spawn(s) {
  if (s.disabled) return;
  s.pos.copy(spawnPoint(s.team)); s.hp = 100; s.alive = true; s.vel.set(0, 0, 0);
  s.yaw = s.team === 'b' ? 0 : Math.PI;
  if (s.isPlayer) {
    s.pitch = 0; s.loadout = [ALL[primaryKey], ALL.pistol];
    for (const w of s.loadout) { w.ammo = w.mag; w.res = w.reserve; }
    s.reloading = 0; s.boltT = 0; s.nades = 2; s.streak = 0; s.wi = -1; selectWeapon(0); s.switching = 0.6;
    s.m.root.visible = false;
  } else { s.m.root.visible = true; s.m.reset(); s.path = null; s.target = null; s.ammo = 30; s.deathT = 0; s.nades = 1; s.lastSeen = null; s.reloadT = 0; }
}

// ================= Audio (besser) =================
let reverb = null;
function audioBus() {
  if (reverb || !actx) return;
  const len = actx.sampleRate * 1.8, ir = actx.createBuffer(2, len, actx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  reverb = actx.createConvolver(); reverb.buffer = ir; const rg = actx.createGain(); rg.gain.value = 0.55; reverb.connect(rg).connect(master);
}
// Taktik-Shooter-Klang: harter Knall (Crack) + Körper + tiefer Wumms + Hall-Schwanz + Mechanik, gesättigt & komprimiert
// crack: Höhen-Knall, body: Mittenfrequenz, thump: Bass, tail: Nachhall-Länge, mech: Klacken, drive: Verzerrung
const SND = {
  rifle:   { crack: 1, body: 1500, bodyQ: 0.9, thump: 62, thumpV: 1.2, dur: 0.11, tail: 0.55, drive: 3.2, mech: 0.35, vol: 1, rev: 0.4 },
  ak:      { crack: 1.1, body: 950, bodyQ: 0.8, thump: 52, thumpV: 1.5, dur: 0.13, tail: 0.65, drive: 4, mech: 0.45, vol: 1.1, rev: 0.45 },
  smg:     { crack: 0.8, body: 2100, bodyQ: 1.1, thump: 85, thumpV: 0.7, dur: 0.07, tail: 0.3, drive: 2.5, mech: 0.5, vol: 0.75, rev: 0.25 },
  grease:  { crack: 0.7, body: 800, bodyQ: 0.9, thump: 70, thumpV: 1.1, dur: 0.09, tail: 0.38, drive: 3, mech: 0.6, vol: 0.85, rev: 0.3 },
  shotgun: { crack: 1.2, body: 650, bodyQ: 0.6, thump: 45, thumpV: 1.9, dur: 0.2, tail: 0.9, drive: 4.5, mech: 0.3, vol: 1.3, rev: 0.6 },
  sniper:  { crack: 1.5, body: 1100, bodyQ: 0.7, thump: 40, thumpV: 2, dur: 0.18, tail: 1.3, drive: 5, mech: 0.2, vol: 1.4, rev: 0.85 },
  pistol:  { crack: 0.9, body: 1800, bodyQ: 1.2, thump: 95, thumpV: 0.8, dur: 0.08, tail: 0.4, drive: 2.6, mech: 0.55, vol: 0.85, rev: 0.35 },
};
let shaper = null, comp = null;
function gunBus() {
  if (comp) return; audioBus();
  comp = actx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 6; comp.ratio.value = 6; comp.attack.value = 0.001; comp.release.value = 0.12; comp.connect(master);
}
const curves = {};
function curve(k) { if (curves[k]) return curves[k]; const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return curves[k] = c; }
function gunSound(kind, vol = 1, pan = 0) {
  if (!actx || vol < 0.01) return; gunBus(); const s = SND[kind] || SND.rifle, t = actx.currentTime;
  const far = vol < 0.35; // Entfernte Schüsse: dumpfer + verzögerter Hall
  const out = actx.createGain(); out.gain.value = vol * s.vol * 0.75;
  const ws = actx.createWaveShaper(); ws.curve = curve(s.drive); ws.oversample = '2x';
  const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = far ? 1800 + vol * 6000 : 14000;
  const p = actx.createStereoPanner(); p.pan.value = pan;
  out.connect(ws).connect(lp).connect(p).connect(comp);
  const send = actx.createGain(); send.gain.value = s.rev * (far ? 1.6 : 1); p.connect(send).connect(reverb);
  const rnd = 0.94 + Math.random() * 0.12;
  const noise = (type, f, q, g0, dur, delay = 0, rate = 1) => {
    const n = actx.createBufferSource(); n.buffer = noiseBuf; n.playbackRate.value = rate * rnd;
    const fl = actx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = actx.createGain(); g.gain.setValueAtTime(0.0001, t + delay); g.gain.exponentialRampToValueAtTime(g0, t + delay + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    n.connect(fl).connect(g).connect(out); n.start(t + delay); n.stop(t + delay + dur + 0.02); return fl;
  };
  // 1) Crack – extrem kurzer, heller Knall
  noise('highpass', 2500, 0.7, 1.6 * s.crack, 0.018);
  // 2) Körper – die "Stimme" der Waffe
  const bf = noise('bandpass', s.body * rnd, s.bodyQ, 1.3, s.dur);
  bf.frequency.setValueAtTime(s.body * 1.3 * rnd, t); bf.frequency.exponentialRampToValueAtTime(s.body * 0.6, t + s.dur);
  // 3) Bass-Wumms
  const o = actx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(s.thump * 2.4, t); o.frequency.exponentialRampToValueAtTime(s.thump * 0.6, t + 0.09);
  const og = actx.createGain(); og.gain.setValueAtTime(s.thumpV * (far ? 0.6 : 1), t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.14 + s.dur);
  o.connect(og).connect(out); o.start(t); o.stop(t + 0.2 + s.dur);
  // 4) Schwanz – rollendes Echo
  const tl = noise('lowpass', 900, 0.5, 0.35, s.tail, 0.01, 0.6);
  tl.frequency.setValueAtTime(1600, t); tl.frequency.exponentialRampToValueAtTime(150, t + s.tail);
  if (far) noise('lowpass', 600, 0.5, 0.25, s.tail * 0.8, 0.12 + Math.random() * 0.1, 0.5); // Echo von Wänden
  // 5) Mechanik – Verschluss/Klacken (nur nah hörbar)
  if (!far) { noise('bandpass', 4200, 4, 0.5 * s.mech, 0.03, 0.012); noise('bandpass', 2600, 5, 0.35 * s.mech, 0.025, 0.045); }
}function noiseHit(freq, dur, vol, q = 1, delay = 0) {
  if (!actx) return; const t = actx.currentTime + delay; const n = actx.createBufferSource(); n.buffer = noiseBuf; n.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = actx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + dur + 0.02);
}
function boom(vol) {
  if (!actx) return; audioBus(); const t = actx.currentTime;
  const n = actx.createBufferSource(); n.buffer = noiseBuf; n.playbackRate.value = 0.5; n.loop = true;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2500, t); f.frequency.exponentialRampToValueAtTime(80, t + 1.2);
  const g = actx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
  n.connect(f).connect(g); g.connect(master); g.connect(reverb); n.start(t); n.stop(t + 1.5);
  const o = actx.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(25, t + 0.8);
  const og = actx.createGain(); og.gain.setValueAtTime(vol * 1.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.9); o.connect(og).connect(master); o.start(t); o.stop(t + 1);
}

// ================= Eingabe & Maus-Sperre =================
const stick = { x: 0, y: 0 }; // Touch-Stick (poki.js)
const keys = {}; let mouseDown = false, rightDown = false, locked = false, started = false, gameOver = false;
const $ = id => document.getElementById(id);
// ---------- Tastenbelegung (im Menü änderbar, gespeichert in wf_keys; Maustasten heißen Mouse0, Mouse1 …) ----------
const ACTIONS = [['fwd', 'Vorwärts', 'KeyW'], ['back', 'Rückwärts', 'KeyS'], ['left', 'Links', 'KeyA'], ['right', 'Rechts', 'KeyD'],
  ['sprint', 'Sprinten', 'ShiftLeft'], ['jump', 'Springen', 'Space'], ['crouch', 'Ducken', 'KeyC'], ['crouch2', 'Ducken (2. Taste)', 'ControlLeft'],
  ['fire', 'Schießen', 'Mouse0'], ['aim', 'Zielen', 'Mouse2'], ['reload', 'Nachladen', 'KeyR'], ['nade', 'Granate', 'KeyG'],
  ['w1', 'Hauptwaffe', 'Digit1'], ['w2', 'Pistole', 'Digit2'], ['board', 'Punktestand', 'Tab'], ['pause', 'Pause', 'KeyP']];
const BIND = {};
{
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('wf_keys')) || {}; } catch (e) {}
  for (const [a, , def] of ACTIONS) BIND[a] = typeof saved[a] === 'string' && saved[a] ? saved[a] : def;
}
let layoutMap = null, capturing = null;
const KEYNAMES = { Space: 'Leertaste', ShiftLeft: 'Shift links', ShiftRight: 'Shift rechts', ControlLeft: 'Strg links', ControlRight: 'Strg rechts', AltLeft: 'Alt', AltRight: 'Alt Gr', Tab: 'Tab', Enter: 'Enter', Backspace: 'Rücktaste', CapsLock: 'Feststelltaste',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'Linke Maus', Mouse1: 'Mausrad-Klick', Mouse2: 'Rechte Maus', Mouse3: 'Maus-Taste 4', Mouse4: 'Maus-Taste 5' };
function keyLabel(c) {
  if (KEYNAMES[c]) return KEYNAMES[c];
  const l = layoutMap && layoutMap.get(c); if (l && !c.startsWith('Numpad')) return l === 'ß' ? l : l.toUpperCase();
  return c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}
const isBound = c => ACTIONS.some(([a]) => BIND[a] === c);
function renderKeys() {
  const box = $('keylist'); if (!box) return; box.innerHTML = '';
  for (const [a, name] of ACTIONS) {
    const row = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button');
    s.textContent = name; b.dataset.a = a; b.textContent = capturing === a ? 'TASTE DRÜCKEN …' : keyLabel(BIND[a]); b.classList.toggle('on', capturing === a);
    b.onclick = () => { b.blur(); capturing = a; $('keymsg').textContent = 'Drücke eine Taste oder Maustaste. Esc bricht ab.'; renderKeys(); };
    row.append(s, b); box.append(row);
  }
}
function captureKey(code) {
  const a = capturing; capturing = null; $('keymsg').textContent = '';
  if (code !== 'Escape' && code !== BIND[a]) {
    // Taste schon vergeben: die beiden Belegungen tauschen, damit nichts ohne Taste bleibt
    const other = ACTIONS.find(([o]) => o !== a && BIND[o] === code);
    if (other) { BIND[other[0]] = BIND[a]; $('keymsg').textContent = 'Taste war schon belegt – die beiden Tasten wurden getauscht.'; }
    BIND[a] = code; localStorage.setItem('wf_keys', JSON.stringify(BIND));
  }
  renderKeys();
}
addEventListener('keydown', e => { if (!capturing) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.code && !e.code.startsWith('Meta')) captureKey(e.code); }, true);
addEventListener('mousedown', e => {
  if (!capturing) return; e.preventDefault(); e.stopImmediatePropagation(); captureKey('Mouse' + e.button);
  // den Klick, der zu dieser Maustaste gehört, nicht auch noch im Menü auslösen
  const stop = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); }; addEventListener('click', stop, true);
  addEventListener('mouseup', ev => { ev.preventDefault(); setTimeout(() => removeEventListener('click', stop, true), 0); }, { once: true, capture: true });
}, true);
if ($('keyreset')) $('keyreset').onclick = () => { for (const [a, , def] of ACTIONS) BIND[a] = def; capturing = null; localStorage.removeItem('wf_keys'); $('keymsg').textContent = 'Alle Tasten sind wieder wie am Anfang.'; renderKeys(); };
if (navigator.keyboard && navigator.keyboard.getLayoutMap) navigator.keyboard.getLayoutMap().then(m => { layoutMap = m; renderKeys(); }).catch(() => {});
renderKeys();
// Taste oder Maustaste gedrückt / losgelassen
function pressKey(code, repeat) {
  if (code === BIND.jump && player.onGround && player.alive) { player.vel.y = 5.4; player.onGround = false; player.crouch = false; }
  if (repeat) return;
  if (code === BIND.fire) { mouseDown = true; tryFire(true); }
  if (code === BIND.aim) rightDown = true;
  if (code === BIND.pause) pauseGame();
  if (code === BIND.reload) startReload();
  if (code === BIND.w1) selectWeapon(0); if (code === BIND.w2) selectWeapon(1);
  if (code === BIND.nade) throwNade();
  if (code === BIND.crouch || code === BIND.crouch2) player.crouch = !player.crouch;
  if (code === BIND.board) showBoard(true);
}
function releaseKey(code) {
  keys[code] = false;
  if (code === BIND.fire) mouseDown = false;
  if (code === BIND.aim) rightDown = false;
  if (code === BIND.board) showBoard(false);
}
function lockGame() {
  if (window.WF_TOUCH) { applyLock(true); return; } // Handy/Tablet: keine Maussperre nötig (poki.js)
  // Maus sperren + Vollbild + Tastatursperre (Esc muss dann gehalten werden, um rauszukommen)
  let pl; try { pl = canvas.requestPointerLock({ unadjustedMovement: true }); } catch (e) { pl = null; }
  if (pl && pl.catch) pl.catch(() => { try { const p2 = canvas.requestPointerLock(); if (p2 && p2.catch) p2.catch(() => { $('lockmsg').textContent = 'Kurz warten und nochmal klicken.'; }); } catch (e) {} });
  if (!window.WF_PORTAL && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => {
    if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['Escape', 'Tab', 'MetaLeft', 'MetaRight']).catch(() => {});
    if (!document.pointerLockElement) canvas.requestPointerLock();
  }).catch(() => {});
}
function pauseGame() { if (window.WF_TOUCH) { applyLock(false); return; } if (document.pointerLockElement) document.exitPointerLock(); }
addEventListener('keydown', e => {
  if (!locked) { // im Menü nur der Punktestand, aber nicht beim Tippen von Name oder Code
    if (e.code === BIND.board && !(e.target && e.target.tagName === 'INPUT')) { e.preventDefault(); showBoard(true); }
    return;
  }
  keys[e.code] = true;
  if (isBound(e.code) || e.code === 'Tab' || e.code === 'Escape') e.preventDefault();
  pressKey(e.code, e.repeat);
});
addEventListener('keyup', e => releaseKey(e.code));
addEventListener('mousedown', e => { if (!locked) return; const c = 'Mouse' + e.button; keys[c] = true; if (e.button) e.preventDefault(); pressKey(c, false); });
addEventListener('mouseup', e => { if (locked && e.button) e.preventDefault(); releaseKey('Mouse' + e.button); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', () => { if (locked) selectWeapon(player.wi === 0 ? 1 : 0); });
addEventListener('blur', () => { mouseDown = rightDown = false; for (const k in keys) keys[k] = false; });
addEventListener('mousemove', e => {
  if (!locked || !player.alive) return;
  const w = cur(); const zoom = camera.fov / BASE_FOV;
  const sens = 0.0021 * mouseSens * (player.ads > 0.5 ? Math.max(0.25, zoom) * adsSens : 1);
  player.yaw -= e.movementX * sens; player.pitch -= e.movementY * sens;
  player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch));
  swayX += e.movementX * 0.00022; swayY += e.movementY * 0.00022;
});
document.addEventListener('pointerlockchange', () => applyLock(document.pointerLockElement === canvas));
function applyLock(on) {
  locked = on;
  const menu = $('menu');
  if (!locked) {
    mouseDown = rightDown = false; for (const k in keys) keys[k] = false; menu.classList.remove('hide');
    if (!gameOver && started) { $('play').textContent = 'WEITER'; $('sub').textContent = 'Pause – Waffe wählen und weiterspielen'; }
  } else { menu.classList.add('hide'); $('hud').classList.remove('hide'); $('lockmsg').textContent = ''; }
}
document.addEventListener('pointerlockerror', () => { $('lockmsg').textContent = 'Kurz warten und nochmal klicken.'; });
canvas.addEventListener('click', () => { if (started && !locked && !gameOver) lockGame(); });
let mouseSens = +(localStorage.getItem('wf_sens') || 2), adsSens = +(localStorage.getItem('wf_adssens') || 1);
function bindSlider(id, get, set, key) {
  const s = $(id), out = $(id + 'v'); s.value = get(); out.textContent = (+get()).toFixed(1);
  s.oninput = () => { set(+s.value); out.textContent = (+s.value).toFixed(1); localStorage.setItem(key, s.value); };
}
bindSlider('sens', () => mouseSens, v => mouseSens = v, 'wf_sens');
bindSlider('adssens', () => adsSens, v => adsSens = v, 'wf_adssens');
{ const s = $('fov'), o = $('fovv'); s.value = settings.fov; o.textContent = settings.fov; s.oninput = () => { settings.fov = BASE_FOV = +s.value; o.textContent = s.value; localStorage.setItem('wf_fov', s.value); }; }
{ const s = $('vol'), o = $('volv'); s.value = settings.vol; o.textContent = Math.round(settings.vol * 100); s.oninput = () => { settings.vol = +s.value; o.textContent = Math.round(s.value * 100); localStorage.setItem('wf_vol', s.value); if (master) master.gain.value = settings.vol; }; }
function bindSeg(id, get, set) { const bs = document.querySelectorAll('#' + id + ' button'); bs.forEach(b => { b.classList.toggle('on', +b.dataset.v === get()); b.onclick = () => { set(+b.dataset.v); bs.forEach(x => x.classList.toggle('on', x === b)); }; }); }
document.querySelectorAll('#mapsel button').forEach(b => { b.classList.toggle('on', b.dataset.v === MAPID); b.onclick = () => { if (b.dataset.v === MAPID) return; localStorage.setItem('wf_map', b.dataset.v); location.reload(); }; });
$('sub').textContent = 'Karte: ' + MAPS[MAPID] + ' – das erste Team mit 40 Abschüssen gewinnt.';
bindSeg('qual', () => settings.quality, v => { settings.quality = v; localStorage.setItem('wf_q', v); applyQuality(); });
bindSeg('aim', () => settings.aim === 'cs2' ? 1 : 0, v => { settings.aim = v ? 'cs2' : 'ads'; CS2 = !!v; localStorage.setItem('wf_aim', settings.aim); });
setTimeout(() => bindSeg('diff', () => difficulty, v => { difficulty = v; localStorage.setItem('wf_diff', v); }), 0);
// Waffenbilder im Menü aus den Modellen rendern
async function renderPickImages() {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true }); r.setSize(240, 120); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene(); sc.environment = vmScene.environment; sc.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2)); const dl = new THREE.DirectionalLight(0xffffff, 2.5); dl.position.set(2, 3, 2); sc.add(dl);
  const cam = new THREE.PerspectiveCamera(30, 2, 0.01, 10);
  for (const el of document.querySelectorAll('.pick')) {
    const src = ALL[el.dataset.w].model.g; const g = new THREE.Group();
    for (const c of src.children) { if (c === ALL[el.dataset.w].model.flash || c === ALL[el.dataset.w].model.rhand || c === ALL[el.dataset.w].model.lhand || (!c.isMesh && !c.children.length)) continue; g.add(c.clone(true)); }
    sc.add(g); const bb = new THREE.Box3().setFromObject(g), ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    g.position.sub(ctr); g.rotation.y = Math.PI / 2; const d = Math.max(sz.z, sz.x, sz.y * 2) * 1.0;
    cam.position.set(0.15 * d, 0.12 * d, d); cam.lookAt(0, 0, 0); r.render(sc, cam); el.querySelector('img').src = r.domElement.toDataURL(); sc.remove(g);
  }
  r.dispose();
}
const TIPS = ['Geduckt schießen macht dich genauer – und schwerer zu treffen.', 'Kopftreffer machen fast doppelten Schaden.', 'Halte {sprint} zum Sprinten – aber beim Sprinten kannst du nicht schießen.', 'Wirf eine Granate ({nade}) hinter Deckung, um Gegner herauszutreiben.', 'Nachladen dauert – wechsle zur Pistole ({w2}), wenn es eng wird.', 'Bots hören Schüsse. Die schallgedämpfte MP verrät dich weniger.', 'Mit dem Zielfernrohr: Atem anhalten durch ruhiges Stehen.'];
setInterval(() => { if (!started || gameOver) $('tiptext').textContent = TIPS[Math.floor(Math.random() * TIPS.length)].replace(/\{(\w+)\}/, (m, a) => keyLabel(BIND[a])); }, 6000);
document.querySelectorAll('.pick').forEach(b => {
  if (b.dataset.w === primaryKey) b.classList.add('on');
  b.onclick = () => { primaryKey = b.dataset.w; localStorage.setItem('wf_primary', primaryKey); document.querySelectorAll('.pick').forEach(x => x.classList.toggle('on', x === b)); if (started && player.alive) { player.loadout[0] = ALL[primaryKey]; const w = ALL[primaryKey]; w.ammo = w.mag; w.res = w.reserve; player.wi = -1; selectWeapon(0); } };
});
$('play').onclick = () => {
  initAudio(); actx.resume(); audioBus();
  if (!window.WF_PORTAL && !NET.role && !NET.peer && typeof Peer !== 'undefined') hostRoom(); // immer einen Raum mit Code haben
  if (gameOver) restart();
  if (!started) { started = true; if (NET.role === 'client') spawn(player); else soldiers.forEach(s => { if (!s.remote) spawn(s); }); }
  else if (NET.role === 'client' && !player.alive && player.deadT <= 0) spawn(player);
  if (location.hash === '#autotest') { locked = true; $('menu').classList.add('hide'); $('hud').classList.remove('hide'); return; }
  lockGame();
};

// ================= Waffenlogik =================
let swayX = 0, swayY = 0, fireCD = 0, flashT = 0, vmKick = 0, nadeT = 0;
function cur() { return player.loadout[player.wi] || ALL[primaryKey]; }
function selectWeapon(i) {
  if (i === player.wi) return;
  player.reloading = 0; player.boltT = 0; player.wi = i; player.switching = 0.45;
  Object.values(ALL).forEach(w => w.model.g.visible = false); cur().model.g.visible = true;
  $('wn').textContent = cur().name; updateAmmo(); noiseHit(1800, 0.08, 0.25, 2); noiseHit(900, 0.1, 0.2, 2, 0.12);
}
function updateAmmo() {
  const w = cur(); $('am').textContent = w.ammo; $('ar').textContent = w.res; $('am').style.color = w.ammo <= w.mag * 0.25 ? '#ff5a5a' : '#fff';
  $('rel').textContent = w.ammo === 0 ? (w.res ? (window.WF_TOUCH ? '' : keyLabel(BIND.reload) + ' – ') + 'NACHLADEN' : 'KEINE MUNITION') : ''; $('nd').textContent = '● '.repeat(player.nades).trim() || '–';
  const n = Math.min(w.mag, 40), full = Math.round(w.ammo / w.mag * n); $('bullets').innerHTML = Array.from({ length: n }, (_, i) => i < full ? '<i></i>' : '<i class=e></i>').join('');
}
function startReload() {
  const w = cur(); if (player.reloading || w.ammo === w.mag || !w.res || !player.alive || player.switching > 0) return;
  player.emptyReload = w.ammo === 0; player.boltT = 0;
  player.reloadMax = w.reload * (player.emptyReload ? 1.2 : 1); player.reloading = player.reloadMax;
  const T = player.reloadMax * 1000;
  noiseHit(1500, 0.07, 0.3, 2);                            // Magazin raus
  setTimeout(() => noiseHit(700, 0.12, 0.25, 1), T * 0.35);  // fällt
  setTimeout(() => { noiseHit(2200, 0.05, 0.45, 3); noiseHit(1100, 0.08, 0.3, 2, 0.03); }, T * 0.62); // rein
  if (player.emptyReload) setTimeout(() => { noiseHit(2600, 0.05, 0.4, 3); noiseHit(1400, 0.07, 0.35, 2, 0.08); }, T * 0.84); // Durchladen
}
function tryFire(press) {
  const w = cur();
  if (!player.alive || player.reloading || player.switching > 0 || fireCD > 0 || player.boltT > 0 || nadeT > 0) return;
  if (!press && !w.auto) return;
  if (w.ammo <= 0) { if (press) { noiseHit(3000, 0.03, 0.25, 4); startReload(); } return; }
  w.ammo--; fireCD = 60 / w.rpm; updateAmmo(); NET.fire++;
  gunSound(w.sound, 1); player.lastShotSeen = now;
  const moving = Math.hypot(player.vel.x, player.vel.z) > 1;
  let sp = player.ads > 0.85 ? w.adsSpread : w.spread * (moving ? 1.6 : 1) * (player.crouch ? 0.7 : 1);
  sp += player.spreadAdd * (player.ads > 0.85 ? 0.35 : 1);
  if (!player.onGround) sp += 0.06;
  let sprX = 0, sprY = 0;
  if (CS2) {
    // Wie CS2: Stillstehen = präzise (1. Schuss perfekt), Laufen/Springen = extrem ungenau, festes Spray-Muster
    const spd = Math.hypot(player.vel.x, player.vel.z);
    const n = player.sprayN; player.sprayN++; player.sprayT = 0.32 + 60 / w.rpm;
    const scopedS = w.bolt && player.ads > 0.85;
    sp = (w.pellets ? w.spread : n === 0 ? 0.0006 : w.spread * 0.18) * (player.crouch ? 0.75 : 1);
    if (spd > 1.2) sp += Math.min(1, (spd - 1.2) / 4) * (w.pellets ? 0.02 : w.key === 'pistol' ? 0.018 : 0.035);
    if (!player.onGround) sp += 0.07;
    if (w.bolt && !scopedS) sp = Math.max(sp, 0.09); // Noscope = Glück
    if (scopedS && spd < 1.2 && player.onGround) sp = 0.0003;
    const pat = SPRAY[w.key] || SPRAY.ar;
    const adsK = player.ads > 0.7 && !w.bolt ? 0.8 : 1; // Visier (wie AUG/SG in CS2): etwas ruhiger
    if (player.ads > 0.7 && !w.bolt && !w.pellets) sp *= 0.5;
    sprY = Math.min(n, pat.up) * pat.v * (1 - Math.max(0, n - pat.up) * 0) + (n > pat.up ? 0 : 0);
    sprX = n > pat.up ? Math.sin((n - pat.up) * pat.f + pat.ph) * pat.h : (n > 2 ? Math.sin(n * 0.9) * pat.h * 0.15 : 0);
    sprX *= adsK; sprY *= adsK;
  }
  player.spreadAdd = Math.min(0.05, player.spreadAdd + w.recoil * 0.7);
  const dir = new THREE.Vector3(0, 0, -1);
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * sp;
  dir.x += Math.cos(a) * r; dir.y += Math.sin(a) * r; dir.normalize().applyEuler(new THREE.Euler(player.pitch + sprY, player.yaw + sprX, 0, 'YXZ'));
  if (CS2) {
    // Kamera zeigt nur die Hälfte des Rückstoßes (Aim-Punch) – Kugeln fliegen das volle Muster, man muss runterziehen
    player.punchP = sprY * 0.5 + (w.bolt || w.pellets ? w.recoil * 0.6 : 0); player.punchY = sprX * 0.5;
  } else {
  const k = player.ads > 0.7 ? 0.65 : 1;
  const kp = w.recoil * k, ky = (Math.random() - 0.35) * w.recoil * 0.6 * k;
  player.pitch = Math.min(1.5, player.pitch + kp); player.yaw += ky;
  player.recoilP += kp * (w.bolt ? 0.85 : 0.7); player.recoilY += ky * 0.7;
  }
  vmKick = w.bolt ? 2.2 : 1;
  if (w.pellets) {
    // Schrotflinte: mehrere Kugeln im Streukegel
    for (let i = 0; i < w.pellets; i++) { const d2 = new THREE.Vector3(0, 0, -1); const a2 = Math.random() * Math.PI * 2, r3 = Math.sqrt(Math.random()) * sp * 1.4; d2.x += Math.cos(a2) * r3; d2.y += Math.sin(a2) * r3; d2.normalize().applyEuler(new THREE.Euler(player.pitch + sprY, player.yaw + sprX, 0, 'YXZ')); shoot(player, player.eye, d2, w.dmg, w.head, true, w.range); }
  } else shoot(player, player.eye, dir, w.dmg, w.head, true, w.range);
  const m = w.model; m.flash.visible = true; m.flash.material.rotation = Math.random() * 6; m.flash.scale.setScalar(m.flash.scale.x * (0.85 + Math.random() * 0.3) || 0.2); flashT = 0.045;
  flashLight.position.copy(player.eye).addScaledVector(dir, 1); flashLight.intensity = 8;
  if (w.bolt) { player.boltT = 1.0; if (w.ammo > 0) setTimeout(() => { noiseHit(1300, 0.08, 0.35, 2); noiseHit(2400, 0.06, 0.35, 3, 0.25); }, 250); }
  else ejectCasing(m);
}
function ejectCasing(m) {
  const c = new THREE.Mesh(casingGeo, casingM); c.position.copy(m.eject).applyMatrix4(m.g.matrix);
  c.rotation.set(Math.random() * 3, 0, Math.PI / 2); vmScene.add(c);
  casings.push({ m: c, v: new THREE.Vector3(1.2 + Math.random() * 0.6, 1.1 + Math.random() * 0.5, 0.2 + Math.random() * 0.3), spin: new THREE.Vector3(Math.random() * 30, Math.random() * 30, 0), life: 0.6 });
}
const tmpE = new THREE.Euler();
function shoot(shooter, origin, dir, dmg, headMul, isPlayer, range = 1) {
  const w = rayWorld(origin, dir, 200); let best = w.t, victim = null, head = false;
  for (const s of soldiers) {
    if (!s.alive || s === shooter || s.team === shooter.team) continue;
    const base = s.pos.y, cr = s.isPlayer && s.crouch ? 0.65 : 1;
    const bodyB = { min: new THREE.Vector3(s.pos.x - 0.38, base, s.pos.z - 0.38), max: new THREE.Vector3(s.pos.x + 0.38, base + 1.48 * cr, s.pos.z + 0.38) };
    const headB = { min: new THREE.Vector3(s.pos.x - 0.2, base + 1.48 * cr, s.pos.z - 0.2), max: new THREE.Vector3(s.pos.x + 0.2, base + 1.92 * cr, s.pos.z + 0.2) };
    let t = rayBox(origin, dir, headB, best); if (t >= 0 && t < best) { best = t; victim = s; head = true; }
    t = rayBox(origin, dir, bodyB, best); if (t >= 0 && t < best) { best = t; victim = s; head = false; }
  }
  const hitP = origin.clone().addScaledVector(dir, best);
  const muzzle = isPlayer ? origin.clone().add(new THREE.Vector3(0.12, -0.1, 0).applyEuler(tmpE.set(player.pitch, player.yaw, 0, 'YXZ'))).addScaledVector(dir, 0.9) : origin.clone().addScaledVector(dir, 0.6);
  tracer(muzzle, hitP);
  if (victim) {
    particles(hitP, head ? 14 : 8, bloodM, head ? 3.5 : 2.5, 0.5);
    const fall = best > 25 ? Math.max(0.6, 1 - (best - 25) / 60 * (1 - range) * 2) : 1;
    damage(victim, dmg * (head ? headMul : 1) * fall, shooter, head);
  } else if (w.box) {
    const n = boxNormal(hitP, w.box); decal(hitP, n);
    particles(hitP, 6, sparkM, 3.5, 0.22); particles(hitP.clone().addScaledVector(n, 0.05), 5, dustM, 1.3, 0.7, 1.5, 3);
    if (isPlayer) noiseHit(w.box === 'ground' ? 500 : 1800, 0.06, 0.08, 1);
  }
  if (!isPlayer && player.alive) {
    const toP = player.eye.sub(origin); const along = toP.dot(dir);
    if (along > 0 && along < best) { const miss = toP.sub(dir.clone().multiplyScalar(along)).length(); if (miss < 1.5 && !victim) { noiseHit(4500, 0.07, 0.15, 6); } }
  }
}
function damage(v, amount, by, head) {
  if (!v.alive) return;
  if (NET.role === 'client' && !NET.applying) {
    // Mitspieler: Treffer nur anzeigen und an den Server melden, der entscheidet
    if (by === player) {
      if (v !== player) { hitMarker(v.hp - amount <= 0 && false, head); if (head) { beep(2400, 0.05, 0.1, 'triangle'); beep(3100, 0.08, 0.07, 'sine'); } else noiseHit(3500, 0.04, 0.35, 4); spawnDamageNum(v, amount, head); bloodSplat(v.pos); v.m.hitT = 1; }
      netSend(NET.conn, { t: 'hit', v: v.id, d: Math.round(amount * 10) / 10, h: head ? 1 : 0 });
    }
    return;
  }
  v.hp -= amount; v.lastHurt = now;
  if (v.remote && NET.role === 'host') netSend(NET.conns.get(v.id), { t: 'hurt', hp: Math.max(0, v.hp), from: [r2(by.pos.x), r2(by.pos.z)] });
  if (by.isPlayer && v !== player) { hitMarker(v.hp <= 0, head); if (head) { beep(2400, 0.05, 0.1, 'triangle'); beep(3100, 0.08, 0.07, 'sine'); } else noiseHit(3500, 0.04, 0.35, 4); }
  if (v.isPlayer) { player.regenT = 4.5; if (by !== player) showDamageDir(by.pos); $('vig').style.opacity = Math.min(1, (100 - v.hp) / 80 + 0.25); camShake = Math.max(camShake, 0.25); noiseHit(300, 0.15, 0.4, 1); }
  else {
    if (!v.target && by.alive && by.team !== v.team) { v.target = by; v.seeT = 0.15; }
    v.m.hitT = 1; v.m.hitDir = Math.random() < 0.5 ? -1 : 1;
    // Getroffen von vorne -> fällt nach hinten
    const toBy = Math.atan2(-(by.pos.x - v.pos.x), -(by.pos.z - v.pos.z));
    v.deathDir = Math.abs(angDiff(toBy, v.yaw)) < Math.PI / 2 ? 1 : -1; v.fallSide = Math.random() - 0.5;
    if (head) spawnDamageNum(v, amount, true); else if (by.isPlayer) spawnDamageNum(v, amount, false);
    bloodSplat(v.pos);
  }
  if (v.hp <= 0) kill(v, by, head);
}
const score = { b: 0, r: 0 }; const WIN = 40; let now = 0;
const STREAKS = { 2: 'DOPPELABSCHUSS', 3: 'DREIFACHABSCHUSS', 5: 'AMOKLAUF', 7: 'UNAUFHALTSAM', 10: 'LEGENDÄR' };
function kill(v, by, head) {
  v.alive = false; v.deaths++;
  if (by !== v) { by.kills++; score[by.team]++; }
  if (NET.role === 'host') bcast({ t: 'kill', v: v.id, by: by.id, h: head ? 1 : 0 });
  const nm = s => s.isPlayer ? '<span class="cy">Du</span>' : `<span class="${s.team === 'b' ? 'cb' : 'cr'}">${s.human ? '' : 'BOT '}${s.name}</span>`;
  const icon = by === v ? '💥' : head ? '🎯' : by.isPlayer ? `<small>${cur().name}</small>` : '🔫';
  feed(`${by === v ? '' : nm(by) + ' '}${icon} ${nm(v)}`);
  if (by.isPlayer && v !== player) {
    player.streak++;
    let xp = head ? 'KOPFSCHUSS +150' : 'ABSCHUSS +100';
    if (v === player.lastKiller) { xp += '<br>RACHE +50'; player.lastKiller = null; }
    xpPopup(xp); beep(880, 0.08, 0.12, 'sine'); beep(1320, 0.14, 0.1, 'sine');
    if (STREAKS[player.streak]) banner(STREAKS[player.streak]);
  }
  if (v.isPlayer) {
    v.deadT = 4.2; $('dead').style.display = 'flex'; $('killer').innerHTML = by === v ? 'Selbst erwischt' : `Getötet von ${nm(by)}`;
    player.lastKiller = by === v ? null : by; player.streak = 0; mouseDown = false; rightDown = false;
    startKillcam(by);
  } else { v.deathT = 0.001; v.respawnT = 4.5; dropGun(v); if (head) helmetPop(v); deathSound(v); }
  updateScore();
  if (score[by.team] >= WIN) endGame(by.team);
}
function updateScore() { $('sb').textContent = score.b; $('sr').textContent = score.r; document.querySelector('#sbB i').style.width = Math.min(100, score.b / WIN * 100) + '%'; document.querySelector('#sbR i').style.width = Math.min(100, score.r / WIN * 100) + '%'; }
function feed(html) { const d = document.createElement('div'); d.innerHTML = html; $('feed').prepend(d); setTimeout(() => d.remove(), 5000); while ($('feed').children.length > 6) $('feed').lastChild.remove(); }
function xpPopup(t) { const d = document.createElement('div'); d.innerHTML = t; $('xp').prepend(d); setTimeout(() => d.remove(), 1300); }
function banner(t) { const b = $('streak'); b.textContent = t; b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); beep(523, 0.12, 0.12, 'sawtooth'); beep(784, 0.25, 0.12, 'sawtooth'); }
let hitTO; function hitMarker(k, head) { const h = $('hit'); h.className = k ? 'kill' : head ? 'head' : ''; h.style.opacity = 1; h.style.transform = 'scale(1.25)'; requestAnimationFrame(() => h.style.transform = 'scale(1)'); clearTimeout(hitTO); hitTO = setTimeout(() => h.style.opacity = 0, k ? 280 : 130); }
function showDamageDir(from) {
  const a = Math.atan2(from.x - player.pos.x, from.z - player.pos.z) - player.yaw + Math.PI;
  const d = document.createElement('div');
  d.style.cssText = `position:absolute;left:-60px;top:-140px;width:120px;height:30px;transform-origin:60px 140px;transform:rotate(${-a}rad);background:radial-gradient(ellipse at center top,rgba(255,30,30,.85),transparent 70%);transition:opacity 1s`;
  $('dir').appendChild(d); setTimeout(() => d.style.opacity = 0, 400); setTimeout(() => d.remove(), 1400);
}
function showBoard(on) {
  const b = $('board'); b.style.display = on ? 'block' : 'none'; if (!on) return;
  const row = s => `<tr class="${s.isPlayer ? 'me' : ''}"><td>${s.isPlayer ? 'Du' : (s.human ? '' : 'BOT ') + s.name}</td><td>${s.kills}</td><td>${s.deaths}</td></tr>`;
  const team = t => soldiers.filter(s => s.team === t && !s.disabled).sort((a, c) => c.kills - a.kills).map(row).join('');
  b.innerHTML = (NET.role ? `<h3 style="text-align:center"><span>RAUM-CODE</span> <span style="color:#ffd54a;letter-spacing:5px">${NET.code}</span></h3>` : '') + `<div class="tb"><h3 class="cb">BLAU ${score.b}</h3><table><tr><th>Name</th><th>K</th><th>T</th></tr>${team('b')}</table></div><div class="tb"><h3 class="cr">ROT ${score.r}</h3><table><tr><th>Name</th><th>K</th><th>T</th></tr>${team('r')}</table></div>`;
}
function endGame(team) {
  if (gameOver) return; gameOver = true; if (NET.role === 'host') bcast({ t: 'end', team }); if (window.WF_TOUCH) applyLock(false); else document.exitPointerLock(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  const m = $('menu'); m.classList.remove('hide');
  m.querySelector('h1').innerHTML = team === player.team ? 'SIEG!' : 'NIEDER<br>LAGE'; endKillcam(); $('dead').style.display = 'none'; $('killcamTag').style.display = 'none';
  $('sub').innerHTML = `Blau ${score.b} : ${score.r} Rot<br>Deine Abschüsse: ${player.kills} – Tode: ${player.deaths}`;
  $('play').textContent = 'NOCHMAL';
}
function restart() {
  if (NET.role === 'client') return;
  if (NET.role === 'host') bcast({ t: 'restart' });
  gameOver = false; score.b = score.r = 0; $('sb').textContent = $('sr').textContent = 0;
  soldiers.forEach(s => { s.kills = s.deaths = 0; if (!s.remote) spawn(s); }); rebalance(); $('menu').querySelector('h1').innerHTML = 'WÜSTEN<br>FRONT'; updateScore(); $('dead').style.display = 'none';
}

// ================= Granaten =================
const nades = [];
const nadeGeo = new THREE.SphereGeometry(0.07, 14, 10), nadeM = new THREE.MeshStandardMaterial({ color: 0x4a5233, roughness: 0.6, metalness: 0.3 });
const fireM = new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.9 });
const smokeM = new THREE.MeshStandardMaterial({ color: 0x5a5148, transparent: true, opacity: 0.55, roughness: 1 });
const scorchM = new THREE.MeshBasicMaterial({ color: 0x0d0a06, transparent: true, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -4 });
function throwNade() {
  if (!player.alive || player.nades <= 0 || nadeT > 0 || player.reloading) return;
  player.nades--; updateAmmo(); nadeT = 0.6; noiseHit(2500, 0.05, 0.3, 3);
  setTimeout(() => {
    if (!player.alive) return;
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(tmpE.set(player.pitch + 0.12, player.yaw, 0, 'YXZ'));
    const m = new THREE.Mesh(nadeGeo, nadeM); m.castShadow = true; const p = player.eye.addScaledVector(dir, 0.5);
    m.position.copy(p); scene.add(m);
    const nv = dir.multiplyScalar(17).add(player.vel.clone().multiplyScalar(0.5)); nades.push({ m, v: nv, fuse: 2.2, by: player }); sendNade(p, nv, 2.2, player);
    noiseHit(600, 0.15, 0.2, 1);
  }, 220);
}
function inBox(p, r) { for (const b of boxes) if (p.x + r > b.min.x && p.x - r < b.max.x && p.y + r > b.min.y && p.y - r < b.max.y && p.z + r > b.min.z && p.z - r < b.max.z) return true; return false; }
function updateNades(dt) {
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i], p = n.m.position; n.v.y -= 15 * dt;
    for (const ax of ['x', 'y', 'z']) { const old = p[ax]; p[ax] += n.v[ax] * dt; if (inBox(p, 0.07) || (ax === 'y' && p.y < 0.07)) { p[ax] = old; n.v[ax] *= -0.35; n.v.x *= 0.75; n.v.z *= 0.75; if (Math.abs(n.v[ax]) > 1.5) noiseHit(1200, 0.04, 0.15, 2); } }
    n.m.rotation.x += n.v.length() * dt * 3;
    n.fuse -= dt; if (n.fuse <= 0) { explode(p.clone(), n.by, n.vis); scene.remove(n.m); nades.splice(i, 1); }
  }
}
function explode(p, by, vis) {
  const R = 7;
  if (!vis) for (const s of soldiers) {
    if (!s.alive) continue; const d = s.pos.distanceTo(p); if (d > R) continue;
    if (s.team === by.team && s !== by) continue;
    if (!lineOfSight(p.clone().setY(p.y + 0.3), s.eye) && d > 1.5) continue;
    damage(s, 160 * (1 - d / R) + 15, by, false);
  }
  for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 + Math.random() * 0.5, 1), fireM.clone()); m.position.copy(p).add(new THREE.Vector3((Math.random() - .5) * 1.5, Math.random() * 1.2, (Math.random() - .5) * 1.5)); scene.add(m); fx.push({ m, v: new THREE.Vector3((Math.random() - .5) * 4, Math.random() * 4, (Math.random() - .5) * 4), life: 0.35, max: 0.35, grav: -2, fire: true }); }
  for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 + Math.random() * 0.6, 1), smokeM.clone()); m.position.copy(p).add(new THREE.Vector3((Math.random() - .5) * 2, Math.random() * 1.5, (Math.random() - .5) * 2)); m.castShadow = true; scene.add(m); fx.push({ m, v: new THREE.Vector3((Math.random() - .5) * 2, 1 + Math.random() * 1.5, (Math.random() - .5) * 2), life: 2.6, max: 2.6, grav: -0.3, smoke: true }); }
  particles(p, 30, sparkM, 12, 0.6, 9, 1.2); particles(p, 20, dustM, 6, 1.2, 4, 4);
  const sc = new THREE.Mesh(new THREE.CircleGeometry(1.6, 16), scorchM); sc.rotation.x = -Math.PI / 2; sc.position.set(p.x, 0.02, p.z); scene.add(sc); decals.push(sc);
  flashLight.position.copy(p).setY(p.y + 1); flashLight.intensity = 60; flashLight.distance = 20; flashT = 0.15;
  const d = p.distanceTo(player.pos); boom(Math.min(1.2, 12 / (d + 4))); camShake = Math.max(camShake, Math.max(0, 0.8 - d / 25));
}

// ================= Bot-KI =================
const enemiesOf = s => soldiers.filter(o => o.alive && o.team !== s.team);
const DIFF = [{ err: 1.7, react: 0.6, dmg: 10 }, { err: 1, react: 0.38, dmg: 13 }, { err: 0.62, react: 0.22, dmg: 15 }];
let difficulty = +(localStorage.getItem('wf_diff') ?? 1);
const angDiff = (a, b) => ((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
function updateBot(b, dt) {
  const m = b.m;
  if (b.disabled) { m.root.visible = false; return; }
  if (!b.alive) {
    b.deathT += dt;
    m.update(dt, { dead: true, deathT: b.deathT, deathDir: b.deathDir, fallSide: b.fallSide, speed: 0 });
    m.root.position.copy(b.pos); m.root.rotation.y = b.yaw;
    b.respawnT -= dt; if (b.respawnT < 0.6) m.root.visible = Math.floor(b.respawnT * 15) % 2 === 0;
    if (b.respawnT <= 0) spawn(b);
    return;
  }
  const D = DIFF[difficulty] || DIFF[1];
  b.thinkT -= dt;
  const eye = b.eye;
  if (b.thinkT <= 0) {
    b.thinkT = 0.22 + Math.random() * 0.15;
    let best = null, bd = 1e9;
    for (const e of enemiesOf(b)) {
      const d = e.pos.distanceTo(b.pos); if (d > 60) continue;
      const toE = Math.atan2(-(e.pos.x - b.pos.x), -(e.pos.z - b.pos.z));
      const da = Math.abs(angDiff(toE, b.yaw));
      const heard = now - e.lastShotSeen < 1 && d < 38;
      if ((da < 1.4 || d < 6 || heard || e === b.target) && lineOfSight(eye, e.eye) && d < bd) { bd = d; best = e; }
    }
    if (best !== b.target) { if (best) b.seeT = D.react + Math.random() * 0.25; b.target = best; }
    if (b.target) { b.lastSeen = b.target.pos.clone(); b.lastSeenT = now; }
    // Granate auf zuletzt gesehene Position
    if (!b.target && b.lastSeen && now - b.lastSeenT > 1.2 && now - b.lastSeenT < 6 && b.nades > 0 && Math.random() < 0.06) {
      const d = b.lastSeen.distanceTo(b.pos); if (d > 7 && d < 26) { botNade(b, b.lastSeen); b.nades--; b.lastSeen = null; }
    }
    if (!b.path || b.pi >= b.path.length || Math.random() < 0.02) {
      const enemyZ = b.team === 'b' ? [-30, 10] : [-10, 30];
      const es = enemiesOf(b);
      let g;
      if (b.lastSeen && Math.random() < 0.6) g = b.lastSeen;
      else g = Math.random() < 0.5 && es.length ? es[(Math.random() * es.length) | 0].pos : randomFreePoint(...enemyZ);
      b.path = findPath(b.pos.x, b.pos.z, g.x, g.z); b.pi = 0;
    }
    b.strafe = Math.random() < 0.65 ? (Math.random() < 0.5 ? -1 : 1) : 0;
    b.crouchAim = Math.random() < 0.3;
  }
  const move = new THREE.Vector3(); let speed = b.hp < 50 ? 5.2 : 4.4, aiming = false, pitch = 0;
  if (b.target) {
    const t = b.target; const dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z, dist = Math.hypot(dx, dz);
    const want = Math.atan2(-dx, -dz);
    b.yaw += angDiff(want, b.yaw) * Math.min(1, dt * 7);
    aiming = true; speed = b.crouchAim ? 0 : 2.4;
    pitch = Math.atan2(t.eye.y - 0.3 - eye.y, dist);
    const right = new THREE.Vector3(Math.cos(b.yaw), 0, -Math.sin(b.yaw)); move.addScaledVector(right, b.strafe);
    if (dist > 22) move.add(new THREE.Vector3(dx, 0, dz).normalize());
    if (b.hp < 35) { move.add(new THREE.Vector3(-dx, 0, -dz).normalize()); speed = 3.2; } // Rückzug
    b.seeT -= dt;
    if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) b.ammo = 30; }
    else if (b.seeT <= 0 && now - b.lastFire > 0.1 && Math.abs(angDiff(want, b.yaw)) < 0.25) {
      if (b.burst <= 0 && now - b.lastFire > 0.45 + Math.random() * 0.4) b.burst = 3 + ((Math.random() * 5) | 0);
      if (b.burst > 0) {
        b.burst--; b.lastFire = now; b.lastShotSeen = now; b.ammo--; if (b.ammo <= 0) { b.reloadT = 2.2; noiseHit(1500, 0.07, Math.min(0.2, 2 / (dist + 2)), 2); }
        const aim = t.eye; aim.y -= 0.3 + Math.random() * 0.45;
        const dir = aim.sub(eye).normalize();
        const err = (0.012 + dist * 0.0016 + (t.isPlayer && Math.hypot(player.vel.x, player.vel.z) > 3 ? 0.015 : 0) + (t.isPlayer && player.crouch ? 0.006 : 0)) * D.err;
        dir.x += (Math.random() - .5) * err * 2; dir.y += (Math.random() - .5) * err * 2; dir.z += (Math.random() - .5) * err * 2; dir.normalize();
        m.muzzle.updateMatrixWorld(true); const gunPos = new THREE.Vector3().setFromMatrixPosition(m.muzzle.matrixWorld);
        const from = gunPos.distanceTo(eye) < 1.5 ? gunPos : eye;
        shoot(b, from, dir, D.dmg, 2, false); b.fireN = (b.fireN || 0) + 1;
        b.flash.visible = true; b.flash.material.rotation = Math.random() * 6; b.mflash = 0.05; m.kick = 1;
        const pd = b.pos.distanceTo(player.pos); const rel = tmpV.copy(b.pos).sub(player.pos);
        const pan = Math.max(-1, Math.min(1, (rel.x * Math.cos(player.yaw) - rel.z * Math.sin(player.yaw)) / 10));
        gunSound('rifle', Math.min(0.7, 7 / (pd + 5)), pan);
      }
    }
  } else if (b.path && b.pi < b.path.length) {
    const wp = b.path[b.pi]; const d = tmpV.set(wp.x - b.pos.x, 0, wp.z - b.pos.z); const len = d.length();
    if (len < 0.5) b.pi++; else { move.copy(d).divideScalar(len); b.yaw += angDiff(Math.atan2(-d.x, -d.z), b.yaw) * Math.min(1, dt * 6); }
    if (b.lastSeen && now - b.lastSeenT < 5) speed = 3.0; // vorsichtig anschleichen
  }
  if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed);
  b.vel.x += (move.x - b.vel.x) * Math.min(1, dt * 8); b.vel.z += (move.z - b.vel.z) * Math.min(1, dt * 8);
  const before = b.pos.clone();
  b.pos.x += b.vel.x * dt; b.pos.z += b.vel.z * dt;
  collide(b.pos, 0.35, b.pos.y, 1.8);
  b.pos.y += (groundHeight(b.pos.x, b.pos.z, b.pos.y, 0.3) - b.pos.y) * Math.min(1, dt * 12);
  if (b.pos.distanceTo(before) < speed * dt * 0.2 && move.lengthSq() > 0 && !b.target) b.path = null;
  b.crouching = aiming && b.crouchAim;
  m.update(dt, { speed: Math.hypot(b.vel.x, b.vel.z), aiming: aiming || (b.lastSeen && now - b.lastSeenT < 5), crouch: b.crouching, pitch, reload: b.reloadT > 0 ? 1 - b.reloadT / 2.2 : -1 });
  if (b.mflash !== undefined) { b.mflash -= dt; if (b.mflash <= 0) b.flash.visible = false; }
  m.root.position.copy(b.pos); m.root.rotation.y = b.yaw;
  b.tag.visible = b.team === player.team; b.aimPitch = pitch;
}
function botNade(b, target) {
  const from = b.eye; const d = target.clone().sub(from); const horiz = Math.hypot(d.x, d.z);
  const T = Math.max(0.7, horiz / 13); const v = new THREE.Vector3(d.x / T, (d.y + 0.5 * 15 * T * T) / T, d.z / T);
  const m = new THREE.Mesh(nadeGeo, nadeM); m.castShadow = true; m.position.copy(from); scene.add(m);
  nades.push({ m, v, fuse: T + 0.9, by: b }); noiseHit(600, 0.15, 0.1, 1); sendNade(from, v, T + 0.9, b);
  if (b.team !== player.team && player.alive && target.distanceTo(player.pos) < 9) feed('<span class="cr">⚠ Granate!</span>');
}

// ================= Mehrspieler (PeerJS, P2P – wer den Raum erstellt ist der Server und steuert die Bots) =================
const NET = { role: null, peer: null, conns: new Map(), conn: null, code: '', myId: 'h', sendT: 0, snapT: 0, fire: 0, byId: new Map(), applying: false, nextId: 1 };
const PEER_OPTS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };
const PEER_PREFIX = 'wuestenfront-v1-';
let myName = localStorage.getItem('wf_name') || ((window.LANG === 'en' ? 'Player' : 'Spieler') + Math.floor(Math.random() * 900 + 100)); localStorage.setItem('wf_name', myName);
player.id = 'h'; bots.forEach((b, i) => { b.id = 'b' + i; NET.byId.set(b.id, b); });
const sById = id => id === NET.myId ? player : NET.byId.get(id);
const r2 = v => Math.round(v * 100) / 100;
function mpStat(t, cls) { const e = $('mpstat'); if (e) { e.innerHTML = t; e.className = cls || ''; } }
// Raum-Code gross im Menue und klein im Spiel anzeigen (eigene Felder, damit Meldungen ihn nicht ueberschreiben)
function showRoomCode(on) {
  for (const id of ['mproom', 'roomtag']) { const e = $(id); if (!e) continue; e.querySelector('.code').textContent = on ? NET.code : ''; e.classList.toggle('on', on); }
  $('mpcopy').onclick = () => { navigator.clipboard?.writeText(joinLink(NET.code)); $('mpcopy').textContent = 'KOPIERT ✓'; };
}
function netSend(conn, msg) { try { if (conn && conn.open) conn.send(msg); } catch (e) {} }
function bcast(msg, except) { for (const [id, c] of NET.conns) if (id !== except) netSend(c, msg); }

function addRemote(id, name, team) {
  if (NET.byId.has(id)) return NET.byId.get(id);
  const s = new Soldier(team, name); s.id = id; s.human = true; s.remote = true;
  s.m.root.remove(s.tag); s.tag = nameSprite(name, team === 'b' ? '#6fb8ff' : '#ff6a6a'); s.tag.position.y = 2.15; s.m.root.add(s.tag);
  s.gunKey = 'ar'; s.net = { tp: new THREE.Vector3(0, 0, 0), yaw: 0, pitch: 0, c: false, spd: 0, fire: 0, a: false };
  s.alive = false; s.deathT = 9; s.m.root.visible = false; s.fireSeen = -1;
  soldiers.push(s); NET.byId.set(id, s); giveGun(s);
  return s;
}
function removeRemote(id) {
  const s = NET.byId.get(id); if (!s || !s.remote) return;
  scene.remove(s.m.root); soldiers.splice(soldiers.indexOf(s), 1); NET.byId.delete(id);
  for (const o of soldiers) if (o.target === s) o.target = null;
  feed(`<span class="${s.team === 'b' ? 'cb' : 'cr'}">${s.name}</span> hat das Spiel verlassen`);
}
// Bots ab- oder anschalten: Teamgröße = eingestellte Bot-Anzahl (eigenes Team + du selbst), Mitspieler ersetzen Bots
function rebalance() {
  if (NET.role === 'client') return;
  for (const t of ['b', 'r']) {
    const humans = soldiers.filter(s => (s.isPlayer || s.human) && s.team === t).length;
    const tb = bots.filter(b => b.team === t); const active = Math.max(0, (t === player.team ? botsOwn + 1 : botsEnemy) - humans);
    tb.forEach((b, i) => {
      if (i < active && b.disabled) { b.disabled = false; if (started) spawn(b); }
      else if (i >= active && !b.disabled) { b.disabled = true; b.alive = false; b.m.root.visible = false; }
    });
  }
}
let botsOwn = 4, botsEnemy = 5, teamPref = localStorage.getItem('wf_team') || 'a';
{ const rd = (k, def) => { const v = parseInt(localStorage.getItem(k), 10); return v >= 0 && v <= 10 ? v : def; }; botsOwn = rd('wf_bots_own', 4); botsEnemy = rd('wf_bots_enemy', 5); }
// Mitspieler wechselt das Team: Figur in der neuen Farbe neu bauen
function switchRemote(id, team) {
  const s = NET.byId.get(id); if (!s || !s.remote || s.team === team) return;
  scene.remove(s.m.root); soldiers.splice(soldiers.indexOf(s), 1); NET.byId.delete(id);
  for (const o of soldiers) if (o.target === s) o.target = null;
  const n = addRemote(id, s.name, team); n.kills = s.kills; n.deaths = s.deaths;
  feed(`<span class="${team === 'b' ? 'cb' : 'cr'}">${s.name}</span> hat das Team gewechselt`);
}
// Eigenes Team wählen (im Menü, auch während des Spiels)
function chooseTeam(team) {
  if (player.team === team) return;
  setMyTeam(team); for (const o of soldiers) if (o.target === player) o.target = null;
  if (NET.role === 'client') { netSend(NET.conn, { t: 'team', team }); mpStat(`Du bist jetzt in Team <b class="${team === 'b' ? 'cb' : 'cr'}">${team === 'b' ? 'BLAU' : 'ROT'}</b>.`, 'ok'); }
  else { if (NET.role === 'host') bcast({ t: 'team', id: 'h', team }); rebalance(); }
  if (started && !gameOver && player.alive) spawn(player);
}
function showTeamSize() { const e = $('tagline'); if (e) e.textContent = `TEAM-DEATHMATCH · ${botsOwn + 1} GEGEN ${botsEnemy}`; }
function revive(s) { s.alive = true; s.hp = 100; s.deathT = 0; s.m.reset(); s.m.root.visible = !s.disabled; }
function setMyTeam(team) {
  if (player.team === team) return;
  player.team = team; scene.remove(player.m.root);
  player.m = createSoldier(team); player.m.root.visible = false; scene.add(player.m.root);
  player.flash = makeFlash(); player.flash.scale.setScalar(0.45); player.m.muzzle.add(player.flash); giveGun(player);
}
function makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 4; i++) c += A[(Math.random() * A.length) | 0]; return c; }
function joinLink(code) { if (window.WF_INVITE) { try { const l = window.WF_INVITE(code); if (l) return l; } catch (e) {} } return location.origin + location.pathname + '?join=' + code; }

// ---------- Raum erstellen (Server) ----------
// Laeuft das Spiel in der Pause weiter? Nur wenn wirklich andere Spieler dabei sind
function netActive() { return NET.role === 'client' || NET.conns.size > 0; }
function dropPeer(peer) { if (NET.peer === peer) NET.peer = null; peer.destroy(); }
function hostRoom() {
  if (NET.role || NET.hosting) return;
  if (NET.peer) dropPeer(NET.peer);
  if (typeof Peer === 'undefined') { mpStat('Mehrspieler-Bibliothek nicht geladen – Internet prüfen.', 'bad'); return; }
  NET.hosting = true; NET.code = makeCode(); mpStat('Raum wird erstellt …');
  const peer = new Peer(PEER_PREFIX + NET.code, PEER_OPTS); NET.peer = peer;
  peer.on('open', () => {
    NET.role = 'host';
    showRoomCode(true); mpStat('Freunde geben den Code ein oder öffnen den Link. Dann klick auf SPIELEN.', 'ok');
    $('mpbox').classList.add('on');
  });
  peer.on('error', e => { if (e.type === 'unavailable-id') { NET.hosting = false; dropPeer(peer); hostRoom(); return; } if (!NET.role) { NET.hosting = false; dropPeer(peer); } mpStat('Fehler: ' + (e.type || e.message), 'bad'); });
  peer.on('connection', conn => {
    conn.on('data', d => hostRecv(conn, d));
    conn.on('close', () => { if (!conn.wid) return; NET.conns.delete(conn.wid); bcast({ t: 'leave', id: conn.wid }); removeRemote(conn.wid); rebalance(); mpCount(); });
  });
}
function mpCount() { if (NET.role === 'host') $('mpn') && ($('mpn').textContent = (NET.conns.size + 1) + ' Spieler'); }
function hostRecv(conn, d) {
  if (!d || !d.t) return;
  if (d.t === 'hello') {
    if (conn.wid) return;
    const id = 'p' + (NET.nextId++); conn.wid = id;
    const hb = soldiers.filter(s => (s.isPlayer || s.human) && s.team === 'b').length, hr = soldiers.filter(s => (s.isPlayer || s.human) && s.team === 'r').length;
    const team = d.team === 'b' || d.team === 'r' ? d.team : hr <= hb ? 'r' : 'b';
    const name = String(d.name || 'Spieler').slice(0, 14);
    const s = addRemote(id, name, team); NET.conns.set(id, conn);
    if (!started) { started = true; soldiers.forEach(s2 => { if (!s2.remote) spawn(s2); }); }
    rebalance();
    netSend(conn, { t: 'welcome', id, team, map: MAPID, diff: difficulty,
      bots: bots.map(b => [b.id, b.gunKey]),
      humans: [{ id: 'h', name: myName, team: player.team }].concat(soldiers.filter(o => o.remote && o !== s).map(o => ({ id: o.id, name: o.name, team: o.team }))),
      score: [score.b, score.r] });
    bcast({ t: 'join', id, name, team }, id);
    feed(`<span class="${team === 'b' ? 'cb' : 'cr'}">${name}</span> ist beigetreten`); mpCount();
    return;
  }
  const s = NET.byId.get(conn.wid); if (!s) return;
  if (d.t === 's') {
    const n = s.net; n.tp.set(d.x, d.y, d.z); n.yaw = d.yw; n.pitch = d.p; n.c = d.c; n.spd = d.s; n.fire = d.f;
    if (d.g && d.g !== s.gunKey && ALL[d.g]) { s.gunKey = d.g; giveGun(s); }
    if (d.a && !s.alive && s.deathT > 1) { s.pos.copy(n.tp); revive(s); }
    if (s.alive && now - (s.lastHurt || -9) > 4.6 && d.h > s.hp) s.hp = Math.min(100, d.h);
  } else if (d.t === 'hit') {
    const v = sById(d.v); if (!v || !v.alive || v.disabled) return;
    damage(v, Math.max(0, Math.min(250, +d.d || 0)), s, !!d.h);
  } else if (d.t === 'team') {
    if (d.team !== 'b' && d.team !== 'r') return;
    switchRemote(conn.wid, d.team); bcast({ t: 'team', id: conn.wid, team: d.team }, conn.wid); rebalance();
  } else if (d.t === 'nade') {
    bcast(d, conn.wid); visualNade(d, s);
  }
}
function entState(s) {
  const n = s.remote ? s.net : null;
  return [s.id, r2(s.pos.x), r2(s.pos.y), r2(s.pos.z), r2(s.yaw), r2(s.isPlayer ? s.pitch : n ? n.pitch : (s.aimPitch || 0)),
    s.isPlayer ? (s.crouch ? 1 : 0) : n ? (n.c ? 1 : 0) : (s.crouching ? 1 : 0), r2(Math.hypot(s.vel.x, s.vel.z) || (n ? n.spd : 0)),
    s.alive ? 1 : 0, s.isPlayer ? cur().key : s.gunKey, s.isPlayer ? NET.fire : n ? n.fire : (s.fireN || 0), s.disabled ? 1 : 0, s.kills, s.deaths,
    s.reloadT > 0 ? 1 : 0];
}
function hostSnap() {
  const all = soldiers.map(entState);
  for (const [id, c] of NET.conns) netSend(c, { t: 'snap', e: all.filter(e => e[0] !== id), sc: [score.b, score.r] });
}

// ---------- Beitreten (Mitspieler) ----------
function joinRoom(code) {
  code = String(code || '').trim().toUpperCase(); if (code.length < 4) { mpStat('Bitte den 4-stelligen Code eingeben.', 'bad'); return; }
  if (NET.role === 'client') return;
  if (NET.hosting) { // eigener (automatischer) Raum: verlassen, wenn noch niemand drin ist
    if (code === NET.code) { mpStat('Das ist dein eigener Raum.', 'bad'); return; }
    if (NET.conns.size) { mpStat('In deinem Raum sind schon Mitspieler.', 'bad'); return; }
    location.href = location.pathname + '?join=' + encodeURIComponent(code) + location.hash; return;
  }
  if (NET.peer) dropPeer(NET.peer);
  if (typeof Peer === 'undefined') { mpStat('Mehrspieler-Bibliothek nicht geladen – Internet prüfen.', 'bad'); return; }
  mpStat('Verbinde mit Raum ' + code + ' …'); NET.code = code;
  const peer = new Peer(PEER_OPTS); NET.peer = peer;
  peer.on('open', () => {
    const conn = peer.connect(PEER_PREFIX + code, { reliable: true }); NET.conn = conn;
    const to = setTimeout(() => { if (NET.peer === peer && NET.role !== 'client') { dropPeer(peer); mpStat('Raum nicht gefunden. Code richtig? Ist der Ersteller noch im Spiel?', 'bad'); } }, 9000);
    conn.on('open', () => { netSend(conn, { t: 'hello', name: myName, team: teamPref }); });
    conn.on('data', d => { clearTimeout(to); clientRecv(d); });
    conn.on('close', () => { if (NET.role === 'client') { showRoomCode(false); mpStat('Verbindung zum Raum verloren.', 'bad'); feed('<span class="cr">Verbindung zum Raum verloren</span>'); setTimeout(() => { location.href = location.pathname + location.hash; }, 2500); } });
  });
  peer.on('error', e => { if (NET.peer !== peer) return; if (!NET.role) dropPeer(peer); mpStat(e.type === 'peer-unavailable' ? 'Raum ' + code + ' nicht gefunden.' : 'Fehler: ' + (e.type || e.message), 'bad'); });
}
function clientRecv(d) {
  if (!d || !d.t) return;
  if (d.t === 'welcome') {
    if (d.map !== MAPID) { localStorage.setItem('wf_map', d.map); location.href = location.pathname + '?join=' + NET.code + location.hash; return; }
    NET.role = 'client'; NET.myId = d.id; player.id = d.id; difficulty = d.diff;
    setMyTeam(d.team); for (const id of ['bown', 'benemy']) $(id).disabled = true; // Bots stellt der Raum-Ersteller ein
    for (const [id, gk] of d.bots) { const b = NET.byId.get(id); if (b && gk !== b.gunKey) { b.gunKey = gk; giveGun(b); } }
    for (const b of bots) { b.alive = false; b.deathT = 9; b.m.root.visible = false; }
    for (const h of d.humans) addRemote(h.id, h.name, h.team);
    score.b = d.score[0]; score.r = d.score[1]; updateScore();
    showRoomCode(true); mpStat(`Verbunden mit Raum <b class="code">${NET.code}</b> – du bist in Team <b class="${d.team === 'b' ? 'cb' : 'cr'}">${d.team === 'b' ? 'BLAU' : 'ROT'}</b>. Klick auf SPIELEN!`, 'ok');
    $('mpbox').classList.add('on'); $('play').textContent = 'SPIELEN';
    return;
  }
  if (NET.role !== 'client') return;
  if (d.t === 'snap') {
    for (const e of d.e) {
      const s = NET.byId.get(e[0]); if (!s) continue;
      if (!s.net) s.net = { tp: new THREE.Vector3(), yaw: 0, pitch: 0, c: false, spd: 0, fire: 0 };
      const n = s.net; n.tp.set(e[1], e[2], e[3]); n.yaw = e[4]; n.pitch = e[5]; n.c = !!e[6]; n.spd = e[7]; n.fire = e[10]; n.rel = !!e[14];
      s.disabled = !!e[11]; s.kills = e[12]; s.deaths = e[13];
      if (e[9] !== s.gunKey && ALL[e[9]]) { s.gunKey = e[9]; giveGun(s); }
      if (e[8] && !s.alive && !s.disabled) { s.pos.copy(n.tp); s.yaw = n.yaw; revive(s); s.fireSeen = n.fire; }
      else if (!e[8] && s.alive) { s.alive = false; s.deathT = 0.001; }
    }
    if (score.b !== d.sc[0] || score.r !== d.sc[1]) { score.b = d.sc[0]; score.r = d.sc[1]; updateScore(); }
  } else if (d.t === 'hurt') {
    if (!player.alive) return;
    player.hp = d.hp; player.regenT = 4.5; showDamageDir(new THREE.Vector3(d.from[0], 0, d.from[1]));
    $('vig').style.opacity = Math.min(1, (100 - player.hp) / 80 + 0.25); camShake = Math.max(camShake, 0.25); noiseHit(300, 0.15, 0.4, 1);
  } else if (d.t === 'kill') {
    const v = sById(d.v), by = sById(d.by); if (!v || !by) return;
    if (v === player && !player.alive) return;
    if (v !== player && !v.alive && v.deathT > 0.01) { by.kills++; return; }
    NET.applying = true; v.hp = 0;
    if (v !== player) { const toBy = Math.atan2(-(by.pos.x - v.pos.x), -(by.pos.z - v.pos.z)); v.deathDir = Math.abs(angDiff(toBy, v.yaw)) < Math.PI / 2 ? 1 : -1; v.fallSide = Math.random() - 0.5; }
    kill(v, by, d.h); NET.applying = false;
  } else if (d.t === 'join') { addRemote(d.id, d.name, d.team); feed(`<span class="${d.team === 'b' ? 'cb' : 'cr'}">${d.name}</span> ist beigetreten`); }
  else if (d.t === 'leave') removeRemote(d.id);
  else if (d.t === 'team') switchRemote(d.id, d.team);
  else if (d.t === 'nade') visualNade(d, sById(d.by));
  else if (d.t === 'end') { if (!gameOver) endGame(d.team); }
  else if (d.t === 'restart') { gameOver = false; score.b = score.r = 0; soldiers.forEach(s => { s.kills = s.deaths = 0; }); updateScore(); $('menu').querySelector('h1').innerHTML = 'WÜSTEN<br>FRONT'; $('dead').style.display = 'none'; $('play').textContent = 'SPIELEN'; spawn(player); }
}
function clientSend() {
  const p = player;
  netSend(NET.conn, { t: 's', x: r2(p.pos.x), y: r2(p.pos.y), z: r2(p.pos.z), yw: r2(p.yaw), p: r2(p.pitch), c: p.crouch ? 1 : 0, s: r2(Math.hypot(p.vel.x, p.vel.z)), a: p.alive ? 1 : 0, g: cur().key, f: NET.fire, h: Math.round(p.hp) });
}
function netTick(dt) {
  if (!NET.role) return;
  if (NET.role === 'host') { NET.snapT -= dt; if (NET.snapT <= 0) { NET.snapT = 1 / 15; hostSnap(); } }
  else { NET.sendT -= dt; if (NET.sendT <= 0) { NET.sendT = 1 / 20; clientSend(); } }
}
// Andere Spieler (und beim Mitspieler auch die Bots) aus den Netzdaten darstellen
const _ue = new THREE.Euler();
function updateRemote(s, dt) {
  const n = s.net, m = s.m; if (!n) { m.root.visible = false; return; }
  if (s.disabled) { m.root.visible = false; return; }
  if (!s.alive) {
    s.deathT += dt;
    m.update(dt, { dead: true, deathT: s.deathT, deathDir: s.deathDir || 1, fallSide: s.fallSide || 0, speed: 0 });
    m.root.position.copy(s.pos); m.root.rotation.y = s.yaw; return;
  }
  const k = Math.min(1, dt * 12);
  if (s.pos.distanceTo(n.tp) > 4) s.pos.copy(n.tp); else s.pos.lerp(n.tp, k);
  s.yaw += angDiff(n.yaw, s.yaw) * k;
  s.vel.set(0, 0, 0); s.crouch = n.c;
  if (s.fireSeen < 0) s.fireSeen = n.fire;
  if (n.fire > s.fireSeen) { s.fireSeen = n.fire; remoteShot(s); }
  m.update(dt, { speed: n.spd, aiming: true, crouch: n.c, pitch: n.pitch, reload: n.rel ? 0.5 : -1 });
  if (s.mflash !== undefined) { s.mflash -= dt; if (s.mflash <= 0) s.flash.visible = false; }
  m.root.position.copy(s.pos); m.root.rotation.y = s.yaw; m.root.visible = true;
  if (s.tag) s.tag.visible = s.team === player.team;
}
function remoteShot(s) {
  s.lastShotSeen = now; s.flash.visible = true; s.flash.material.rotation = Math.random() * 6; s.mflash = 0.05; s.m.kick = 1;
  const eye = s.eye, dir = new THREE.Vector3(0, 0, -1).applyEuler(_ue.set(s.net.pitch, s.yaw, 0, 'YXZ'));
  const w = rayWorld(eye, dir, 200);
  s.m.muzzle.updateMatrixWorld(true); const mz = new THREE.Vector3().setFromMatrixPosition(s.m.muzzle.matrixWorld);
  tracer(mz.distanceTo(eye) < 1.5 ? mz : eye, eye.clone().addScaledVector(dir, w.t));
  const pd = s.pos.distanceTo(player.pos), rel = tmpV.copy(s.pos).sub(player.pos);
  const pan = Math.max(-1, Math.min(1, (rel.x * Math.cos(player.yaw) - rel.z * Math.sin(player.yaw)) / 10));
  gunSound(ALL[s.gunKey] ? ALL[s.gunKey].sound : 'rifle', Math.min(0.7, 7 / (pd + 5)), pan);
}
function sendNade(from, v, fuse, by) {
  if (!NET.role) return;
  const msg = { t: 'nade', p: [r2(from.x), r2(from.y), r2(from.z)], v: [r2(v.x), r2(v.y), r2(v.z)], f: fuse, by: by.id };
  if (NET.role === 'host') bcast(msg); else netSend(NET.conn, msg);
}
function visualNade(d, by) {
  const m = new THREE.Mesh(nadeGeo, nadeM); m.castShadow = true; m.position.set(...d.p); scene.add(m);
  nades.push({ m, v: new THREE.Vector3(...d.v), fuse: d.f, by: by || player, vis: true });
}
// Menü-Knöpfe
{
  const bot = (id, get, set, key) => { const s = $(id), o = $(id + 'v'); s.value = get(); o.textContent = get(); s.oninput = () => { set(+s.value); o.textContent = s.value; localStorage.setItem(key, s.value); rebalance(); showTeamSize(); }; };
  bot('bown', () => botsOwn, v => botsOwn = v, 'wf_bots_own'); bot('benemy', () => botsEnemy, v => botsEnemy = v, 'wf_bots_enemy');
  const tb = document.querySelectorAll('#teamsel button');
  tb.forEach(b => { b.classList.toggle('on', b.dataset.v === teamPref); b.onclick = () => { teamPref = b.dataset.v; localStorage.setItem('wf_team', teamPref); tb.forEach(x => x.classList.toggle('on', x === b)); if (teamPref !== 'a') chooseTeam(teamPref); }; });
  if (teamPref === 'r') setMyTeam('r');
  rebalance(); showTeamSize();
  const nm = $('mpname'); if (nm) { nm.value = myName; nm.oninput = () => { myName = nm.value.trim().slice(0, 14) || 'Spieler'; localStorage.setItem('wf_name', myName); }; }
  $('mphost') && ($('mphost').onclick = hostRoom);
  $('mpjoin') && ($('mpjoin').onclick = () => joinRoom($('mpcode').value));
  $('mpcode') && ($('mpcode').onkeydown = e => { if (e.key === 'Enter') joinRoom($('mpcode').value); });
  const jc = new URLSearchParams(location.search).get('join');
  if (jc) { $('mpcode').value = jc; setTimeout(() => joinRoom(jc), 300); }
}

// ================= Treffer- & Todes-Effekte =================
const dmgNums = [];
function spawnDamageNum(v, amount, head) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
  x.font = `900 ${head ? 46 : 38}px Segoe UI, Arial`; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#000c';
  const t = Math.round(amount); x.strokeText(t, 64, 46); x.fillStyle = head ? '#ffd54a' : '#ffffff'; x.fillText(t, 64, 46);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(0.8, 0.4, 1); s.renderOrder = 20; s.position.copy(v.pos).add(new THREE.Vector3((Math.random() - .5) * 0.5, 1.9, (Math.random() - .5) * 0.5)); scene.add(s);
  dmgNums.push({ s, life: 0.9, vy: 1.2 });
}
const bloodDecalM = new THREE.MeshBasicMaterial({ color: 0x5a0606, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false });
function bloodSplat(p) {
  if (NO_BLOOD) return;
  const r = 0.15 + Math.random() * 0.25; const d = new THREE.Mesh(new THREE.CircleGeometry(r, 10), bloodDecalM);
  d.rotation.x = -Math.PI / 2; d.position.set(p.x + (Math.random() - .5) * 0.8, p.y + 0.015, p.z + (Math.random() - .5) * 0.8); d.scale.x = 0.6 + Math.random() * 0.8; scene.add(d); decals.push(d);
  if (decals.length > 90) scene.remove(decals.shift());
}
const drops = [];
function dropGun(v) {
  const src = v.m.gunPivot; if (!src.children.length) return;
  src.updateMatrixWorld(true);
  const g = new THREE.Group(); for (const c of src.children) if (c !== v.m.muzzle) g.add(c.clone(true));
  src.matrixWorld.decompose(g.position, g.quaternion, g.scale); scene.add(g);
  drops.push({ g, v: new THREE.Vector3((Math.random() - .5) * 2, 1.5, (Math.random() - .5) * 2).add(v.vel.clone().multiplyScalar(0.5)), spin: new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 4 - 2, Math.random() * 6 - 3), life: 5, rest: false });
}
function helmetPop(v) {
  const h = v.m.helm; h.updateMatrixWorld(true); const g = h.clone(); h.matrixWorld.decompose(g.position, g.quaternion, g.scale); scene.add(g); h.visible = false;
  drops.push({ g, v: new THREE.Vector3((Math.random() - .5) * 3, 3.5, (Math.random() - .5) * 3), spin: new THREE.Vector3(8, 3, 5), life: 4, rest: false, helmet: v });
  noiseHit(2200, 0.12, 0.25, 4); beep(1700, 0.1, 0.06, 'triangle');
}
function deathSound(v) {
  const d = v.pos.distanceTo(player.pos); const vol = Math.min(0.35, 4 / (d + 3));
  noiseHit(260, 0.25, vol, 1); noiseHit(140, 0.3, vol, 1, 0.45); // Körper fällt
}
function updateDrops(dt) {
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]; d.life -= dt;
    if (!d.rest) {
      d.v.y -= 14 * dt; d.g.position.addScaledVector(d.v, dt);
      d.g.rotation.x += d.spin.x * dt; d.g.rotation.y += d.spin.y * dt; d.g.rotation.z += d.spin.z * dt;
      const gh = groundHeight(d.g.position.x, d.g.position.z, d.g.position.y, 0.1) + 0.04;
      if (d.g.position.y < gh) { d.g.position.y = gh; d.v.y *= -0.3; d.v.x *= 0.5; d.v.z *= 0.5; d.spin.multiplyScalar(0.4); if (Math.abs(d.v.y) < 0.6) { d.rest = true; d.g.rotation.x = d.g.rotation.z = Math.PI / 2 * Math.round(d.g.rotation.z / (Math.PI / 2)); d.g.rotation.x = 0; } noiseHit(1800, 0.05, 0.08, 3); }
    }
    if (d.life <= 0) { scene.remove(d.g); if (d.helmet) d.helmet.m.helm.visible = true; drops.splice(i, 1); }
  }
  for (let i = dmgNums.length - 1; i >= 0; i--) { const n = dmgNums[i]; n.life -= dt; n.s.position.y += n.vy * dt; n.vy *= 0.92; n.s.material.opacity = Math.min(1, n.life * 2.5); if (n.life <= 0) { scene.remove(n.s); dmgNums.splice(i, 1); } }
}

// ================= Killcam =================
let killcam = null;
function startKillcam(by) {
  const p = player;
  const toBy = Math.atan2(-(by.pos.x - p.pos.x), -(by.pos.z - p.pos.z));
  p.deathDir = Math.abs(angDiff(toBy, p.yaw)) < Math.PI / 2 ? 1 : -1; p.fallSide = Math.random() - 0.5;
  p.m.reset(); p.m.root.visible = true; p.m.root.position.copy(p.pos); p.m.root.rotation.y = p.yaw; p.deathT = 0;
  killcam = { by: by === p ? null : by, t: 0, from: camera.position.clone() }; $('killcamTag').style.display = killcam.by ? 'block' : 'none'; $('hud').classList.add('hide');
  $('scope').style.display = 'none'; $('killcamTag').style.display = killcam.by ? 'block' : 'none'; $('hud').classList.add('hide');
}
function updateKillcam(dt) {
  const p = player, k = killcam; if (!k) return;
  k.t += dt; p.deathT += dt;
  p.m.update(dt, { dead: true, deathT: p.deathT, deathDir: p.deathDir, fallSide: p.fallSide, speed: 0 });
  p.m.root.position.copy(p.pos); p.m.root.rotation.y = p.yaw;
  const look = k.by ? k.by.pos.clone().setY(k.by.pos.y + 1.4) : p.pos.clone().setY(p.pos.y + 0.5);
  // Kamera fährt vom Kopf nach hinten-oben und schaut auf den Gegner
  const e = Math.min(1, k.t / 1.1), ee = 1 - Math.pow(1 - e, 3);
  const dirToK = look.clone().sub(p.pos).setY(0); if (dirToK.lengthSq() < 0.01) dirToK.set(0, 0, -1); dirToK.normalize();
  const side = new THREE.Vector3(-dirToK.z, 0, dirToK.x);
  const target = p.pos.clone().addScaledVector(dirToK, -3.2).addScaledVector(side, 1.4).add(new THREE.Vector3(0, 2.4, 0));
  // nicht in Wände fahren
  const o = p.pos.clone().setY(p.pos.y + 1.4), d = target.clone().sub(o), len = d.length(); d.normalize();
  const hit = rayWorld(o, d, len); const safe = o.clone().addScaledVector(d, Math.max(0.3, hit.t - 0.3));
  camera.position.lerpVectors(k.from, safe, ee);
  const m = new THREE.Matrix4().lookAt(camera.position, k.t < 0.4 ? p.pos.clone().setY(p.pos.y + 1) : look, new THREE.Vector3(0, 1, 0));
  const q = new THREE.Quaternion().setFromRotationMatrix(m); camera.quaternion.slerp(q, Math.min(1, dt * 5));
  camera.fov += ((k.by ? 55 : 70) - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix();
  if (k.by && k.by.tag) k.by.tag.visible = true;
}
function endKillcam() { killcam = null; player.m.root.visible = false; $('killcamTag').style.display = 'none'; if (started) $('hud').classList.remove('hide'); }

// ================= Spieler-Update =================
let camShake = 0;
const ease = t => t * t * (3 - 2 * t);
const seg = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
function updatePlayer(dt) {
  const p = player;
  if (!p.alive) {
    p.deadT -= dt; updateKillcam(dt); $('respt').textContent = 'Wiedereinstieg in ' + Math.max(0, Math.ceil(p.deadT));
    $('scope').style.display = 'none';
    if (p.deadT <= 0) { $('dead').style.display = 'none'; $('vig').style.opacity = 0; endKillcam(); spawn(p); }
    return;
  }
  const w = cur(), vm = w.model;
  const fwd = (keys[BIND.fwd] ? 1 : 0) - (keys[BIND.back] ? 1 : 0) + stick.y, side = (keys[BIND.right] ? 1 : 0) - (keys[BIND.left] ? 1 : 0) + stick.x;
  const sprint = keys[BIND.sprint] && fwd > 0 && p.ads < 0.3 && !p.crouch && !mouseDown;
  let speed = (p.crouch ? 2.3 : sprint ? 7.4 : 5.0) * w.move; if (p.ads > 0.5) speed *= 0.6;
  const wish = new THREE.Vector3(side, 0, -fwd); if (wish.lengthSq() > 1) wish.normalize(); if (wish.lengthSq()) wish.applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw).multiplyScalar(speed);
  const accel = p.onGround ? 12 : 2.5;
  p.vel.x += (wish.x - p.vel.x) * Math.min(1, dt * accel); p.vel.z += (wish.z - p.vel.z) * Math.min(1, dt * accel);
  p.vel.y -= 16 * dt;
  p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
  const h = p.crouch ? 1.2 : 1.8;
  collide(p.pos, 0.35, p.pos.y, h);
  p.pos.y += p.vel.y * dt;
  const gh = groundHeight(p.pos.x, p.pos.z, p.pos.y - p.vel.y * dt, 0.3);
  if (p.pos.y <= gh) { if (!p.onGround && p.vel.y < -5) { camShake = Math.max(camShake, 0.12); noiseHit(500, 0.12, 0.35, 1); landKick = 1; } p.pos.y = gh; p.vel.y = 0; p.onGround = true; }
  else if (p.pos.y - gh > 0.05) p.onGround = false;
  for (const b of boxes) if (p.vel.y > 0 && p.pos.x > b.min.x && p.pos.x < b.max.x && p.pos.z > b.min.z && p.pos.z < b.max.z && p.pos.y + h > b.min.y && p.pos.y < b.min.y) { p.vel.y = 0; p.pos.y = b.min.y - h; }
  p.eyeH += ((p.crouch ? 1.1 : 1.65) - p.eyeH) * Math.min(1, dt * 12);
  // Zielen / Feuer
  const canAds = rightDown && (!CS2 || (w.key !== 'pistol' && !w.pellets)) && !p.reloading && !sprint && p.switching <= 0 && p.boltT <= 0.15 && nadeT <= 0;
  p.ads += ((canAds ? 1 : 0) - p.ads) * Math.min(1, dt * w.adsTime);
  fireCD -= dt; if (mouseDown && w.auto) tryFire(false);
  if (p.reloading > 0) { p.reloading -= dt; if (p.reloading <= 0) { const need = w.mag - w.ammo, take = Math.min(need, w.res); w.ammo += take; w.res -= take; p.reloading = 0; updateAmmo(); } }
  if (p.switching > 0) p.switching -= dt;
  if (nadeT > 0) nadeT -= dt;
  if (p.boltT > 0) { p.boltT -= dt * 1.0; if (p.boltT <= 0.45 && !p.boltEjected) { ejectCasing(vm); p.boltEjected = true; } if (p.boltT <= 0) { p.boltT = 0; p.boltEjected = false; } }
  if (w.ammo === 0 && w.res > 0 && !p.reloading && fireCD < -0.25 && p.boltT <= 0) startReload();
  const rec = Math.min(1, dt * (mouseDown && w.auto ? 3 : 7));
  const rp = p.recoilP * rec, rcy = p.recoilY * rec;
  p.pitch -= rp; p.yaw -= rcy; p.recoilP -= rp; p.recoilY -= rcy;
  p.spreadAdd = Math.max(0, p.spreadAdd - dt * 0.12);
  if (p.sprayT > 0) { p.sprayT -= dt; } else { p.sprayN = Math.max(0, p.sprayN - dt * 30); if (p.sprayN < 1) p.sprayN = 0; p.sprayN = Math.floor(p.sprayN); }
  { const back = Math.min(1, dt * (p.sprayT > 0 ? 4 : 9)); p.punchP -= p.punchP * back; p.punchY -= p.punchY * back; p.punchS += (p.punchP - p.punchS) * Math.min(1, dt * 30); p.punchSY += (p.punchY - p.punchSY) * Math.min(1, dt * 30); }
  p.regenT -= dt; if (p.regenT <= 0 && p.hp < 100) { p.hp = Math.min(100, p.hp + dt * 25); $('vig').style.opacity = Math.max(0, (100 - p.hp) / 120); }
  $('hpn').textContent = Math.ceil(p.hp); $('hpf').style.width = p.hp + '%'; $('hpf').style.background = p.hp < 35 ? '#ff4a4a' : '';
  // Kamera
  const spd = Math.hypot(p.vel.x, p.vel.z);
  if (p.onGround) { p.bobT += dt * spd * (sprint ? 1.75 : 2.1); if (Math.floor(p.bobT / Math.PI) !== p.lastStep && spd > 1) { p.lastStep = Math.floor(p.bobT / Math.PI); noiseHit(700 + Math.random() * 400, 0.09, p.crouch ? 0.05 : sprint ? 0.2 : 0.12, 1.2); } }
  const bobA = p.onGround ? Math.min(1, spd / 5) * (1 - p.ads * 0.9) : 0;
  camShake = Math.max(0, camShake - dt); landKick = Math.max(0, landKick - dt * 4);
  const scoped = vm.scoped && p.ads > 0.85;
  const breath = scoped ? new THREE.Vector2(Math.sin(now * 0.9) * 0.0015, Math.sin(now * 1.7) * 0.001) : new THREE.Vector2();
  camera.position.set(p.pos.x, p.pos.y + p.eyeH + Math.abs(Math.sin(p.bobT)) * 0.05 * bobA - landKick * 0.08, p.pos.z);
  camera.rotation.set(p.pitch + p.punchS + breath.y + (Math.random() - .5) * camShake * 0.06, p.yaw + p.punchSY + breath.x + (Math.random() - .5) * camShake * 0.06, Math.sin(p.bobT) * 0.005 * bobA - side * 0.012 * (1 - p.ads), 'YXZ');
  camera.fov += ((BASE_FOV + (w.adsFov - BASE_FOV) * (vm.scoped ? (p.ads > 0.85 ? 1 : p.ads * 0.25) : p.ads) + (sprint ? 7 : 0)) - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix();
  // CS2-Visier: Rechtsklick blendet ein rundes Zielfernrohr ein (wie AUG/SG 553), Waffe verschwindet
  const augS = false; // keine Extra-Ansicht – man schaut durch das Visier auf der Waffe
  $('scope').style.display = scoped ? 'block' : 'none'; $('aug').style.display = augS ? 'block' : 'none'; vm.g.visible = !scoped && !augS;
  // ---- Ansichtsmodell ----
  vmKick = Math.max(0, vmKick - dt * (w.bolt ? 6 : 16));
  swayX *= Math.pow(0.0008, dt); swayY *= Math.pow(0.0008, dt);
  const adsPos = new THREE.Vector3(0, -vm.sightY, vm.adsZ);
  const pos = w.hip.clone().lerp(adsPos, ease(p.ads));
  vm.sprintA = (vm.sprintA || 0) + ((sprint ? 1 : 0) - (vm.sprintA || 0)) * Math.min(1, dt * 9);
  vm.crA = (vm.crA || 0) + ((p.crouch ? 1 : 0) - (vm.crA || 0)) * Math.min(1, dt * 8);
  const sb = sprint ? 1.6 : 1;
  pos.x += Math.sin(p.bobT) * 0.014 * bobA * sb - swayX * (1 - p.ads * 0.85) - vm.sprintA * 0.05 + vm.crA * 0.01 * (1 - p.ads);
  pos.y += -Math.abs(Math.cos(p.bobT)) * 0.014 * bobA * sb + swayY * (1 - p.ads * 0.85) - vm.sprintA * 0.06 - landKick * 0.04 + Math.sin(now * 1.6) * 0.002 * (1 - p.ads);
  pos.z += vmKick * (p.ads > 0.5 ? 0.022 : 0.045);
  let rx = vmKick * (w.bolt ? 0.09 : 0.055) * (1 - p.ads * 0.6) + swayY * 2.2 + vm.sprintA * -0.35, ry = swayX * 2.2 + vm.sprintA * 0.85, rz = vm.sprintA * 0.35 + vm.crA * 0.12 * (1 - p.ads) + side * 0.03 * (1 - p.ads);
  // Verschluss bewegt sich beim Schuss
  if (vm.bolt && !w.bolt) { const back = Math.min(1, vmKick) * (w.key === 'pistol' ? 0.03 : 0.035); vm.bolt.position.z = vm.boltHome.z + back + (w.key === 'pistol' && w.ammo === 0 ? 0.03 : 0); }
  // Kammerstängel (Scharfschütze)
  if (w.bolt) {
    const t = p.boltT > 0 ? 1 - p.boltT : 0;
    const up = ease(seg(t, 0.15, 0.3)) - ease(seg(t, 0.7, 0.85)), back = ease(seg(t, 0.3, 0.45)) - ease(seg(t, 0.55, 0.7));
    vm.bolt.rotation.z = up * 1.2; vm.bolt.position.z = vm.boltHome.z + back * 0.08;
    const e2 = Math.sin(seg(t, 0.05, 0.95) * Math.PI); rz += e2 * 0.25; rx += e2 * 0.06; pos.x -= e2 * 0.02;
    const handT = e2 > 0.3 ? new THREE.Vector3(0.07, 0.0, vm.boltHome.z + back * 0.08 + 0.03) : vm.rhHome;
    vm.rhand.position.lerp(handT, Math.min(1, dt * 18));
  }
  // Nachlade-Animation (mehrphasig)
  if (p.reloading > 0) {
    const t = 1 - p.reloading / p.reloadMax;
    const tilt = Math.sin(seg(t, 0, 1) * Math.PI);
    rz += tilt * 0.6; rx += tilt * 0.2; ry -= tilt * 0.15; pos.y -= tilt * 0.05; pos.x -= tilt * 0.03;
    const out = ease(seg(t, 0.12, 0.32)), inn = ease(seg(t, 0.45, 0.62));
    vm.mag.position.y = vm.magHome.y - out * 0.35 + inn * 0.35; vm.mag.position.z = vm.magHome.z + (out - inn) * 0.04;
    vm.mag.visible = !(t > 0.32 && t < 0.42);
    const handDown = ease(seg(t, 0.18, 0.35)) - ease(seg(t, 0.4, 0.62));
    vm.lhand.position.set(vm.lhHome.x + handDown * 0.03, vm.lhHome.y - handDown * 0.25, vm.magHome.z * handDown + vm.lhHome.z * (1 - handDown));
    if (t > 0.62 && t < 0.7) rx += Math.sin(seg(t, 0.62, 0.7) * Math.PI) * 0.08; // Magazin reinschlagen
    if (p.emptyReload && vm.bolt && !w.bolt) { const pull = Math.sin(seg(t, 0.75, 0.9) * Math.PI); vm.bolt.position.z = vm.boltHome.z + pull * 0.05; ry += pull * 0.12; }
  } else { vm.mag.position.copy(vm.magHome); vm.mag.visible = true; vm.lhand.position.lerp(vm.lhHome, Math.min(1, dt * 15)); }
  if (p.switching > 0) { const e = ease(Math.min(1, p.switching / 0.45)); pos.y -= e * 0.35; rx -= e * 0.9; rz += e * 0.4; }
  if (nadeT > 0) { const e = Math.sin((1 - nadeT / 0.6) * Math.PI); pos.y -= e * 0.3; rx -= e * 0.5; }
  vm.g.position.lerp(pos, Math.min(1, dt * 30)); vm.g.rotation.set(rx, ry, rz);
  vm.g.updateMatrix();
  updateVmArms(vm);
  if (flashT > 0) { flashT -= dt; if (flashT <= 0) { Object.values(ALL).forEach(x => x.model.flash.visible = false); flashLight.intensity = 0; flashLight.distance = 8; } }
  // Hülsen
  for (let i = casings.length - 1; i >= 0; i--) { const c = casings[i]; c.life -= dt; c.v.y -= 6 * dt; c.m.position.addScaledVector(c.v, dt * 0.35); c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; if (c.life <= 0) { vmScene.remove(c.m); casings.splice(i, 1); if (Math.random() < 0.5) noiseHit(5000, 0.03, 0.05, 8, 0.1); } }
  // Fadenkreuz
  const spr = CS2 ? 3 + (Math.hypot(p.vel.x, p.vel.z) > 1.2 ? 6 : 0) + (p.onGround ? 0 : 10) : (p.ads > 0.7 ? 0 : (w.spread * (spd > 1 ? 1.6 : 1) + p.spreadAdd) * 300 + 6);
  const cr = $('cross'); cr.style.opacity = p.ads > 0.6 || (sprint && !CS2) ? 0 : 1; cr.classList.toggle('cs', CS2);
  cr.children[0].style.top = (-spr - 9) + 'px'; cr.children[1].style.top = spr + 'px'; cr.children[2].style.left = (-spr - 9) + 'px'; cr.children[3].style.left = spr + 'px';
  const ad = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation); let tagTxt = '';
  const wt = rayWorld(camera.position, ad, 120).t;
  for (const b of soldiers) { if (b === player || !b.alive || b.team === player.team) continue; const bb = { min: new THREE.Vector3(b.pos.x - .4, b.pos.y, b.pos.z - .4), max: new THREE.Vector3(b.pos.x + .4, b.pos.y + 1.9, b.pos.z + .4) }; const t = rayBox(camera.position, ad, bb, wt); if (t >= 0) tagTxt = (b.human ? '' : 'BOT ') + b.name; }
  $('tag').textContent = tagTxt;
}
let landKick = 0;

// ================= Minimap =================
const mini = $('mini').getContext('2d');
function drawMini() {
  const S = 170, sc = 2.1, p = player; mini.clearRect(0, 0, S, S);
  mini.save(); mini.beginPath(); mini.arc(S / 2, S / 2, S / 2, 0, 7); mini.clip();
  mini.fillStyle = 'rgba(70,55,35,.55)'; mini.fillRect(0, 0, S, S);
  mini.translate(S / 2, S / 2); mini.rotate(p.yaw); mini.translate(-p.pos.x * sc, -p.pos.z * sc);
  mini.fillStyle = 'rgba(230,215,185,.8)';
  for (const b of boxes) if (b.max.y > 1) mini.fillRect(b.min.x * sc, b.min.z * sc, (b.max.x - b.min.x) * sc, (b.max.z - b.min.z) * sc);
  for (const s of soldiers) {
    if (s === player || !s.alive || s.disabled) continue;
    if (s.team !== player.team && now - s.lastShotSeen > 1.5) continue;
    mini.fillStyle = s.team === 'b' ? '#4aa8ff' : '#ff3b30'; mini.beginPath(); mini.arc(s.pos.x * sc, s.pos.z * sc, 4, 0, 7); mini.fill();
  }
  for (const n of nades) { mini.fillStyle = '#ffd54a'; mini.beginPath(); mini.arc(n.m.position.x * sc, n.m.position.z * sc, 3, 0, 7); mini.fill(); }
  mini.restore();
  mini.fillStyle = '#ffd54a'; mini.beginPath(); mini.moveTo(S / 2, S / 2 - 8); mini.lineTo(S / 2 + 6, S / 2 + 6); mini.lineTo(S / 2, S / 2 + 3); mini.lineTo(S / 2 - 6, S / 2 + 6); mini.fill();
}

// Effekt-Erweiterung: Feuer & Rauch
const baseUpdateFx = updateFx;
function updateFx2(dt) {
  for (const f of fx) {
    if (f.fire) { f.m.material.opacity = Math.max(0, f.life / f.max); f.m.scale.multiplyScalar(1 + dt * 3); }
    if (f.smoke) { f.m.material.opacity = 0.55 * Math.max(0, f.life / f.max); f.m.scale.multiplyScalar(1 + dt * 0.7); f.v.multiplyScalar(1 - dt * 1.5); }
  }
  baseUpdateFx(dt);
}

// ================= Arme der Ich-Ansicht (2-Knochen-IK von der Schulter zur Hand) =================
const vmArms = (() => {
  const Y = new THREE.Vector3(0, 1, 0);
  const seg = (r1, r2, mat) => { const g = new THREE.CylinderGeometry(r2, r1, 1, 16, 1, true); g.translate(0, 0.5, 0); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m; };
  const ball = (r, mat) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), mat); m.frustumCulled = false; return m; };
  const make = (side) => {
    const g = new THREE.Group();
    const upper = seg(0.058, 0.05, MAT.sleeve), fore = seg(0.049, 0.04, MAT.sleeve), wristSeg = seg(0.036, 0.031, MAT.glove);
    const sh = ball(0.058, MAT.sleeve), el = ball(0.05, MAT.sleeve), cuff = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.01, 8, 18), MAT.sleeve);
    g.add(upper, fore, wristSeg, sh, el, cuff);
    return { g, upper, fore, wristSeg, sh, el, cuff, side,
      shoulder: new THREE.Vector3(side * 0.22, -0.5, 0.16), L1: 0.48, L2: 0.44,
      elbowS: new THREE.Vector3(), wristS: new THREE.Vector3() };
  };
  const R = make(1), L = make(-1); vmScene.add(R.g, L.g);
  // alte starre Unterarme an den Händen ausblenden (nur Hand + Finger bleiben)
  for (const w of Object.values(ALL)) for (const h of [w.model.rhand, w.model.lhand]) if (h) h.children.slice(6).forEach(c => c.visible = false);
  return { R, L, Y };
})();
const _w = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Vector3(), _c = new THREE.Vector3();
function place(mesh, a, b) { _d.subVectors(b, a); const len = _d.length(); mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(vmArms.Y, _d.divideScalar(len || 1)); mesh.scale.set(1, len, 1); }
function solveVmArm(A, hand, dt, snap) {
  hand.updateWorldMatrix(true, false);
  const wrist = hand.localToWorld(_w.set(0, 0.075, 0.018));
  // Ellbogen-Ziel: nach außen und unten, leicht nach hinten
  const s = A.shoulder;
  _d.subVectors(wrist, s); let d = _d.length(); const dir = _d.clone().divideScalar(d || 1);
  const maxD = (A.L1 + A.L2) * 0.995; const dc = Math.min(Math.max(d, Math.abs(A.L1 - A.L2) + 0.01), maxD);
  const a = (A.L1 * A.L1 - A.L2 * A.L2 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, A.L1 * A.L1 - a * a));
  _p.set(A.side * 1.0, -1.3, 0.35); _p.addScaledVector(dir, -_p.dot(dir)).normalize();
  _e.copy(s).addScaledVector(dir, a).addScaledVector(_p, h);
  // sanft nachführen gegen Zittern, Handgelenk immer exakt an der Hand
  if (snap) A.elbowS.copy(_e); else A.elbowS.lerp(_e, Math.min(1, dt * 30));
  const e = A.elbowS;
  place(A.upper, s, e); A.sh.position.copy(s); A.el.position.copy(e);
  // Unterarm: Ärmel bis 70 %, dann Handschuh bis zum Handgelenk
  _c.lerpVectors(e, wrist, 0.72); place(A.fore, e, _c); place(A.wristSeg, _c, wrist);
  A.cuff.position.copy(_c); A.cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _d.subVectors(wrist, e).normalize());
}
let vmArmsSnap = true;
function updateVmArms(vm) {
  const on = vm.g.visible && player.alive;
  // Beim Zielen Hände ausblenden, damit nichts vor dem Visier hängt
  const aimHide = player.ads > 0.6;
  vmArms.R.g.visible = on && !aimHide; vmArms.L.g.visible = on && !vm.oneHand && !aimHide; vm.lhand.visible = !vm.oneHand && !aimHide; vm.rhand.visible = !aimHide;
  if (!on) { vmArmsSnap = true; return; }
  solveVmArm(vmArms.R, vm.rhand, 1 / 60, vmArmsSnap);
  if (!vm.oneHand) solveVmArm(vmArms.L, vm.lhand, 1 / 60, vmArmsSnap);
  vmArmsSnap = false;
}

// ================= Schleife =================
const clock = new THREE.Clock();
// Im Hintergrund (Tab nicht sichtbar) läuft das Spiel im Mehrspieler weiter, sonst friert es für alle ein
setInterval(() => {
  if (!document.hidden || !netActive() || !started || gameOver) return;
  // Browser drosseln Hintergrund-Timer (bis 1x pro Sekunde) – darum in kleinen Schritten nachholen
  let total = Math.min(1.2, clock.getDelta());
  while (total > 0.001) {
    const dt = Math.min(0.05, total); total -= dt; now += dt;
    if (NET.role === 'client') { for (const s of soldiers) if (s !== player) updateRemote(s, dt); }
    else { for (const b of bots) updateBot(b, dt); for (const s of soldiers) if (s.remote) updateRemote(s, dt); }
    if (!player.alive) { player.deadT -= dt; if (player.deadT <= 0) { endKillcam(); spawn(player); } }
    updateNades(dt);
  }
  NET.snapT = 0; NET.sendT = 0; netTick(0);
}, 50);
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, clock.getDelta());
  if (started && !gameOver && (locked || netActive())) {
    now += dt;
    updatePlayer(dt);
    if (NET.role === 'client') { for (const s of soldiers) if (s !== player) updateRemote(s, dt); }
    else { for (const b of bots) updateBot(b, dt); for (const s of soldiers) if (s.remote) updateRemote(s, dt); }
    netTick(dt);
    updateNades(dt);
    updateFx2(dt); updateDrops(dt);
    drawMini();
  } else if (!started) {
    const t = performance.now() * 0.00005; camera.position.set(Math.cos(t) * 30, 14, Math.sin(t) * 30); camera.lookAt(0, 0, 0);
  }
  sun.position.set(camera.position.x + 40, 55, camera.position.z + 25); sun.target.position.set(camera.position.x, 0, camera.position.z); sun.target.updateMatrixWorld();
  updateAmbient(dt);
  const showVm = started && player.alive && cur().model.g.visible;
  if (post && settings.quality > 0) {
    post.grade.uniforms.dead.value += ((started && !player.alive ? 1 : 0) - post.grade.uniforms.dead.value) * Math.min(1, dt * 3);
    post.grade.uniforms.hurt.value = started && player.alive ? Math.max(0, (60 - player.hp) / 60) * 0.8 + hurtFlash : 0;
    hurtFlash = Math.max(0, hurtFlash - dt * 3);
    post.render(dt, showVm);
  } else {
    renderer.clear(); renderer.render(scene, camera);
    if (showVm) { renderer.clearDepth(); renderer.render(vmScene, vmCam); }
  }
}
let hurtFlash = 0;
let post = null;
try { post = createPost(renderer, scene, camera, vmScene, vmCam); } catch (e) { console.warn('Nachbearbeitung aus', e); }
addEventListener('resize', () => { if (post) post.setSize(innerWidth, innerHeight); });
// Für das CrazyGames-Paket (crazy.js): Spielzustand lesen, Ton stummschalten
window.WF = { get started() { return started; }, get gameOver() { return gameOver; }, get paused() { return started && !gameOver && !locked && !NET.role; }, get code() { return NET.code; }, get role() { return NET.role; }, mute(on) { if (master) master.gain.value = on ? 0 : settings.vol; },
  // Touch-Steuerung (poki.js)
  get locked() { return locked; }, get crouch() { return player.crouch; }, get aiming() { return rightDown; }, stick, pause: pauseGame,
  press(a) { keys[BIND[a]] = true; pressKey(BIND[a], false); }, release(a) { releaseKey(BIND[a]); }, swap() { selectWeapon(player.wi === 0 ? 1 : 0); },
  look(dx, dy) { if (!locked || !player.alive) return; const s = 0.0021 * mouseSens * (player.ads > 0.5 ? Math.max(0.25, camera.fov / BASE_FOV) * adsSens : 1); player.yaw -= dx * s; player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - dy * s)); } };
if (location.hash === '#autotest') window.__wf = { scene, boxes, THREE, MAPID, bots, soldiers, NET, score, player, ALL, kill, damage, camera, get now() { return now; }, rd(v) { rightDown = v; }, shoot, rayWorld };
loop();
