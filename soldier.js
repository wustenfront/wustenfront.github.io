import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// ---- Echtes Soldaten-Modell (three.js-Beispiel "Soldier.glb", Mixamo-Rig mit Idle/Walk/Run) ----
let GLB = null;
try {
  const g = await new GLTFLoader().loadAsync('models/chars/Soldier.glb');
  g.scene.updateMatrixWorld(true); let headY = 1.6; g.scene.traverse(o => { if (o.isBone && o.name === 'mixamorigHead') headY = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).y; });
  GLB = { scene: g.scene, anims: g.animations, k: 1.6 / headY };
} catch (e) { console.warn('Soldier.glb nicht geladen – nutze eigene Figuren', e); }
const TEAM_TINT = { b: 0xa9bcd8, r: 0xe6b88a };
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
// Knochen so drehen, dass die Richtung (bone -> child) auf "dir" (Welt) zeigt
function aimBone(bone, child, dir) {
  bone.updateWorldMatrix(true, false); child.updateWorldMatrix(false, false);
  const a = _v1.setFromMatrixPosition(bone.matrixWorld), b = _v2.setFromMatrixPosition(child.matrixWorld);
  const cur = b.sub(a).normalize();
  const rot = _q1.setFromUnitVectors(cur, dir);
  const bw = bone.getWorldQuaternion(_q2);
  const pw = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pw.invert().multiply(rot.multiply(bw)));
  bone.updateWorldMatrix(false, true);
}
function boneIK(up, fo, hand, T, pole) {
  up.updateWorldMatrix(true, true);
  const S = new THREE.Vector3().setFromMatrixPosition(up.matrixWorld), E = new THREE.Vector3().setFromMatrixPosition(fo.matrixWorld), W = new THREE.Vector3().setFromMatrixPosition(hand.matrixWorld);
  const a = S.distanceTo(E), b = E.distanceTo(W);
  const d = _v3.copy(T).sub(S); let L = Math.min(Math.max(d.length(), 0.05), a + b - 0.001); d.normalize();
  const cosA = (a * a + L * L - b * b) / (2 * a * L), A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const side = _v4.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  const Ed = S.clone().addScaledVector(d, a * Math.cos(A)).addScaledVector(side, a * Math.sin(A));
  aimBone(up, fo, Ed.clone().sub(S).normalize());
  const E2 = new THREE.Vector3().setFromMatrixPosition(fo.matrixWorld);
  aimBone(fo, hand, T.clone().sub(E2).normalize());
}

// ============ Soldaten-Modell mit Gelenken, IK-Armen und Animationen ============
// Blickrichtung -z, Füße bei y = 0.

