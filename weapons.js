import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Koordinaten in den Profilen: u = nach vorne (Richtung Mündung), v = nach oben. Breite = x.

function noiseTex(base, vari, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  for (let i = 0; i < size * size / 6; i++) { const v = Math.random() * vari; x.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${v})`; x.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 1 + Math.random() * 2); }
  // Abnutzung an Kanten simuliert durch helle Kratzer
  x.strokeStyle = 'rgba(255,255,255,.18)';
  for (let i = 0; i < 40; i++) { x.lineWidth = Math.random() * 1.2; x.beginPath(); const px = Math.random() * size, py = Math.random() * size; x.moveTo(px, py); x.lineTo(px + (Math.random() - .5) * 30, py + (Math.random() - .5) * 8); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
}
const roughMap = noiseTex('#7a7a7a', 0.25);
function camoTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#b59c72'; x.fillRect(0, 0, 256, 256);
  for (const col of ['#8a7350', '#6b5a3e', '#cdb894', '#4f4532']) { x.fillStyle = col; for (let i = 0; i < 14; i++) { x.beginPath(); const cx = Math.random() * 256, cy = Math.random() * 256; for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28, r = 10 + Math.random() * 22; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.fill(); } }
  for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * .12})`; x.fillRect(Math.random() * 256, Math.random() * 256, 1, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export const MAT = {
  black: new THREE.MeshStandardMaterial({ color: 0x34363b, metalness: 0.7, roughness: 0.42, roughnessMap: roughMap, envMapIntensity: 1.6 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 1, roughness: 0.22 }),
  polymer: new THREE.MeshStandardMaterial({ color: 0x26272a, metalness: 0.05, roughness: 0.7, roughnessMap: roughMap }),
  tan: new THREE.MeshStandardMaterial({ color: 0x9d8560, metalness: 0.35, roughness: 0.5, roughnessMap: roughMap }),
  olive: new THREE.MeshStandardMaterial({ color: 0x4d5338, metalness: 0.35, roughness: 0.5, roughnessMap: roughMap }),
  dark: new THREE.MeshStandardMaterial({ color: 0x0a0a0b, metalness: 0.3, roughness: 0.8 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.25 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x2f2c24, metalness: 0, roughness: 0.85 }),
  sleeve: new THREE.MeshStandardMaterial({ map: camoTex(), roughness: 0.95 }),
  lens: new THREE.MeshPhysicalMaterial({ color: 0x8fb8ff, metalness: 0, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.18, clearcoat: 1 }),
  lensDeep: new THREE.MeshStandardMaterial({ color: 0x0b1a2e, metalness: 1, roughness: 0.05 }),
};

function prof(pts, width, mat, bevel = 0.003) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => {
    if (p.q) s.quadraticCurveTo(p.q[0], p.q[1], p.to[0], p.to[1]);
    else if (i === 0) s.moveTo(p[0], p[1]); else s.lineTo(p[0], p[1]);
  });
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(Math.PI / 2);
  // rotateY(90°): (u, v, w) -> (w, v, -u)  => Vorne = -z
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
function rbox(w, h, d, mat, x, y, z, r = 0.004) { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), mat); m.position.set(x, y, z); return m; }
function cyl(r, len, mat, x, y, z, seg = 20, r2 = r) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, len, seg), mat); m.rotation.x = Math.PI / 2; m.position.set(x, y, z); return m; }
const at = u => -u; // u (vorne) -> z

function rail(g, u0, u1, v, width = 0.022) {
  g.add(rbox(width, 0.008, u1 - u0, MAT.black, 0, v, at((u0 + u1) / 2), 0.002));
  const n = Math.floor((u1 - u0) / 0.011), geo = new THREE.BoxGeometry(width + 0.004, 0.006, 0.006);
  const inst = new THREE.InstancedMesh(geo, MAT.black, n); const m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { m4.makeTranslation(0, v + 0.006, at(u0 + 0.006 + i * 0.011)); inst.setMatrixAt(i, m4); }
  g.add(inst);
}
function sideRail(g, u0, u1, v, side) {
  const x = side * 0.03;
  g.add(rbox(0.006, 0.02, u1 - u0, MAT.black, x, v - 0.006, at((u0 + u1) / 2), 0.002));
  const n = Math.floor((u1 - u0) / 0.011), geo = new THREE.BoxGeometry(0.006, 0.024, 0.006);
  const inst = new THREE.InstancedMesh(geo, MAT.black, n); const m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { m4.makeTranslation(x + side * 0.004, v - 0.006, at(u0 + 0.006 + i * 0.011)); inst.setMatrixAt(i, m4); }
  g.add(inst);
}
function muzzleFlash(scale) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(0.25, 'rgba(255,205,110,.95)'); gr.addColorStop(0.6, 'rgba(255,130,30,.5)'); gr.addColorStop(1, 'rgba(255,90,0,0)');
  x.fillStyle = gr; x.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 22 : 62 * (0.7 + Math.random() * 0.3); x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } x.fill();
  const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(mat); s.scale.setScalar(scale); s.visible = false;
  // seitlicher Feuerstrahl
  const side = new THREE.Mesh(new THREE.PlaneGeometry(scale * 0.5, scale * 1.6), new THREE.MeshBasicMaterial({ map: mat.map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide }));
  side.rotation.x = Math.PI / 2; s.add(side);
  return s;
}
function reticle(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.strokeStyle = x.fillStyle = '#ff3030'; x.shadowColor = '#ff0000'; x.shadowBlur = 6;
  if (kind === 'holo') { x.lineWidth = 2.5; x.beginPath(); x.arc(64, 64, 40, 0, 7); x.stroke(); }
  x.beginPath(); x.arc(64, 64, 4, 0, 7); x.fill();
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}

