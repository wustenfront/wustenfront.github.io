import * as THREE from 'three';

// ================= Map-Details, Deko, Atmosphäre =================

function normalFromTexture(tex, strength = 2) {
  const src = tex.image; if (!src || !src.getContext) return null;
  const w = src.width, h = src.height, sd = src.getContext('2d').getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const out = x.createImageData(w, h);
  const H = (i, j) => { i = (i + w) % w; j = (j + h) % h; const k = (j * w + i) * 4; return (sd[k] + sd[k + 1] + sd[k + 2]) / 765; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (H(i + 1, j) - H(i - 1, j)) * strength, dy = (H(i, j + 1) - H(i, j - 1)) * strength;
    const n = new THREE.Vector3(-dx, -dy, 1).normalize(), k = (j * w + i) * 4;
    out.data[k] = (n.x * .5 + .5) * 255; out.data[k + 1] = (n.y * .5 + .5) * 255; out.data[k + 2] = (n.z * .5 + .5) * 255; out.data[k + 3] = 255;
  }
  x.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.copy(tex.repeat); return t;
}
function tex(size, draw, rep = 1, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function decorate(scene, { box, boxes, precise, M, mapId = 'dorf' }) {
  const DORF = mapId === 'dorf';
  const add = (m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  const solid = (x, z, w, d, h, objs) => boxes.push(precise({ min: new THREE.Vector3(x - w / 2, 0, z - d / 2), max: new THREE.Vector3(x + w / 2, h, z + d / 2) }, objs));
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return add(m); };

  // ---- Reliefstruktur für Wände & Sand ----
  for (const mat of [M.wall, M.wallDark]) { const n = normalFromTexture(mat.map, 3); if (n) { mat.normalMap = n; mat.normalScale.set(0.8, 0.8); } }
  { const n = normalFromTexture(M.sand.map, 2.5); if (n) { M.sand.normalMap = n; M.sand.normalScale.set(0.6, 0.6); } }
  M.crate.normalMap = normalFromTexture(M.crate.map, 2);

  // ---- Materialien ----
  const wood = new THREE.MeshStandardMaterial({ map: tex(128, (x, s) => { x.fillStyle = '#6b4a2b'; x.fillRect(0, 0, s, s); for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(40,25,10,${Math.random() * .4})`; x.beginPath(); const y = Math.random() * s; x.moveTo(0, y); x.bezierCurveTo(s / 3, y + 4, s * 2 / 3, y - 4, s, y); x.stroke(); } }), roughness: 0.85 });
  const glassDark = new THREE.MeshStandardMaterial({ color: 0x0d1418, roughness: 0.15, metalness: 0.6 });
  const rust = new THREE.MeshStandardMaterial({ map: tex(256, (x, s) => { x.fillStyle = '#7a4a2a'; x.fillRect(0, 0, s, s); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${120 + Math.random() * 80},${50 + Math.random() * 40},20,${Math.random() * .5})`; x.beginPath(); x.arc(Math.random() * s, Math.random() * s, Math.random() * 8, 0, 7); x.fill(); } for (let i = 0; i < 200; i++) { x.fillStyle = `rgba(160,150,130,${Math.random() * .4})`; x.fillRect(Math.random() * s, Math.random() * s, 10, 6); } }), roughness: 0.8, metalness: 0.4 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.45, metalness: 0.8 });
  const cloth = c => new THREE.MeshStandardMaterial({ map: tex(64, (x, s) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? c : '#e8dcc0'; x.fillRect(i * 8, 0, 8, s); } }), roughness: 0.9, side: THREE.DoubleSide });
  const pole = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 });
  const wire = new THREE.MeshBasicMaterial({ color: 0x111111 });

  // ---- Gebäude-Details ----
  const B = [[-19, -13, 12, 9, 'se'], [19, 13, 12, 9, 'nw'], [-20, 16, 9, 9, 'ne'], [20, -16, 9, 9, 'sw']], H = 4.5;
  const awnCols = ['#a8322b', '#2b5d8a', '#4f7a2c', '#b5872b'];
  if (DORF) B.forEach(([cx, cz, w, d, doors], bi) => {
    const sides = [['n', 0, -d / 2, w, [0, 0, -1]], ['s', 0, d / 2, w, [0, 0, 1]], ['w', -w / 2, 0, d, [-1, 0, 0]], ['e', w / 2, 0, d, [1, 0, 0]]];
    for (const [k, ox, oz, len, n] of sides) {
      const nx = n[0], nz = n[2], horiz = nz !== 0, out = 0.22;
      const px = cx + ox + nx * out, pz = cz + oz + nz * out;
      if (doors.includes(k)) {
        // Türrahmen aus Holz + Markise
        const fw = 2.2;
        for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(horiz ? 0.15 : 0.08, 2.6, horiz ? 0.08 : 0.15), wood, px + (horiz ? s * (fw / 2 + 0.07) : 0), 1.3, pz + (horiz ? 0 : s * (fw / 2 + 0.07)));
        mesh(new THREE.BoxGeometry(horiz ? fw + 0.3 : 0.1, 0.18, horiz ? 0.1 : fw + 0.3), wood, px, 2.68, pz);
        const aw = new THREE.Mesh(new THREE.PlaneGeometry(fw + 1.2, 1.4), cloth(awnCols[bi]));
        aw.position.set(px + nx * 0.6, 3.05, pz + nz * 0.6);
        aw.rotation.set(0, 0, 0); aw.lookAt(aw.position.x + nx, aw.position.y + 1.4, aw.position.z + nz); add(aw);
        for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6), metal, px + nx * 1.2 + (horiz ? s * (fw / 2 + 0.5) : 0), 1.3, pz + nz * 1.2 + (horiz ? 0 : s * (fw / 2 + 0.5)));
      } else {
        // zwei Fenster mit Fensterläden und Sims
        for (const t of [-0.25, 0.25]) {
          const wx = px + (horiz ? t * len : 0), wz = pz + (horiz ? 0 : t * len);
          const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.1), glassDark); win.position.set(wx, 2.3, wz); win.lookAt(wx + nx, 2.3, wz + nz); add(win, false);
          const frame = (fw, fh, ox2, oy) => mesh(new THREE.BoxGeometry(horiz ? fw : 0.08, fh, horiz ? 0.08 : fw), wood, wx + (horiz ? ox2 : 0), 2.3 + oy, wz + (horiz ? 0 : ox2));
          frame(1.16, 0.08, 0, 0.59); frame(1.16, 0.08, 0, -0.59); frame(0.08, 1.2, 0.54, 0); frame(0.08, 1.2, -0.54, 0); frame(0.05, 1.1, 0, 0);
          mesh(new THREE.BoxGeometry(horiz ? 1.4 : 0.25, 0.1, horiz ? 0.25 : 1.4), M.wallDark, wx + nx * 0.08, 1.68, wz + nz * 0.08);
          if (Math.random() < 0.6) { const sh = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 0.55 : 0.04, 1.15, horiz ? 0.04 : 0.55), wood); const s = Math.random() < .5 ? -1 : 1; sh.position.set(wx + (horiz ? s * 0.85 : nx * 0.1), 2.3, wz + (horiz ? nz * 0.1 : s * 0.85)); add(sh); }
        }
        // Klimaanlage
        if (Math.random() < 0.6) { const ac = mesh(new THREE.BoxGeometry(horiz ? 0.8 : 0.5, 0.55, horiz ? 0.5 : 0.8), metal, px + nx * 0.25 + (horiz ? len * 0.38 * (Math.random() < .5 ? -1 : 1) : 0), 3.4, pz + nz * 0.25 + (horiz ? 0 : len * 0.38)); ac.material = metal; }
      }
      // Zinnen auf dem Dach
      const nC = Math.floor(len / 1.3);
      for (let i = 0; i < nC; i++) { const t = (i + 0.5) / nC - 0.5; mesh(new THREE.BoxGeometry(horiz ? 0.6 : 0.35, 0.45, horiz ? 0.35 : 0.6), M.wallDark, cx + ox + (horiz ? t * len : 0), H + 0.5 + 0.22, cz + oz + (horiz ? 0 : t * len)); }
    }
    // Wassertank + Satellitenschüssel
    const tank = mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.1, 16), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6 }), cx + w * 0.25, H + 0.35 + 0.55 + 0.3, cz - d * 0.2);
    for (const [a, b] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), metal, tank.position.x + a, H + 0.5, tank.position.z + b);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 8, 0, Math.PI * 2, 0, 0.9), new THREE.MeshStandardMaterial({ color: 0xdedad2, roughness: 0.5, side: THREE.DoubleSide }));
    dish.position.set(cx - w * 0.3, H + 1.0, cz + d * 0.25); dish.rotation.set(-1.0, bi, 0); add(dish);
  });

  // ---- Autowracks ----
  function car(x, z, alongX, col) {
    const g = new THREE.Group(); g.position.set(x, 0, z); if (!alongX) g.rotation.y = Math.PI / 2; g.rotation.y += (Math.random() - .5) * 0.15;
    const paint = new THREE.MeshStandardMaterial({ map: rust.map, color: col, roughness: 0.7, metalness: 0.4 });
    const p = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    p(new THREE.BoxGeometry(4.2, 0.75, 1.8), paint, 0, 0.62, 0);
    p(new THREE.BoxGeometry(2.1, 0.7, 1.6), paint, -0.2, 1.33, 0);
    p(new THREE.BoxGeometry(2.0, 0.55, 1.62), glassDark, -0.2, 1.33, 0).scale.set(1.01, 0.9, 1.01);
    p(new THREE.BoxGeometry(0.1, 0.3, 1.5), metal, 2.12, 0.6, 0); p(new THREE.BoxGeometry(0.1, 0.3, 1.5), metal, -2.12, 0.6, 0);
    for (const [wx, wz] of [[1.35, 0.85], [-1.35, 0.85], [1.35, -0.85], [-1.35, -0.85]]) { const wh = p(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 16), tire, wx, 0.3, wz); wh.rotation.x = Math.PI / 2; wh.rotation.z = Math.random() * 0.3; }
    g.rotation.z = (Math.random() - .5) * 0.05; scene.add(g);
    if (alongX) solid(x, z, 4.3, 1.9, 1.7, [g]); else solid(x, z, 1.9, 4.3, 1.7, [g]);
  }
  if (DORF) { car(-12, -7, true, 0x8aa0b0); car(12, 7, true, 0xd8c8a0); }

  // ---- Reifenstapel ----
  for (const [x, z] of DORF ? [[-26, -20], [26, 20], [-4, 26], [4, -26]] : mapId === 'hafen' ? [[-31, -19], [31, 19]] : [[-30, 2.5], [30, -2.5]]) {
    const ts = []; for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.16, 8, 18), tire); t.rotation.x = Math.PI / 2; t.position.set(x + (Math.random() - .5) * 0.1, 0.16 + i * 0.3, z); add(t); ts.push(t); }
    solid(x, z, 1.1, 1.1, 0.95, ts);
  }

  // ---- Strommasten mit Kabeln ----
  const poles = [];
  for (const z of DORF ? [-30, 30] : []) for (const x of [-24, -8, 8, 24]) {
    const pm = mesh(new THREE.CylinderGeometry(0.1, 0.13, 7, 8), pole, x, 3.5, z); poles.push(pm.position.clone().setY(6.6));
    mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), pole, x, 6.5, z);
    solid(x, z, 0.3, 0.3, 7, [pm]);
  }
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i], b = poles[i + 1]; if (a.z !== b.z) continue;
    for (const off of [-0.6, 0.6]) {
      const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + off, a.y - Math.sin(t * Math.PI) * 0.7, a.z)); }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.015, 4), wire); scene.add(tube);
    }
  }

  // ---- Tarnnetze ----
  const netTex = tex(128, (x, s) => { x.clearRect(0, 0, s, s); for (let i = 0; i < 260; i++) { x.fillStyle = ['#5c5a3a', '#7a6d48', '#4a4a30', '#8a7b55'][i % 4]; x.beginPath(); x.ellipse(Math.random() * s, Math.random() * s, 4 + Math.random() * 8, 2 + Math.random() * 4, Math.random() * 3, 0, 7); x.fill(); } x.strokeStyle = '#3a3a28'; x.lineWidth = 1.5; for (let i = 0; i < s; i += 10) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, s); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(s, i); x.stroke(); } }, 3);
  const netM = new THREE.MeshStandardMaterial({ map: netTex, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, roughness: 1 });
  const nets = [];
  for (const [x, z] of DORF ? [[-14, -2], [14, 2]] : []) {
    const geo = new THREE.PlaneGeometry(7, 5, 14, 10); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 3.5, v = p.getZ(i) / 2.5; p.setY(i, -Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v) * 0.5); }
    geo.computeVertexNormals(); const n = new THREE.Mesh(geo, netM); n.position.set(x, 3.1, z); n.castShadow = true; scene.add(n); nets.push(n);
    for (const [a, b] of [[-3.4, -2.4], [3.4, -2.4], [-3.4, 2.4], [3.4, 2.4]]) solid(x + a, z + b, 0.15, 0.15, 3.1, [mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.1, 6), pole, x + a, 1.55, z + b)]);
  }

  // ---- Fahnen an den Spawns ----
  const flags = [];
  for (const [z, col] of [[31.5, '#2f7dff'], [-31.5, '#ff3b30']]) {
    for (const x of [-12, 12]) {
      solid(x, z, 0.2, 0.2, 6, [mesh(new THREE.CylinderGeometry(0.06, 0.06, 6, 8), metal, x, 3, z)]);
      const ft = tex(64, (c, s) => { c.fillStyle = col; c.fillRect(0, 0, s, s); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(s / 2, s / 2, s / 5, 0, 7); c.fill(); });
      const fg = new THREE.PlaneGeometry(1.8, 1.1, 12, 4); fg.translate(0.9, 0, 0);
      const f = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: 0.9 })); f.position.set(x + 0.06, 5.3, z); f.castShadow = true; scene.add(f);
      flags.push({ f, base: fg.attributes.position.array.slice(), ph: Math.random() * 6 });
    }
  }

  // ---- Sandverwehungen an Mauern ----
  const sandDrift = new THREE.MeshStandardMaterial({ map: M.sand.map, normalMap: M.sand.normalMap, roughness: 1 });
  for (let i = 0; i < 40; i++) {
    const side = i % 4, t = (Math.random() - .5) * 64;
    const x = side === 0 ? -33.3 : side === 1 ? 33.3 : t, z = side === 2 ? -33.3 : side === 3 ? 33.3 : t;
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), sandDrift);
    s.scale.set(side < 2 ? 1.2 : 2 + Math.random() * 3, 0.35 + Math.random() * 0.35, side < 2 ? 2 + Math.random() * 3 : 1.2); s.position.set(x, -0.05, z); s.receiveShadow = true; scene.add(s);
  }
  // Dünen außerhalb
  const duneM = new THREE.MeshStandardMaterial({ color: 0xd9b57c, roughness: 1 });
  for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = 45 + Math.random() * 50; const d = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), duneM); d.scale.set(8 + Math.random() * 14, 2 + Math.random() * 5, 6 + Math.random() * 10); d.rotation.y = Math.random() * 3; d.position.set(Math.cos(a) * r, -0.5, Math.sin(a) * r); d.receiveShadow = true; scene.add(d); }

  // ---- Trockenes Gras (instanziert) ----
  const grassTex = tex(64, (x, s) => { x.clearRect(0, 0, s, s); for (let i = 0; i < 26; i++) { x.strokeStyle = ['#a0904a', '#8a7a3a', '#c2ad62', '#6f6a35'][i % 4]; x.lineWidth = 2; x.beginPath(); const bx = 10 + Math.random() * 44; x.moveTo(bx, s); x.quadraticCurveTo(bx + (Math.random() - .5) * 20, s * 0.5, bx + (Math.random() - .5) * 30, Math.random() * 20); x.stroke(); } });
  const gm = new THREE.MeshStandardMaterial({ map: grassTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
  const gg = new THREE.PlaneGeometry(0.7, 0.5); gg.translate(0, 0.25, 0); const g2 = gg.clone(); g2.rotateY(Math.PI / 2);
  const grassGeo = mergeTwo(gg, g2);
  const N = 260, inst = new THREE.InstancedMesh(grassGeo, gm, N); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  let placed = 0;
  for (let i = 0; i < (mapId === 'hafen' ? 0 : N * 4) && placed < N; i++) {
    const x = (Math.random() - .5) * 66, z = (Math.random() - .5) * 66;
    if (boxes.some(b => x > b.min.x - 0.3 && x < b.max.x + 0.3 && z > b.min.z - 0.3 && z < b.max.z + 0.3)) continue;
    const s = 0.6 + Math.random() * 0.9; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6);
    m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s)); inst.setMatrixAt(placed++, m4);
  }
  inst.count = placed; inst.receiveShadow = true; scene.add(inst);

  // ---- Schutt bei den Mauerresten ----
  const rubbleM = new THREE.MeshStandardMaterial({ map: M.wall.map, normalMap: M.wall.normalMap, roughness: 1, flatShading: true });
  for (const [x, z] of DORF ? [[-27, -14], [27, 14], [-10, 12], [10, -12], [15, 26], [-15, -26]] : mapId === 'ruinen' ? [[-19, -14], [19, 14], [-19, 14], [19, -14], [-6, -24], [6, 24], [0, 5], [0, -5], [-14, 0], [14, 0]] : []) for (let i = 0; i < (DORF ? 7 : 14); i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15 + Math.random() * 0.25, 0), rubbleM);
    r.position.set(x + (Math.random() - .5) * 2.5, 0.08, z + (Math.random() - .5) * 2.5); r.rotation.set(Math.random() * 3, Math.random() * 3, 0); r.scale.y = 0.6; add(r);
  }

  // ---- Schwebender Staub ----
  const DN = 700, dp = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { dp[i * 3] = (Math.random() - .5) * 40; dp[i * 3 + 1] = Math.random() * 8; dp[i * 3 + 2] = (Math.random() - .5) * 40; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dotTex = tex(32, (x, s) => { const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,240,210,1)'); g.addColorStop(1, 'rgba(255,240,210,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); });
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.06, map: dotTex, transparent: true, opacity: 0.55, depthWrite: false, color: 0xf2dcb0 }));
  scene.add(dust);

  let t = 0;
  return {
    update(dt, cam) {
      t += dt;
      // Staub driftet im Wind und folgt der Kamera
      const p = dg.attributes.position;
      for (let i = 0; i < DN; i++) {
        let x = p.getX(i) + dt * (0.6 + Math.sin(i) * 0.3), y = p.getY(i) + Math.sin(t + i) * dt * 0.1, z = p.getZ(i) + dt * 0.2;
        if (x - cam.position.x > 20) x -= 40; if (x - cam.position.x < -20) x += 40;
        if (z - cam.position.z > 20) z -= 40; if (z - cam.position.z < -20) z += 40;
        p.setXYZ(i, x, y, z);
      }
      p.needsUpdate = true;
      // Fahnen wehen
      for (const fl of flags) {
        const a = fl.f.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) { const bx = fl.base[i * 3]; a.setZ(i, Math.sin(bx * 3 - t * 5 + fl.ph) * 0.15 * bx); }
        a.needsUpdate = true; fl.f.geometry.computeVertexNormals();
      }
      for (const n of nets) n.position.y = 3.1 + Math.sin(t * 1.3) * 0.02;
    },
  };
}

function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  const pa = a.attributes.position.array, pb = b.attributes.position.array, ua = a.attributes.uv.array, ub = b.attributes.uv.array, na = a.attributes.normal.array, nb = b.attributes.normal.array;
  const pos = new Float32Array(pa.length + pb.length); pos.set(pa); pos.set(pb, pa.length);
  const uv = new Float32Array(ua.length + ub.length); uv.set(ua); uv.set(ub, ua.length);
  const nor = new Float32Array(na.length + nb.length); nor.set(na); nor.set(nb, na.length);
  const off = pa.length / 3, ia = Array.from(a.index.array), ib = Array.from(b.index.array).map(i => i + off);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(ia.concat(ib)); return g;
}