function camo(base, spots) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  for (const col of spots) { x.fillStyle = col; for (let i = 0; i < 18; i++) { x.beginPath(); const cx = Math.random() * 256, cy = Math.random() * 256; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28, r = 8 + Math.random() * 20; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.fill(); } }
  for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * .12})`; x.fillRect(Math.random() * 256, Math.random() * 256, 1, 1); }
  // Nähte
  x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 2; for (let i = 0; i < 256; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t;
}
function faceTex(skin, beard) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = skin; x.fillRect(0, 0, 128, 128);
  const g = x.createRadialGradient(64, 70, 10, 64, 70, 80); g.addColorStop(0, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(0,0,0,.25)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  if (beard) { x.fillStyle = beard; x.globalAlpha = 0.55; x.beginPath(); x.ellipse(64, 100, 40, 30, 0, 0, 7); x.fill(); x.globalAlpha = 1; }
  // Augenbrauen, Augen, Nase, Mund
  x.fillStyle = 'rgba(40,25,15,.9)'; x.fillRect(30, 40, 24, 5); x.fillRect(74, 40, 24, 5);
  x.fillStyle = '#f2efe8'; x.beginPath(); x.ellipse(42, 54, 9, 5, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(86, 54, 9, 5, 0, 0, 7); x.fill();
  x.fillStyle = '#3a2a1a'; x.beginPath(); x.arc(43, 54, 4, 0, 7); x.fill(); x.beginPath(); x.arc(87, 54, 4, 0, 7); x.fill();
  x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(60, 60, 8, 22);
  x.fillStyle = 'rgba(90,40,35,.8)'; x.fillRect(48, 92, 32, 5);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const SKINS = ['#e0b896', '#c99a72', '#a87452', '#7a5236', '#f0cda8'];
const BEARDS = [null, '#3a2a1a', null, '#1a120c', '#5a4028'];
const TEAMS = {
  b: { cloth: camo('#5d6650', ['#434b38', '#7d8466', '#2f3526', '#6f6a4c']), vest: 0x2e3328, band: 0x2f7dff, helmet: 0x3e4535 },
  r: { cloth: camo('#a8916a', ['#7f6a4a', '#c9b48c', '#5e4d35', '#94704a']), vest: 0x5e4f38, band: 0xff3b30, helmet: 0x7d6a4a },
};
const mats = {};
function tm(team) {
  if (mats[team]) return mats[team];
  const T = TEAMS[team];
  return mats[team] = {
    cloth: new THREE.MeshStandardMaterial({ map: T.cloth, roughness: 0.95 }),
    vest: new THREE.MeshStandardMaterial({ color: T.vest, roughness: 0.85 }),
    band: new THREE.MeshStandardMaterial({ color: T.band, roughness: 0.6, emissive: T.band, emissiveIntensity: 0.25 }),
    helmet: new THREE.MeshStandardMaterial({ color: T.helmet, roughness: 0.75, metalness: 0.1 }),
  };
}
const M = {
  boot: new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.8 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x24221c, roughness: 0.85 }),
  strap: new THREE.MeshStandardMaterial({ color: 0x2a2a24, roughness: 0.9 }),
  goggle: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2, metalness: 0.8 }),
  lens: new THREE.MeshStandardMaterial({ color: 0xffa040, roughness: 0.05, metalness: 1, emissive: 0x3a1a00 }),
  gunPlaceholder: new THREE.MeshStandardMaterial({ color: 0x222326, roughness: 0.5, metalness: 0.6 }),
  sole: new THREE.MeshStandardMaterial({ color: 0x151310, roughness: 0.95 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.4, metalness: 0.8 }),
  tq: new THREE.MeshStandardMaterial({ color: 0xb02020, roughness: 0.8 }),
  balaclava: new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: 0.95 }),
  shemagh: new THREE.MeshStandardMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#d8ccb0'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#5a4a3a'; x.lineWidth = 2; for (let i = 0; i < 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1); return t; })(), roughness: 1 }),
};
const rb = (w, h, d, m, r = 0.03) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)), m);
const cap = (r, len, m) => { const g = new THREE.CapsuleGeometry(r, len, 4, 10); g.translate(0, -len / 2 - r * 0.3, 0); return new THREE.Mesh(g, m); }; // zeigt nach -y

const UP = new THREE.Vector3(0, -1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function ik(upper, lower, hand, S, T, a, b, pole) {
  const d = _a.copy(T).sub(S); const full = d.length(); let L = Math.min(Math.max(full, 0.05), a + b - 0.002); d.normalize();
  // zu weit weg: Unterarm minimal strecken, damit die Hand immer an der Waffe bleibt
  const stretch = full > L ? (full - a * 0.995) / b : 1; lower.scale.y = Math.min(1.25, stretch); if (full > L) L = Math.min(full, a + b * 1.25);
  const cosA = (a * a + L * L - b * b) / (2 * a * L), A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const side = _b.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  const E = _c.copy(S).addScaledVector(d, a * Math.cos(A)).addScaledVector(side, a * Math.sin(A));
  upper.position.copy(S); upper.quaternion.setFromUnitVectors(UP, E.clone().sub(S).normalize());
  const T2 = S.clone().addScaledVector(d, L);
  lower.position.copy(E); lower.quaternion.setFromUnitVectors(UP, T2.clone().sub(E).normalize());
  hand.position.copy(T2); hand.quaternion.copy(lower.quaternion);
}

export function createSoldier(team, seed = Math.random()) {
  const T = tm(team), si = Math.floor(seed * SKINS.length);
  const skin = new THREE.MeshStandardMaterial({ color: SKINS[si], roughness: 0.7 });
  const face = new THREE.MeshStandardMaterial({ map: faceTex(SKINS[si], BEARDS[si]), roughness: 0.7 });
  const shadow = o => { o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };

  const root = new THREE.Group();
  const v = Math.floor(seed * 9973) % 4;              // Kopfbedeckungs-Variante
  const build = 0.94 + ((seed * 7.31) % 1) * 0.12;    // leicht unterschiedliche Statur
  // konische Glieder, zeigen nach -y, mit runden Enden
  const limb = (r1, r2, len, m) => {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 14), m); c.position.y = -len / 2; g.add(c);
    const a = new THREE.Mesh(new THREE.SphereGeometry(r1, 14, 8), m); g.add(a);
    const b = new THREE.Mesh(new THREE.SphereGeometry(r2, 14, 8), m); b.position.y = -len; g.add(b);
    return g;
  };
  const hips = new THREE.Group(); hips.position.y = 0.95; hips.scale.setScalar(build); root.add(hips);
  const pelvis = rb(0.33, 0.2, 0.21, T.cloth, 0.08); pelvis.position.y = 0.02; hips.add(pelvis);
  const belt = rb(0.35, 0.055, 0.235, M.strap, 0.02); belt.position.y = 0.11; hips.add(belt);
  const buckle = rb(0.05, 0.04, 0.01, M.metal, 0.005); buckle.position.set(0, 0.11, -0.12); hips.add(buckle);
  const holster = rb(0.07, 0.15, 0.05, M.strap, 0.015); holster.position.set(0.19, -0.02, 0.02); hips.add(holster);
  for (const s of [-1, 1]) { const dp = rb(0.07, 0.09, 0.06, T.vest, 0.02); dp.position.set(s * 0.1, 0.07, 0.13); hips.add(dp); } // Gürteltaschen hinten
  // Beine
  const leg = side => {
    const thigh = new THREE.Group(); thigh.position.set(side * 0.1, 0, 0); hips.add(thigh);
    thigh.add(limb(0.085, 0.064, 0.42, T.cloth));
    const pocket = rb(0.04, 0.12, 0.11, T.cloth, 0.02); pocket.position.set(side * 0.075, -0.2, 0); thigh.add(pocket);
    const knee = new THREE.Group(); knee.position.y = -0.44; thigh.add(knee);
    const pad = rb(0.11, 0.11, 0.05, M.strap, 0.03); pad.position.set(0, -0.02, -0.06); knee.add(pad);
    knee.add(limb(0.063, 0.048, 0.38, T.cloth));
    const ankle = new THREE.Group(); ankle.position.y = -0.44; knee.add(ankle);
    const boot = rb(0.12, 0.15, 0.2, M.boot, 0.05); boot.position.set(0, -0.0, -0.02); ankle.add(boot);
    const toe = rb(0.115, 0.09, 0.12, M.boot, 0.04); toe.position.set(0, -0.035, -0.12); ankle.add(toe);
    const sole = rb(0.125, 0.025, 0.3, M.sole, 0.01); sole.position.set(0, -0.075, -0.06); ankle.add(sole);
    return { thigh, knee, ankle };
  };
  const L = leg(-1), R = leg(1);
  // Oberkörper: Hemd + Plattenträger mit Taschen
  const spine = new THREE.Group(); spine.position.y = 0.1; hips.add(spine);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.42, 16), T.cloth); torso.scale.z = 0.62; torso.position.y = 0.2; spine.add(torso);
  const chest = new THREE.Group(); chest.position.y = 0.32; spine.add(chest);
  const vest = rb(0.4, 0.36, 0.27, T.vest, 0.06); vest.position.y = 0.0; chest.add(vest);
  const plate = rb(0.3, 0.3, 0.03, T.vest, 0.02); plate.position.set(0, 0.03, -0.145); chest.add(plate);
  const cumm = rb(0.42, 0.09, 0.29, T.vest, 0.03); cumm.position.y = -0.17; chest.add(cumm);
  for (let i = 0; i < 3; i++) { const p = rb(0.085, 0.13, 0.055, T.vest, 0.02); p.position.set(-0.1 + i * 0.1, -0.08, -0.17); chest.add(p); const fl = rb(0.087, 0.03, 0.06, M.strap, 0.01); fl.position.set(-0.1 + i * 0.1, -0.02, -0.172); chest.add(fl); } // Magazintaschen
  const radio = rb(0.07, 0.15, 0.055, M.strap, 0.02); radio.position.set(-0.17, 0.08, -0.13); chest.add(radio);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.25, 4), M.strap); ant.position.set(-0.19, 0.27, -0.11); ant.rotation.z = 0.15; chest.add(ant);
  const tq = rb(0.04, 0.09, 0.04, M.tq, 0.012); tq.position.set(0.13, 0.12, -0.155); chest.add(tq);
  for (const s of [-1, 1]) { const st = rb(0.07, 0.03, 0.3, T.vest, 0.012); st.position.set(s * 0.12, 0.19, 0); chest.add(st); } // Schultergurte
  const pack = rb(0.3, 0.38, 0.14, T.vest, 0.06); pack.position.set(0, 0.0, 0.2); chest.add(pack);
  const hyd = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), M.strap); hyd.position.set(0.14, 0.05, 0.09); chest.add(hyd);
  // Team-Kennung: farbige Schulterpatches + leuchtende Streifen hinten
  for (const s of [-1, 1]) { const sh = limb(0.075, 0.07, 0.02, T.cloth); sh.position.set(s * 0.21, 0.15, 0); chest.add(sh);
    const patch = rb(0.012, 0.07, 0.08, T.band, 0.01); patch.position.set(s * 0.275, 0.08, 0); chest.add(patch); }
  const ir = rb(0.12, 0.04, 0.01, T.band, 0.01); ir.position.set(0, 0.2, 0.275); chest.add(ir);
  // Kopf
  const neck = new THREE.Group(); neck.position.y = 0.2; chest.add(neck);
  const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 12), skin); nk.position.y = 0.04; neck.add(nk);
  const head = new THREE.Group(); head.position.y = 0.1; neck.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 14), v === 3 ? M.balaclava : skin); skull.scale.set(0.95, 1.12, 1.05); skull.position.y = 0.1; head.add(skull);
  const jaw = rb(0.15, 0.08, 0.16, v === 3 ? M.balaclava : skin, 0.05); jaw.position.set(0, 0.035, -0.02); head.add(jaw);
  const fc = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.19), v === 3 ? new THREE.MeshStandardMaterial({ map: faceTex('#202020', null), roughness: 0.9 }) : face); fc.position.set(0, 0.09, -0.108); fc.rotation.y = Math.PI; head.add(fc);
  const nose = rb(0.03, 0.05, 0.035, v === 3 ? M.balaclava : skin, 0.012); nose.position.set(0, 0.085, -0.118); head.add(nose);
  for (const s of [-1, 1]) { const ear = rb(0.025, 0.055, 0.04, skin, 0.012); ear.position.set(s * 0.1, 0.09, 0); head.add(ear); }
  // Kopfbedeckung je nach Variante
  const helm = new THREE.Group(); head.add(helm);
  if (v === 0 || v === 1) {
    // Gefechtshelm mit Rand, NVG-Halterung, Seitenschienen, Bezug in Teamfarbe
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.138, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), T.helmet); sh.scale.set(1, 0.9, 1.1); sh.position.y = 0.13; helm.add(sh);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.137, 0.01, 6, 28), T.helmet); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.1, 1); rim.position.y = 0.115; helm.add(rim);
    const mount = rb(0.05, 0.04, 0.025, M.strap, 0.01); mount.position.set(0, 0.2, -0.15); helm.add(mount);
    for (const s of [-1, 1]) { const rail = rb(0.015, 0.04, 0.1, M.strap, 0.006); rail.position.set(s * 0.137, 0.16, -0.01); helm.add(rail); }
    const hb = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.011, 6, 28), T.band); hb.rotation.x = Math.PI / 2; hb.scale.set(1, 1.1, 1); hb.position.y = 0.165; helm.add(hb);
    if (v === 0) { const gog = new THREE.Group(); gog.position.set(0, 0.215, -0.11); gog.rotation.x = -0.4; helm.add(gog);
      const fr = rb(0.17, 0.05, 0.03, M.goggle, 0.015); gog.add(fr); const lz = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.035), M.lens); lz.position.z = -0.016; lz.rotation.y = Math.PI; gog.add(lz); }
    else { for (const s of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14), M.strap); cup.rotation.z = Math.PI / 2; cup.position.set(s * 0.115, 0.09, 0); head.add(cup); }
      const glasses = rb(0.15, 0.035, 0.02, M.goggle, 0.01); glasses.position.set(0, 0.11, -0.115); head.add(glasses); }
    const chin = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 4, 16, Math.PI), M.strap); chin.position.set(0, 0.09, 0); chin.rotation.set(0, Math.PI / 2, Math.PI); head.add(chin);
  } else if (v === 2) {
    // Buschhut + Schal (Shemagh)
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.09, 18), T.cloth); crown.position.y = 0.2; helm.add(crown);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 24), T.cloth); brim.position.y = 0.16; brim.rotation.x = 0.05; helm.add(brim);
    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.117, 0.117, 0.025, 18, 1, true), T.band); hb.position.y = 0.175; helm.add(hb);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.04, 8, 18), M.shemagh); scarf.rotation.x = Math.PI / 2; scarf.position.set(0, -0.02, 0); head.add(scarf);
    const glasses = rb(0.15, 0.035, 0.02, M.goggle, 0.01); glasses.position.set(0, 0.11, -0.115); head.add(glasses);
  } else {
    // Basecap rückwärts + Headset über Sturmhaube
    const capT = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), T.helmet); capT.scale.set(1, 0.75, 1.08); capT.position.y = 0.15; helm.add(capT);
    const visor = rb(0.14, 0.012, 0.09, T.helmet, 0.005); visor.position.set(0, 0.155, 0.14); helm.add(visor);
    const hb = rb(0.05, 0.04, 0.01, T.band, 0.005); hb.position.set(0, 0.2, -0.105); helm.add(hb);
    for (const s of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14), M.strap); cup.rotation.z = Math.PI / 2; cup.position.set(s * 0.115, 0.09, 0); head.add(cup); }
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.008, 4, 16, Math.PI), M.strap); arc.position.y = 0.09; arc.rotation.y = Math.PI / 2; arc.rotation.order = 'YXZ'; head.add(arc);
  }
  // Arme (direkt unter chest, per IK) – Ärmel hochgekrempelt, Handschuhe mit Fingern
  const arm = () => {
    const upper = new THREE.Group(); upper.add(limb(0.064, 0.055, 0.27, T.cloth)); chest.add(upper);
    const lower = new THREE.Group(); lower.add(limb(0.054, 0.042, 0.25, T.cloth));
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.012, 6, 14), T.cloth); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.22; lower.add(cuff); chest.add(lower);
    const hand = new THREE.Group();
    const palm = rb(0.075, 0.085, 0.045, M.glove, 0.02); palm.position.y = -0.035; hand.add(palm);
    const fing = rb(0.07, 0.05, 0.05, M.glove, 0.018); fing.position.set(0, -0.085, -0.018); fing.rotation.x = 0.7; hand.add(fing);
    const thumb = rb(0.022, 0.05, 0.022, M.glove, 0.01); thumb.position.set(-0.04, -0.04, -0.02); thumb.rotation.z = 0.5; hand.add(thumb);
    chest.add(hand);
    return { upper, lower, hand };
  };
  const aL = arm(), aR = arm();
  // Waffe
  const gunMount = new THREE.Group(); gunMount.position.set(0.1, 0.06, -0.12); chest.add(gunMount);
  const gunPivot = new THREE.Group(); gunMount.add(gunPivot);
  const ph = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.8), M.gunPlaceholder); ph.position.z = -0.25; gunPivot.add(ph);
  const gripR = new THREE.Vector3(0, -0.07, 0.05), gripL = new THREE.Vector3(0, -0.03, -0.35);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.0, -0.7); gunPivot.add(muzzle);
  shadow(root);

  const S = {
    root, hips, spine, chest, head, neck, L, R, aL, aR, gunMount, gunPivot, muzzle, helm,
    gripR, gripL, walk: 0, crouchA: 0, aimA: 1, kick: 0, hitT: 0, hitDir: 0, reloadA: 0,
    setGun(model, rgrip, lgrip, muzzleZ, muzzleY) {
      gunPivot.clear(); gunPivot.add(model); gunPivot.add(muzzle);
      model.traverse(c => { if (c.isMesh) { c.castShadow = true; } });
      S.gripR.copy(rgrip); S.gripL.copy(lgrip); muzzle.position.set(0, muzzleY, muzzleZ);
    },
    // state: {speed, aiming, crouch, pitch, reload(0..1 or -1), dead, deathT, deathDir, fallSide}
    update(dt, st) {
      const spd = st.speed, run = Math.min(1, spd / 3.5), sprint = spd > 5 && !st.aiming ? 1 : 0;
      S.crouchA += ((st.crouch ? 1 : 0) - S.crouchA) * Math.min(1, dt * 8);
      S.aimA += ((st.aiming ? 1 : 0) - S.aimA) * Math.min(1, dt * 8);
      S.kick = Math.max(0, S.kick - dt * 10); S.hitT = Math.max(0, S.hitT - dt * 4);
      if (st.dead) return S.die(dt, st);
      root.rotation.set(0, 0, 0);
      S.walk += spd * dt * (sprint ? 1.9 : 2.5);
      const w = S.walk, c = S.crouchA;
      // Beine
      const swing = Math.sin(w) * 0.7 * run;
      L.thigh.rotation.x = -swing - c * 1.1; R.thigh.rotation.x = swing - c * 0.25;
      L.knee.rotation.x = (Math.max(0, Math.sin(w + 1.2)) * 1.1 * run) + c * 1.7; R.knee.rotation.x = (Math.max(0, Math.sin(w + 1.2 + Math.PI)) * 1.1 * run) + c * 2.1;
      L.ankle.rotation.x = -L.thigh.rotation.x - L.knee.rotation.x * 0.6; R.ankle.rotation.x = -R.thigh.rotation.x - R.knee.rotation.x * 0.6;
      hips.position.y = 0.95 - c * 0.42 + Math.abs(Math.cos(w)) * 0.05 * run;
      hips.rotation.y = Math.sin(w) * 0.12 * run;
      // Oberkörper
      const lean = sprint * 0.25 + run * 0.06;
      spine.rotation.x = -lean + c * 0.15; spine.rotation.y = -hips.rotation.y * 0.9;
      chest.rotation.x = -st.pitch * 0.6 * S.aimA + S.kick * 0.05 + Math.sin(S.hitT * 9) * S.hitT * 0.2;
      chest.rotation.z = S.hitT * 0.15 * S.hitDir;
      head.rotation.x = -st.pitch * 0.35 * S.aimA - (1 - S.aimA) * 0.1;
      // Waffenhaltung
      const lower = (1 - S.aimA) * 0.55 + sprint * 0.4;
      gunMount.rotation.set(-lower + S.kick * 0.08, sprint * 0.5 + (1 - S.aimA) * 0.25, sprint * 0.2);
      gunMount.position.set(0.1 - sprint * 0.05, 0.06 - lower * 0.08, -0.12 - S.aimA * 0.06 + S.kick * 0.04);
      gunPivot.rotation.set(0, 0, 0);
      if (st.reload >= 0) { const e = Math.sin(st.reload * Math.PI); gunPivot.rotation.set(-e * 0.3, 0, e * 0.6); }
      S.solveArms(st);
    },
    solveArms(st) {
      chest.updateMatrixWorld(true); gunPivot.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(chest.matrixWorld).invert();
      const toChest = p => p.clone().applyMatrix4(gunPivot.matrixWorld).applyMatrix4(inv);
      const rT = toChest(S.gripR); let lT = toChest(S.gripL);
      if (st.reload >= 0) { const e = Math.sin(Math.min(1, st.reload * 1.3) * Math.PI); lT.lerp(new THREE.Vector3(-0.05, -0.25, -0.15), e * 0.7); }
      ik(aR.upper, aR.lower, aR.hand, new THREE.Vector3(0.21, 0.15, 0), rT, 0.29, 0.27, new THREE.Vector3(0.6, -0.8, 0.3));
      ik(aL.upper, aL.lower, aL.hand, new THREE.Vector3(-0.21, 0.15, 0), lT, 0.29, 0.27, new THREE.Vector3(-0.8, -0.6, 0.1));
    },
    die(dt, st) {
      // Zusammensacken -> Umfallen (mit Schwung), Gewehr fällt raus
      const t = st.deathT, k1 = Math.min(1, t / 0.25), ease = x => x * x;
      const k2 = Math.min(1, Math.max(0, (t - 0.12) / 0.55));
      const fall = ease(k2), bounce = k2 >= 1 ? Math.sin(Math.min(1, (t - 0.67) / 0.25) * Math.PI) * 0.06 : 0;
      const dir = st.deathDir; // +1 nach hinten, -1 nach vorne
      root.rotation.x = dir * fall * 1.45 - bounce * dir; root.rotation.z = st.fallSide * fall * 0.35;
      hips.position.y = 0.95 - k1 * 0.25 - fall * 0.55;
      L.knee.rotation.x = k1 * 1.3 * (1 - fall * 0.7); R.knee.rotation.x = k1 * 0.8 * (1 - fall * 0.5);
      L.thigh.rotation.x = -k1 * 0.7 * (1 - fall * 0.6) + fall * 0.3 * dir; R.thigh.rotation.x = -k1 * 0.3 + fall * 0.4 * dir;
      spine.rotation.x = -dir * k1 * 0.3 + fall * 0.2 * dir; chest.rotation.x = dir * fall * 0.2; head.rotation.x = dir * fall * 0.5;
      // Arme werden schlaff
      const lim = (a, s) => { a.lower.scale.y = 1;
        a.upper.position.set(s * 0.22, 0.15, 0); a.upper.rotation.set(-dir * fall * 2.2 + 0.2, 0, s * (0.3 + fall * 0.9));
        a.lower.position.copy(a.upper.position).add(new THREE.Vector3(0, -0.3, 0).applyQuaternion(a.upper.quaternion));
        a.lower.rotation.set(a.upper.rotation.x - 0.4 * k1, 0, a.upper.rotation.z);
        a.hand.position.copy(a.lower.position).add(new THREE.Vector3(0, -0.28, 0).applyQuaternion(a.lower.quaternion)); a.hand.quaternion.copy(a.lower.quaternion);
      };
      lim(aL, -1); lim(aR, 1);
      gunMount.visible = t < 0.15;
    },
    reset() { root.rotation.set(0, 0, 0); gunMount.visible = true; hips.position.y = 0.95; S.kick = 0; S.hitT = 0; },
  };
  if (GLB) useGLB(S, team, T);
  return S;
}

// Eigene Figur unsichtbar als "Logik-Skelett" behalten (Waffe, Treffer, Tod), echtes Modell darüber
function useGLB(S, team, T) {
  const { root, gunMount } = S;
  const keep = new Set(); gunMount.traverse(o => keep.add(o));
  root.traverse(o => { if (o.isMesh && !keep.has(o)) o.visible = false; });
  const skin = SkeletonUtils.clone(GLB.scene); skin.scale.setScalar(GLB.k); root.add(skin);
  const tint = TEAM_TINT[team];
  skin.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.material = o.material.clone(); o.material.color.setHex(tint); } });
  const B = {}; skin.traverse(o => { if (o.isBone) B[o.name.replace('mixamorig', '')] = o; });
  const mixer = new THREE.AnimationMixer(skin);
  const act = {}; for (const a of GLB.anims) { act[a.name] = mixer.clipAction(a); act[a.name].play(); act[a.name].setEffectiveWeight(0); }
  // Helm mit Teamband auf den Kopfknochen
  skin.updateMatrixWorld(true);
  const hs = B.Head.getWorldScale(new THREE.Vector3()).x;
  const helm = new THREE.Group(); helm.scale.setScalar(1 / hs); helm.position.set(0, 0.1 / hs, 0.01 / hs); B.Head.add(helm);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.135, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), T.helmet); shell.scale.set(1, 0.9, 1.12); helm.add(shell);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.013, 6, 28), T.band); band.rotation.x = Math.PI / 2; band.scale.set(1, 1.12, 1); band.position.y = 0.035; helm.add(band);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.134, 0.009, 6, 28), T.helmet); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.12, 1); rim.position.y = -0.005; helm.add(rim);
  helm.traverse(o => { if (o.isMesh) o.castShadow = true; });
  S.helm = helm;
  // Armbinde in Teamfarbe
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.07, 14, 1, true), T.band); const as = B.LeftArm.getWorldScale(new THREE.Vector3()).x;
  arm.scale.setScalar(1 / as); arm.position.set(0, 0.12 / as, 0); B.LeftArm.add(arm);

  const baseUpdate = S.update.bind(S), baseReset = S.reset.bind(S);
  const w = { Idle: 1, Walk: 0, Run: 0 };
  S.update = (dt, st) => {
    baseUpdate(dt, st);
    const spd = st.speed || 0;
    const tgt = st.dead ? { Idle: 1, Walk: 0, Run: 0 } : spd > 3.6 ? { Idle: 0, Walk: 0, Run: 1 } : spd > 0.3 ? { Idle: 0, Walk: 1, Run: 0 } : { Idle: 1, Walk: 0, Run: 0 };
    for (const k in w) { w[k] += (tgt[k] - w[k]) * Math.min(1, dt * 8); act[k].setEffectiveWeight(w[k]); }
    act.Walk.timeScale = Math.max(0.6, spd / 1.6); act.Run.timeScale = Math.max(0.7, spd / 5);
    mixer.update(st.dead ? 0 : dt);
    // Ducken: ganzes Modell absenken und leicht beugen
    skin.position.y = -S.crouchA * 0.38; B.Hips.rotation.x += S.crouchA * 0.0;
    if (st.dead) return;
    // Oberkörper nach Blickneigung, dann Arme per IK an die Waffe
    B.Spine1.rotation.x += st.pitch * 0.35 * S.aimA; B.Spine2.rotation.x += st.pitch * 0.35 * S.aimA;
    root.updateMatrixWorld(true);
    S.gunPivot.updateWorldMatrix(true, false);
    const rT = S.gunPivot.localToWorld(S.gripR.clone()), lT = S.gunPivot.localToWorld(S.gripL.clone());
    if (st.reload >= 0) { const e = Math.sin(Math.min(1, st.reload * 1.3) * Math.PI); const hip = new THREE.Vector3(-0.15, 1.0 - S.crouchA * 0.4, 0).applyMatrix4(root.matrixWorld); lT.lerp(hip, e * 0.7); }
    const rq = root.getWorldQuaternion(new THREE.Quaternion());
    boneIK(B.RightArm, B.RightForeArm, B.RightHand, rT, new THREE.Vector3(0.7, -0.7, 0.3).applyQuaternion(rq));
    boneIK(B.LeftArm, B.LeftForeArm, B.LeftHand, lT, new THREE.Vector3(-0.8, -0.6, 0.1).applyQuaternion(rq));
  };
  S.reset = () => { baseReset(); helm.visible = true; };
}
function _unused() {
}

// Gesicht/Helm-Höhe für Kopftreffer-Erkennung
export const HEAD_Y = 1.62;