// ---------- Hände ----------
function hand(grip = 1) {
  const h = new THREE.Group();
  h.add(rbox(0.05, 0.075, 0.055, MAT.glove, 0, 0, 0, 0.015)); // Handfläche
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group(); f.position.set(-0.02 + i * 0.0135, -0.035 + 0.002 * i, -0.022); h.add(f);
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.0072, 0.022, 3, 8), MAT.glove); a.position.y = -0.014; f.add(a);
    f.rotation.x = 1.25 * grip;
    const b = new THREE.Group(); b.position.y = -0.03; f.add(b); b.rotation.x = 1.1 * grip;
    const bm = new THREE.Mesh(new THREE.CapsuleGeometry(0.0068, 0.018, 3, 8), MAT.glove); bm.position.y = -0.012; b.add(bm);
  }
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.03, 3, 8), MAT.glove); th.position.set(-0.03, -0.01, -0.02); th.rotation.set(0.6, 0, 0.9); h.add(th);
  // Unterarm + Ärmel
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.2, 4, 12), MAT.glove); arm.position.set(0, 0.11, 0.02); h.add(arm);
  const sl = new THREE.Mesh(new THREE.CapsuleGeometry(0.043, 0.3, 4, 14), MAT.sleeve); sl.position.set(0, 0.36, 0.03); h.add(sl);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 16), MAT.sleeve); cuff.rotation.x = Math.PI / 2; cuff.position.set(0, 0.215, 0.025); h.add(cuff);
  return h;
}

// ---------- Sturmgewehr "Wüstenfalke AR" ----------
function buildAR() {
  const g = new THREE.Group();
  // Oberes Gehäuse (schwarz eloxiert) mit Abdeckklappe und Schließhilfe
  g.add(prof([[-0.12, 0], [0.2, 0], [0.2, 0.05], [0.16, 0.052], [-0.12, 0.052]], 0.048, MAT.black, 0.004));
  g.add(rbox(0.004, 0.026, 0.075, MAT.black, 0.026, 0.024, at(0.07), 0.002));       // Staubschutzdeckel
  const fa = cyl(0.008, 0.035, MAT.black, 0.026, 0.04, at(-0.02), 12); fa.rotation.set(Math.PI / 2, 0, -0.5); g.add(fa); // Schließhilfe
  g.add(cyl(0.007, 0.004, MAT.steel, 0.035, 0.045, at(-0.035), 12));
  g.add(rbox(0.012, 0.012, 0.02, MAT.black, 0.03, 0.028, at(0.0), 0.003));          // Hülsenabweiser
  // Unteres Gehäuse mit Magazinschacht (ausgestellt), Abzugsbügel, Abzug, Bedienelemente
  g.add(prof([[-0.115, -0.045], [-0.02, -0.045], [0.0, -0.08], [0.125, -0.08], [0.14, -0.045], [0.15, 0], [-0.115, 0]], 0.046, MAT.black, 0.004));
  g.add(prof([[-0.002, -0.08], [0.128, -0.08], [0.132, -0.09], [-0.006, -0.09]], 0.052, MAT.black, 0.003)); // Schacht-Kante
  g.add(prof([[-0.062, -0.045], [-0.058, -0.072], [0.0, -0.078], [-0.002, -0.07], [-0.052, -0.066], [-0.054, -0.045]], 0.012, MAT.black, 0.001));
  g.add(prof([[-0.025, -0.045], [-0.02, -0.06], [-0.028, -0.068], [-0.031, -0.058], [-0.03, -0.045]], 0.006, MAT.steel, 0.001)); // Abzug
  for (const u of [0.135, -0.1]) { const pin = cyl(0.004, 0.05, MAT.steel, 0, -0.012, at(u), 10); pin.rotation.set(0, 0, Math.PI / 2); g.add(pin); } // Bolzen
  g.add(rbox(0.006, 0.012, 0.012, MAT.black, 0.026, -0.035, at(0.02), 0.002));      // Magazinhalter
  g.add(rbox(0.006, 0.02, 0.01, MAT.black, -0.026, -0.03, at(0.09), 0.002));        // Fanghebel
  const sel = cyl(0.009, 0.004, MAT.black, -0.026, -0.02, at(-0.06), 16); sel.rotation.set(0, 0, Math.PI / 2); g.add(sel);
  g.add(rbox(0.004, 0.003, 0.016, MAT.steel, -0.029, -0.02, at(-0.06), 0.001));
  // Pistolengriff mit Fingermulden
  g.add(prof([[-0.075, -0.04], [-0.035, -0.04], { q: [-0.032, -0.07], to: [-0.042, -0.08] }, { q: [-0.036, -0.1], to: [-0.046, -0.11] }, { q: [-0.04, -0.135], to: [-0.052, -0.155] }, [-0.08, -0.162], [-0.1, -0.152], { q: [-0.098, -0.09], to: [-0.088, -0.05] }], 0.034, MAT.polymer, 0.007));
  // Teleskopschaft
  g.add(cyl(0.016, 0.22, MAT.black, 0, 0.026, at(-0.22), 20));
  g.add(cyl(0.02, 0.02, MAT.black, 0, 0.026, at(-0.12), 20));
  g.add(prof([[-0.24, 0.05], [-0.24, -0.005], [-0.32, -0.06], [-0.37, -0.075], [-0.385, -0.075], [-0.385, 0.055], [-0.3, 0.056]], 0.044, MAT.tan, 0.007));
  for (let i = 0; i < 3; i++) g.add(rbox(0.046, 0.012, 0.022, MAT.dark, 0, -0.02 - i * 0.015, at(-0.33 - i * 0.012), 0.004));
  g.add(rbox(0.05, 0.135, 0.02, MAT.dark, 0, -0.01, at(-0.39), 0.008));             // Gummikappe
  g.add(rbox(0.008, 0.012, 0.03, MAT.steel, -0.024, -0.04, at(-0.3), 0.003));       // Riemenöse
  // Handschutz: Vierkant-Schienensystem
  g.add(rbox(0.056, 0.052, 0.31, MAT.black, 0, 0.024, at(0.355), 0.01));
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.add(rbox(0.003, 0.014, 0.035, MAT.dark, s * 0.028, 0.02, at(0.23 + i * 0.058), 0.002));
  rail(g, -0.11, 0.5, 0.054);
  sideRail(g, 0.32, 0.5, 0.03, 1); sideRail(g, 0.32, 0.5, 0.03, -1);
  // Winkelgriff unten
  g.add(prof([[0.33, -0.002], [0.44, -0.002], [0.44, -0.012], [0.4, -0.06], [0.355, -0.062], [0.33, -0.012]], 0.036, MAT.tan, 0.006));
  // Lauf, Klappkorn, Mündungsfeuerdämpfer
  g.add(cyl(0.0105, 0.18, MAT.black, 0, 0.026, at(0.59)));
  const fs = new THREE.Group(); fs.position.set(0, 0.058, at(0.49)); g.add(fs);
  fs.add(rbox(0.022, 0.01, 0.03, MAT.black, 0, 0, 0, 0.002)); fs.add(rbox(0.018, 0.03, 0.008, MAT.black, 0, 0.018, 0, 0.002)); fs.add(rbox(0.003, 0.012, 0.003, MAT.steel, 0, 0.034, 0, 0.0005));
  const rs = new THREE.Group(); rs.position.set(0, 0.058, at(-0.08)); g.add(rs);
  rs.add(rbox(0.024, 0.01, 0.03, MAT.black, 0, 0, 0, 0.002)); const ap = rbox(0.022, 0.022, 0.006, MAT.black, 0, 0.014, 0, 0.002); rs.add(ap);
  g.add(cyl(0.0145, 0.02, MAT.black, 0, 0.026, at(0.68), 20));
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; g.add(rbox(0.006, 0.006, 0.045, MAT.black, Math.cos(a) * 0.011, 0.026 + Math.sin(a) * 0.011, at(0.71), 0.0015)); }
  // Magazin (Polymer, gebogen, mit Griffrillen und Sichtfenster)
  const mag = prof([[0.02, -0.04], { q: [0.03, -0.14], to: [0.07, -0.225] }, [0.118, -0.215], { q: [0.08, -0.13], to: [0.11, -0.04] }], 0.03, MAT.tan, 0.004);
  for (let i = 0; i < 5; i++) mag.add(rbox(0.032, 0.003, 0.05, MAT.tan, 0, -0.06 - i * 0.008, at(0.05), 0.001));
  for (let i = 0; i < 3; i++) mag.add(rbox(0.032, 0.004, 0.05, MAT.dark, 0, -0.13 - i * 0.025, at(0.07 + i * 0.012), 0.001));
  mag.add(rbox(0.034, 0.012, 0.05, MAT.polymer, 0, -0.215, at(0.095), 0.004));      // Bodenplatte
  g.add(mag);
  // Ladehebel, Auswurffenster, Verschluss
  g.add(rbox(0.06, 0.008, 0.03, MAT.black, 0, 0.048, at(-0.105), 0.003));
  g.add(rbox(0.004, 0.022, 0.07, MAT.dark, 0.026, 0.025, at(0.08), 0.001));
  const bolt = rbox(0.006, 0.018, 0.06, MAT.steel, 0.025, 0.025, at(0.08), 0.002); g.add(bolt);
  // Holo-Visier
  const sy = 0.112;
  g.add(rbox(0.036, 0.016, 0.07, MAT.black, 0, 0.07, at(0.05), 0.004));
  const housing = new THREE.Group(); housing.position.set(0, sy, at(0.05)); g.add(housing);
  for (const s of [-1, 1]) housing.add(rbox(0.008, 0.06, 0.07, MAT.black, s * 0.028, 0, 0, 0.003));
  housing.add(rbox(0.064, 0.009, 0.075, MAT.black, 0, 0.032, 0, 0.004));
  housing.add(rbox(0.03, 0.008, 0.02, MAT.black, 0.0, 0.04, 0.02, 0.002));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.052), MAT.lens); glass.position.set(0, 0, -0.03); housing.add(glass);
  const ret = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03), reticle('holo')); ret.position.set(0, 0, -0.029); housing.add(ret);
  // Hand + Mündungsfeuer
  const flash = muzzleFlash(0.2); flash.position.set(0, 0.026, at(0.76)); g.add(flash);
  return { g, mag, bolt, flash, sightY: sy, adsZ: -0.3, eject: new THREE.Vector3(0.03, 0.03, at(0.08)), rh: [0.0, -0.085, at(-0.07)], lh: [-0.005, -0.012, at(0.36)] };
}

// ---------- MP "Wespe" ----------
function buildSMG() {
  const g = new THREE.Group();
  g.add(prof([[-0.1, -0.04], [0.2, -0.04], [0.22, 0.0], [0.22, 0.05], [-0.1, 0.05]], 0.05, MAT.black, 0.006));
  g.add(prof([[-0.065, -0.035], [-0.03, -0.035], [-0.045, -0.15], [-0.07, -0.155], [-0.09, -0.145], [-0.085, -0.06]], 0.034, MAT.polymer, 0.006));
  g.add(prof([[0.12, -0.04], [0.2, -0.04], [0.2, -0.085], [0.16, -0.09], [0.12, -0.08]], 0.044, MAT.polymer, 0.005)); // Vordergriff-Ansatz
  // Klappschaft (Draht)
  for (const s of [-1, 1]) g.add(rbox(0.006, 0.006, 0.24, MAT.black, s * 0.018, 0.02, at(-0.22), 0.002));
  g.add(rbox(0.045, 0.09, 0.012, MAT.polymer, 0, -0.005, at(-0.34), 0.005));
  // Schalldämpfer
  g.add(cyl(0.01, 0.05, MAT.black, 0, 0.018, at(0.24)));
  g.add(cyl(0.022, 0.2, MAT.black, 0, 0.018, at(0.36), 24));
  for (let i = 0; i < 2; i++) g.add(cyl(0.0225, 0.006, MAT.steel, 0, 0.018, at(0.28 + i * 0.16), 24));
  // gerades Magazin
  const mag = prof([[0.03, -0.04], [0.03, -0.2], [0.075, -0.2], [0.075, -0.04]], 0.026, MAT.black, 0.004); g.add(mag);
  rail(g, -0.09, 0.2, 0.058);
  g.add(rbox(0.004, 0.02, 0.05, MAT.dark, 0.026, 0.02, at(0.06), 0.001));
  const bolt = rbox(0.006, 0.014, 0.04, MAT.steel, 0.025, 0.02, at(0.06), 0.002); g.add(bolt);
  // Reflexvisier (offen)
  const sy = 0.098;
  g.add(rbox(0.03, 0.012, 0.05, MAT.black, 0, 0.068, at(0.02), 0.004));
  const hood = new THREE.Group(); hood.position.set(0, sy, at(0.02)); g.add(hood);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 10, 32), MAT.black); hood.add(ring);
  hood.add(rbox(0.012, 0.02, 0.02, MAT.black, 0, -0.023, 0, 0.003));
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.021, 24), MAT.lens); glass.position.z = -0.001; hood.add(glass);
  const ret = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03), reticle('dot')); ret.position.z = 0.0005; hood.add(ret);
  const flash = muzzleFlash(0.12); flash.position.set(0, 0.018, at(0.47)); g.add(flash);
  return { g, mag, bolt, flash, sightY: sy, adsZ: -0.28, eject: new THREE.Vector3(0.03, 0.02, at(0.06)), rh: [0.0, -0.08, at(-0.06)], lh: [-0.002, -0.07, at(0.16)] };
}

// ---------- Scharfschützengewehr "Falke" ----------
function buildSniper() {
  const g = new THREE.Group();
  // Schaft/Chassis aus einem Profil
  g.add(prof([[-0.42, 0.04], [-0.42, -0.09], [-0.36, -0.09], [-0.22, -0.04], [-0.1, -0.05], [-0.07, -0.16], [-0.03, -0.16], [-0.02, -0.05], [0.42, -0.04], [0.42, 0.0], [-0.1, 0.0], [-0.2, 0.04]], 0.05, MAT.olive, 0.007));
  g.add(rbox(0.054, 0.13, 0.02, MAT.dark, 0, -0.025, at(-0.425), 0.008));
  g.add(rbox(0.03, 0.02, 0.12, MAT.dark, 0, 0.05, at(-0.3), 0.008)); // Wangenauflage
  g.add(cyl(0.022, 0.32, MAT.black, 0, 0.022, at(0.1), 24)); // Verschlussgehäuse
  // langer Lauf
  g.add(cyl(0.014, 0.6, MAT.black, 0, 0.022, at(0.56), 16, 0.012));
  const brake = rbox(0.034, 0.03, 0.08, MAT.black, 0, 0.022, at(0.9), 0.006); g.add(brake);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) g.add(rbox(0.004, 0.022, 0.012, MAT.dark, s * 0.017, 0.022, at(0.88 + i * 0.022), 0.001));
  // Kammerstängel (bewegt sich)
  const bolt = new THREE.Group(); bolt.position.set(0.024, 0.022, at(-0.02)); g.add(bolt);
  const arm = cyl(0.005, 0.05, MAT.steel, 0, 0, 0); arm.rotation.set(0, 0, Math.PI / 2); arm.position.x = 0.025; bolt.add(arm);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), MAT.steel); knob.position.x = 0.05; bolt.add(knob);
  // Magazin
  const mag = prof([[0.0, -0.04], [0.0, -0.1], [0.08, -0.1], [0.08, -0.04]], 0.04, MAT.black, 0.004); g.add(mag);
  // Zielfernrohr
  const sy = 0.085;
  const scope = new THREE.Group(); scope.position.set(0, sy, at(0.08)); g.add(scope);
  scope.add(cyl(0.017, 0.2, MAT.black, 0, 0, 0, 24));
  scope.add(cyl(0.028, 0.08, MAT.black, 0, 0, at(0.16), 24, 0.017));
  scope.add(cyl(0.024, 0.07, MAT.black, 0, 0, at(-0.13), 24, 0.017));
  scope.add(cyl(0.012, 0.03, MAT.black, 0, 0.022, 0)); scope.children.at(-1).rotation.x = 0;
  scope.add(cyl(0.011, 0.025, MAT.black, 0.024, 0, 0)); scope.children.at(-1).rotation.set(0, 0, Math.PI / 2);
  const lensF = new THREE.Mesh(new THREE.CircleGeometry(0.026, 24), MAT.lensDeep); lensF.position.z = at(0.2); lensF.rotation.y = Math.PI; scope.add(lensF);
  const lensB = new THREE.Mesh(new THREE.CircleGeometry(0.022, 24), MAT.lensDeep); lensB.position.z = at(-0.165); scope.add(lensB);
  for (const z of [0.0, 0.14]) g.add(rbox(0.03, 0.05, 0.02, MAT.black, 0, 0.055, at(z), 0.004)); // Montagen
  const flash = muzzleFlash(0.28); flash.position.set(0, 0.022, at(0.96)); g.add(flash);
  return { g, mag, bolt, flash, sightY: sy, adsZ: -0.3, scoped: true, eject: new THREE.Vector3(0.03, 0.03, at(0.05)), rh: [0.0, -0.09, at(-0.05)], lh: [-0.005, -0.06, at(0.3)] };
}

// ---------- Pistole "Kobra" ----------
function buildPistol() {
  const g = new THREE.Group();
  const slide = new THREE.Group(); g.add(slide);
  slide.add(prof([[-0.08, 0.0], [0.105, 0.0], [0.11, 0.035], [-0.075, 0.037], [-0.08, 0.03]], 0.032, MAT.black, 0.004));
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) slide.add(rbox(0.002, 0.024, 0.003, MAT.dark, s * 0.0165, 0.018, at(-0.07 + i * 0.006), 0.0005));
  slide.add(rbox(0.004, 0.012, 0.035, MAT.dark, 0.016, 0.022, at(0.02), 0.001));
  slide.add(rbox(0.005, 0.008, 0.006, MAT.black, 0, 0.042, at(0.1), 0.001)); // Korn
  slide.add(rbox(0.022, 0.008, 0.008, MAT.black, 0, 0.042, at(-0.065), 0.001)); // Kimme
  const dotM = new THREE.MeshBasicMaterial({ color: 0x9cff7a, toneMapped: false });
  for (const x of [-0.007, 0.007]) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 8), dotM); d.position.set(x, 0.043, at(-0.07)); slide.add(d); }
  const fd = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 8), dotM); fd.position.set(0, 0.045, at(0.096)); slide.add(fd);
  g.add(prof([[-0.06, 0.0], [0.1, 0.0], [0.1, -0.02], [0.02, -0.022], [0.0, -0.045], [-0.04, -0.045], [-0.05, -0.02], [-0.065, -0.01]], 0.03, MAT.polymer, 0.004));
  g.add(prof([[-0.065, -0.012], [-0.025, -0.02], [-0.04, -0.13], [-0.07, -0.135], [-0.088, -0.12], [-0.08, -0.04]], 0.033, MAT.polymer, 0.007));
  g.add(cyl(0.0065, 0.02, MAT.steel, 0, 0.018, at(0.112)));
  const mag = rbox(0.026, 0.02, 0.035, MAT.black, 0, -0.135, at(-0.058), 0.003); g.add(mag);
  const flash = muzzleFlash(0.1); flash.position.set(0, 0.018, at(0.13)); g.add(flash);
  return { g, mag, bolt: slide, flash, sightY: 0.044, adsZ: -0.3, slide: true, eject: new THREE.Vector3(0.02, 0.03, at(0.02)), rh: [0.0, -0.08, at(-0.05)], lh: [-0.03, -0.085, at(-0.05)] };
}

function finish(m, leftGrip) {
  m.g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  const up = new THREE.Vector3(0, 1, 0);
  const r = hand(1); r.position.set(...m.rh); r.quaternion.setFromUnitVectors(up, new THREE.Vector3(0.25, -0.75, 0.6).normalize()); m.g.add(r);
  const l = hand(leftGrip); l.position.set(...m.lh); l.quaternion.setFromUnitVectors(up, new THREE.Vector3(-0.45, -0.7, 0.55).normalize()); m.g.add(l);
  m.rhand = r; m.lhand = l; m.rhHome = r.position.clone(); m.lhHome = l.position.clone(); m.magHome = m.mag.position.clone(); m.boltHome = m.bolt.position.clone();
  return m;
}

export function buildWeapons() {
  return {
    ar: { name: 'M4A1', key: 'ar', model: finish(buildAR(), 0.8), mag: 30, reserve: 150, rpm: 720, auto: true, dmg: 28, head: 2.3, range: 1, spread: 0.03, adsSpread: 0.003, recoil: 0.011, reload: 1.3, adsFov: 50, adsTime: 11, sound: 'rifle', hip: new THREE.Vector3(0.2, -0.2, -0.52), move: 1 },
    smg: { name: 'SUOMI KP', key: 'smg', model: finish(buildSMG(), 0.9), mag: 32, reserve: 192, rpm: 950, auto: true, dmg: 20, head: 2.0, range: 0.75, spread: 0.035, adsSpread: 0.006, recoil: 0.008, reload: 1.1, adsFov: 58, adsTime: 15, sound: 'smg', hip: new THREE.Vector3(0.18, -0.18, -0.44), move: 1.08 },
    sniper: { name: 'SCHARFSCHÜTZE', key: 'sniper', model: finish(buildSniper(), 0.7), mag: 5, reserve: 25, rpm: 50, auto: false, dmg: 110, head: 2.0, range: 1, spread: 0.09, adsSpread: 0.0, recoil: 0.06, reload: 2.0, adsFov: 16, adsTime: 7, sound: 'sniper', hip: new THREE.Vector3(0.2, -0.2, -0.58), move: 0.9, bolt: true },
    ak: { name: 'AK-47', key: 'ak', model: finish(buildAR(), 0.8), mag: 30, reserve: 150, rpm: 600, auto: true, dmg: 34, head: 2.2, range: 1, spread: 0.035, adsSpread: 0.004, recoil: 0.016, reload: 1.5, adsFov: 52, adsTime: 10, sound: 'ak', hip: new THREE.Vector3(0.2, -0.2, -0.52), move: 0.97 },
    grease: { name: 'M3 GREASE GUN', key: 'grease', model: finish(buildSMG(), 0.9), mag: 30, reserve: 180, rpm: 450, auto: true, dmg: 30, head: 1.9, range: 0.7, spread: 0.03, adsSpread: 0.005, recoil: 0.009, reload: 1.3, adsFov: 56, adsTime: 14, sound: 'grease', hip: new THREE.Vector3(0.18, -0.18, -0.44), move: 1.05 },
    shotgun: { name: 'SCHROTFLINTE', key: 'shotgun', model: finish(buildAR(), 0.8), mag: 6, reserve: 36, rpm: 75, auto: false, dmg: 15, pellets: 9, head: 1.5, range: 0.3, spread: 0.07, adsSpread: 0.045, recoil: 0.05, reload: 1.6, adsFov: 62, adsTime: 12, sound: 'shotgun', hip: new THREE.Vector3(0.2, -0.2, -0.52), move: 1 },
    pistol: { name: 'MAKAROV', key: 'pistol', model: finish(buildPistol(), 1), mag: 15, reserve: 60, rpm: 420, auto: false, dmg: 31, head: 2.2, range: 0.8, spread: 0.022, adsSpread: 0.005, recoil: 0.02, reload: 0.95, adsFov: 62, adsTime: 16, sound: 'pistol', hip: new THREE.Vector3(0.16, -0.17, -0.5), move: 1.05 },
  };
}

// ---------- Echte Modelle (Quaternius Ultimate Gun Pack, CC0) ----------
// Echte PBR-Modelle aus dem "Free CC0 Guns & Explosives Pack" (3dmodelscc0, CC0): models/guns/<key>/model.fbx + Texturen
// [Länge in m, Visier-Absenkung, Mündung erzwingen (null = automatisch)]
const FILES = { ar: [0.84, 0.03, null], ak: [0.88, 0.03, null], smg: [0.84, 0.02, null], grease: [0.74, 0.02, null], shotgun: [1.0, 0.02, null], sniper: [1.15, 0.03, null], pistol: [0.18, 0.006, null] };
const OPTIC = { ar: 'reflex', ak: 'prism', smg: 'tube', grease: 'reflex', shotgun: 'tube' };
function pbr(old) {
  const n = (old.name || '').toLowerCase();
  const c = old.color ? old.color.clone() : new THREE.Color(0x333333);
  // Farben etwas anheben, damit sie unter ACES-Tonemapping nicht schwarz absaufen
  const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s * 0.35, Math.max(hsl.l, 0.06));
  const metal = /main|metal|dark|grey|gray|black/.test(n) && hsl.s < 0.35;
  return new THREE.MeshStandardMaterial({ color: c, metalness: metal ? 0.65 : 0.1, roughness: metal ? 0.42 : 0.7, roughnessMap: roughMap, envMapIntensity: 1.5 });
}
// Neue Visier-Designs: 'reflex' (offenes Reflexvisier, Sandfarbe, grüner Chevron),
// 'tube' (Rotpunkt-Röhre mit Schutzkappen), 'prism' (kurzes Prismenvisier mit Bernstein-Chevron)
function retTex(draw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'); draw(x);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
}
function wearTex(base) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); x.fillStyle = base; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1800; i++) { x.fillStyle = Math.random() > .5 ? `rgba(255,255,255,${Math.random() * .08})` : `rgba(0,0,0,${Math.random() * .15})`; x.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1 + Math.random() * 2); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeOptic(kind) {
  // Ursprung = Mitte des Sichtfensters
  const h = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); h.add(o); return o; };
  const blk = new THREE.MeshStandardMaterial({ map: wearTex('#262626'), roughness: 0.55, metalness: 0.5 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95, metalness: 0 });
  if (kind === 'reflex' || kind === 'holo') {
    const fde = new THREE.MeshStandardMaterial({ map: wearTex('#9c8462'), roughness: 0.6, metalness: 0.35 });
    // flacher Sockel
    add(new THREE.BoxGeometry(0.036, 0.012, 0.07), fde, 0, -0.03, 0.004);
    add(new THREE.BoxGeometry(0.03, 0.008, 0.06), blk, 0, -0.04, 0.004);
    // schräger Schild: zwei Seitenwangen + Dach, vorne höher als hinten
    for (const sx of [-1, 1]) { const w = add(new THREE.BoxGeometry(0.005, 0.05, 0.03), fde, sx * 0.023, -0.006, -0.018, 0.12, 0, 0); }
    add(new THREE.BoxGeometry(0.051, 0.005, 0.034), fde, 0, 0.02, -0.02, 0.18, 0, 0);
    // Glasrahmen (dünn)
    const fr = new THREE.Shape(); fr.moveTo(-0.025, -0.024); fr.lineTo(0.025, -0.024); fr.lineTo(0.025, 0.02); fr.lineTo(-0.025, 0.02); fr.lineTo(-0.025, -0.024);
    const hole = new THREE.Path(); hole.moveTo(-0.021, -0.02); hole.lineTo(0.021, -0.02); hole.lineTo(0.021, 0.017); hole.lineTo(-0.021, 0.017); hole.lineTo(-0.021, -0.02); fr.holes.push(hole);
    add(new THREE.ExtrudeGeometry(fr, { depth: 0.004, bevelEnabled: false }), blk, 0, 0, -0.034);
    // Glas mit grünlichem Schimmer
    add(new THREE.PlaneGeometry(0.042, 0.037), new THREE.MeshStandardMaterial({ color: 0x9fe8c8, transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.9 }), 0, -0.0015, -0.031);
    // Einstellräder seitlich + Knopf hinten
    add(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 16), blk, 0.021, -0.028, 0.02, 0, 0, Math.PI / 2);
    add(new THREE.BoxGeometry(0.012, 0.006, 0.008), rubber, 0, -0.022, 0.035);
    // Absehen: grüner Chevron mit Punkt
    const ret = retTex(x => { x.strokeStyle = '#4dff6a'; x.fillStyle = '#4dff6a'; x.shadowColor = '#3f6'; x.shadowBlur = 12; x.lineWidth = 9; x.lineCap = 'round';
      x.beginPath(); x.moveTo(98, 150); x.lineTo(128, 120); x.lineTo(158, 150); x.stroke(); x.beginPath(); x.arc(128, 104, 6, 0, 7); x.fill();
      x.lineWidth = 4; for (const a of [0, 1, 2, 3]) { const an = a * Math.PI / 2; x.beginPath(); x.moveTo(128 + Math.cos(an) * 96, 128 + Math.sin(an) * 96); x.lineTo(128 + Math.cos(an) * 116, 128 + Math.sin(an) * 116); x.stroke(); } });
    add(new THREE.PlaneGeometry(0.03, 0.03), ret, 0, 0, -0.03);
  } else if (kind === 'prism') {
    // kurzes Prismenvisier: kantiger Körper, großes Objektiv vorne, Okular mit Gummi hinten
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.006, 0.04, 0.055), blk, sx * 0.021, -0.003, 0.002);
    add(new THREE.BoxGeometry(0.04, 0.008, 0.055), blk, 0, 0.02, 0.002); add(new THREE.BoxGeometry(0.04, 0.008, 0.055), blk, 0, -0.022, 0.002);
    add(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 32, 1, true), blk, 0, 0, -0.034, Math.PI / 2);
    add(new THREE.TorusGeometry(0.023, 0.003, 8, 32), blk, 0, 0, -0.046);
    add(new THREE.CylinderGeometry(0.019, 0.017, 0.02, 32, 1, true), rubber, 0, 0, 0.038, Math.PI / 2);
    add(new THREE.TorusGeometry(0.018, 0.0035, 8, 32), rubber, 0, 0, 0.048);
    add(new THREE.BoxGeometry(0.012, 0.01, 0.014), blk, 0, 0.016, 0.0);          // Turm oben
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 16), blk, 0.024, 0, 0, 0, 0, Math.PI / 2); // Turm seitlich
    add(new THREE.BoxGeometry(0.032, 0.014, 0.06), blk, 0, -0.032, 0.002);       // Montage
    const glassM = new THREE.MeshStandardMaterial({ color: 0x6a5a40, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.9 });
    add(new THREE.CircleGeometry(0.02, 32), glassM, 0, 0, -0.045);
    add(new THREE.CircleGeometry(0.016, 32), glassM, 0, 0, 0.047);
    const ret = retTex(x => { x.strokeStyle = '#ffb030'; x.fillStyle = '#ffb030'; x.shadowColor = '#f90'; x.shadowBlur = 10; x.lineWidth = 7;
      x.beginPath(); x.moveTo(104, 150); x.lineTo(128, 122); x.lineTo(152, 150); x.stroke();
      x.lineWidth = 3; x.beginPath(); x.moveTo(128, 160); x.lineTo(128, 220); x.stroke(); for (const yy of [176, 196, 214]) { x.beginPath(); x.moveTo(118, yy); x.lineTo(138, yy); x.stroke(); }
      x.beginPath(); x.arc(128, 128, 118, 0, 7); x.lineWidth = 2; x.globalAlpha = .35; x.stroke(); });
    add(new THREE.PlaneGeometry(0.034, 0.034), ret, 0, 0, 0.03);
  } else {
    // Rotpunkt-Röhre (wie Aimpoint): Röhre, Klappkappen, Turm rechts + oben, hoher Montagefuß
    add(new THREE.CylinderGeometry(0.019, 0.019, 0.05, 32, 1, true), blk, 0, 0, -0.004, Math.PI / 2);
    for (const z of [-0.03, 0.022]) add(new THREE.TorusGeometry(0.019, 0.003, 8, 32), blk, 0, 0, z);
    add(new THREE.BoxGeometry(0.014, 0.012, 0.014), blk, 0, 0.022, -0.004);
    add(new THREE.BoxGeometry(0.012, 0.014, 0.014), blk, 0.022, 0, -0.004);
    add(new THREE.BoxGeometry(0.02, 0.02, 0.03), blk, 0, -0.026, -0.004);
    add(new THREE.BoxGeometry(0.03, 0.008, 0.04), blk, 0, -0.038, -0.004);
    // aufgeklappte Schutzkappen (Gummi, nach oben weg)
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 24), rubber, 0, 0.028, -0.042, -0.4);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 24), rubber, 0, 0.028, 0.034, 0.4);
    add(new THREE.CircleGeometry(0.018, 32), new THREE.MeshStandardMaterial({ color: 0xb04040, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.9 }), 0, 0, -0.028);
    const ret = retTex(x => { x.fillStyle = '#ff2a2a'; x.shadowColor = '#f00'; x.shadowBlur = 14; x.beginPath(); x.arc(128, 128, 10, 0, 7); x.fill(); });
    add(new THREE.PlaneGeometry(0.03, 0.03), ret, 0, 0, -0.027);
  }
  h.traverse(o => { o.castShadow = false; });
  return h;
}let OBJL, MTLL, partBase = 'models/';
async function part(file, size, alongZ) {
  const mtl = await new MTLL().setPath(partBase).loadAsync(file + '.mtl'); mtl.preload();
  const obj = await new OBJL().setMaterials(mtl).setPath(partBase).loadAsync(file + '.obj');
  obj.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(pbr) : pbr(o.material); });
  let box = new THREE.Box3().setFromObject(obj), sz = box.getSize(new THREE.Vector3());
  if (alongZ && sz.x > sz.z) obj.rotation.y = Math.PI / 2;
  const g = new THREE.Group(); g.add(obj); g.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(g); sz = box.getSize(new THREE.Vector3());
  const s = size / (alongZ ? sz.z : sz.y); g.scale.setScalar(s);
  const c = box.getCenter(new THREE.Vector3()); obj.position.sub(c.applyEuler(new THREE.Euler(0, 0, 0)));
  const out = new THREE.Group(); out.add(g); return out;
}
export async function applyModels(ALL, base = 'models/') {
  const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
  const { MTLLoader } = await import('three/addons/loaders/MTLLoader.js');
  const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
  OBJL = OBJLoader; MTLL = MTLLoader; partBase = base;
  // Texturen, die im FBX verlinkt sind, nicht laden (wir setzen eigene)
  const mgr = new THREE.LoadingManager(); mgr.setURLModifier(u => /\.(png|jpe?g|tga|tif)$/i.test(u) ? 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' : u);
  const texL = new THREE.TextureLoader();
  const tex = (u, srgb) => new Promise(r => texL.load(u, t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; r(t); }, undefined, () => r(null)));
  await Promise.all(Object.entries(FILES).map(async ([key, [len, sightDrop, forceFlip]]) => {
    if (!ALL[key]) return;
    const dir = base + 'guns/' + key + '/';
    const [fbx, map, nrm, rough, metal, dx] = await Promise.all([new FBXLoader(mgr).loadAsync(dir + 'model.fbx'), tex(dir + 'color.jpg', true), tex(dir + 'normal.jpg'), tex(dir + 'rough.jpg'), tex(dir + 'metal.jpg'), ['ak', 'grease', 'shotgun'].includes(key)]);
    const mat = new THREE.MeshStandardMaterial({ map, normalMap: nrm, roughnessMap: rough, metalnessMap: metal, roughness: 1, metalness: metal ? 1 : 0.4, envMapIntensity: 1.3 });
    if (nrm && dx) mat.normalScale.set(1, -1);
    fbx.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = false; } if (o.isLight || o.isCamera) o.visible = false; });
    const obj = new THREE.Group(); obj.add(fbx);
    // Ausrichten: längste Achse -> z
    obj.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(obj), sz = box.getSize(new THREE.Vector3());
    if (sz.y > sz.z && sz.y > sz.x) { obj.rotation.x = Math.PI / 2; obj.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(obj); sz = box.getSize(new THREE.Vector3()); }
    if (sz.x > sz.z) obj.rotation.y = Math.PI / 2;
    obj.updateMatrixWorld(true);
    // Alle Punkte einsammeln
    const pts = [];
    obj.traverse(o => { if (o.isMesh) { const p = o.geometry.attributes.position; const v = new THREE.Vector3(); for (let i = 0; i < p.count; i += 2) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).clone()); } });
    box = new THREE.Box3().setFromPoints(pts); sz = box.getSize(new THREE.Vector3()); const ctr = box.getCenter(new THREE.Vector3());
    // Mündung finden: Griff/Magazin hängen unten und eher hinten
    const low = pts.filter(p => p.y < box.min.y + sz.y * 0.3); const lowZ = low.reduce((s, p) => s + p.z, 0) / Math.max(1, low.length);
    const flip = forceFlip ?? (lowZ < ctr.z); // Griff auf -z => Mündung ist +z => umdrehen
    const s = len / sz.z;
    const wrap = new THREE.Group(); wrap.add(obj); wrap.scale.setScalar(s); if (flip) wrap.rotation.y = Math.PI;
    wrap.updateMatrixWorld(true);
    const P2 = pts.map(p => p.clone().applyMatrix4(new THREE.Matrix4().makeScale(s, s, s)).applyAxisAngle(new THREE.Vector3(0, 1, 0), flip ? Math.PI : 0));
    const b2 = new THREE.Box3().setFromPoints(P2);
    // Griff = tiefste Punkte in der hinteren Hälfte
    const rear = P2.filter(p => p.z > (b2.min.z + b2.max.z) / 2 && p.y < b2.min.y + (b2.max.y - b2.min.y) * 0.35);
    const grip = rear.length ? rear.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(rear.length) : new THREE.Vector3(0, b2.min.y, b2.max.z * 0.5);
    // Mündungshöhe
    const tip = P2.filter(p => p.z < b2.min.z + 0.02); const boreY = tip.reduce((a, p) => a + p.y, 0) / Math.max(1, tip.length);
    // Handschutz unten bei 60 % nach vorne
    const fz = grip.z + (b2.min.z - grip.z) * 0.55; const slice = P2.filter(p => Math.abs(p.z - fz) < 0.03);
    const foreY = slice.length ? Math.min(...slice.map(p => p.y)) : boreY - 0.03;
    // Verschieben: Visierlinie (oben) auf sightY, Griff bei z = +0.07
    const w = ALL[key], m = w.model, sightY = 0.1;
    const off = new THREE.Vector3(-(b2.min.x + b2.max.x) / 2, sightY + sightDrop - b2.max.y, 0.07 - grip.z);
    wrap.position.copy(off);
    // Altes Modell ausblenden, Hände/Mündungsfeuer behalten
    m.g.children.slice().forEach(c => { if (c !== m.rhand && c !== m.lhand && c !== m.flash) m.g.remove(c); });
    m.g.add(wrap);
    m.sightY = sightY; m.scoped = key === 'sniper';
    m.flash.position.set(0, boreY + off.y, b2.min.z + off.z - 0.02);
    m.rhHome.set(0, grip.y + off.y + 0.05, grip.z + off.z); m.rhand.position.copy(m.rhHome);
    m.lhHome.set(-0.005, foreY + off.y - 0.01, fz + off.z); m.lhand.position.copy(m.lhHome);
    if (key === 'pistol') m.oneHand = true; // Pistole einhändig (wie viele Shooter), sonst verknoten sich die Hände
    if (key === 'pistol') { m.rhand.children.forEach((ch, i) => { if (i < 6) ch.visible = false; }); }
    if (key === 'pistol') { m.lhHome.set(-0.02, grip.y + off.y + 0.02, grip.z + off.z + 0.01); m.lhand.position.copy(m.lhHome); }
    m.eject.set(0.03, sightY - 0.04, grip.z + off.z - 0.12);
    // ---- Zielvisiere & Anbauteile ----
    const muzzleZ = b2.min.z + off.z, boreAbs = boreY + off.y;
    if (OPTIC[key]) {
      // Höhe der Waffe genau unter dem Visier messen (nicht die höchste Stelle der ganzen Waffe) -> Visier sitzt auf
      // Visier auf das Gehäuse: ca. 40 % der Waffenlänge von hinten (Mündung ist -z)
      const sZ = b2.max.z - (b2.max.z - b2.min.z) * ({ ar: 0.4, ak: 0.42, smg: 0.45, grease: 0.42, shotgun: 0.42 }[key] ?? 0.4);
      const under = P2.filter(p => Math.abs(p.z - sZ) < 0.035 && Math.abs(p.x - (b2.min.x + b2.max.x) / 2) < 0.02);
      const top = (under.length ? Math.max(...under.map(p => p.y)) : b2.max.y) + off.y, sightH = 0.1;
      const baseD = { reflex: 0.044, prism: 0.039, tube: 0.042 }[OPTIC[key]] ?? 0.045;
      const lift = sightH - baseD - top + 0.002; wrap.position.y += lift; // Waffe unter das Visier schieben
      for (const k of ['rhHome', 'lhHome']) m[k].y += lift; m.rhand.position.copy(m.rhHome); m.lhand.position.copy(m.lhHome);
      m.flash.position.y += lift;
      const holo = OPTIC[key] !== 'tube';
      const sight = makeOptic(OPTIC[key]); sight.position.set(0, sightH, sZ + off.z); m.g.add(sight);
      m.sightY = sightH; m.adsZ = { reflex: -0.18, prism: -0.25, tube: -0.29 }[OPTIC[key]] ?? -0.2;
    }

    // Magazin/Verschluss sind Teil des Modells -> Platzhalter
    m.mag = new THREE.Object3D(); m.g.add(m.mag); m.magHome = m.mag.position.clone();
    m.bolt = new THREE.Object3D(); m.g.add(m.bolt); m.boltHome = m.bolt.position.clone();
    m.g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  }));
}

// Patronenhülse
export const casingGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 10);
