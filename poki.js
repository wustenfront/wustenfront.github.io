'use strict';
/* Poki-Anbindung – nur im Poki-Paket aktiv (window.WF_PORTAL = 'poki').
   - meldet Laden fertig, gameplayStart / gameplayStop (nie doppelt, nie während Werbung)
   - Werbepause nur beim Weiterspielen (nach Pause oder Rundenende), Ton und Eingaben sind dabei aus
   - Touch-Steuerung für Handy und Tablet, kleinere Anzeige für kleine Fenster
   Ohne SDK (z. B. Werbeblocker) läuft das Spiel ganz normal weiter. */
(function () {
  if (window.WF_PORTAL !== 'poki') return;
  const TOUCH = !!window.WF_TOUCH, $ = id => document.getElementById(id), G = () => window.WF || {};
  let ready = false, loaded = false, playing = false, adBusy = false, pass = false;
  const sdk = (fn, ...a) => { try { return ready ? window.PokiSDK[fn](...a) : undefined; } catch (e) {} };
  const mute = on => { try { G().mute && G().mute(on); } catch (e) {} };
  if (window.PokiSDK) { try { window.PokiSDK.init().then(() => { ready = true; }).catch(() => { ready = true; }); } catch (e) {} }

  // ---------- Aussehen ----------
  const css = document.createElement('style');
  css.textContent = `
  #mpbox,.sec.nomp,.wf-tab[data-tab="multi"],#roomtag{display:none!important}
  html,body{overscroll-behavior:none}#menu .left{overscroll-behavior:contain}.wf-tabs{display:flex}.wf-tab{flex:1}
  #pkgo{position:fixed;inset:0;z-index:8;display:none;align-items:center;justify-content:center;flex-direction:column;gap:14px;background:#0b0805e0;cursor:pointer}
  #pkgo.on{display:flex}#pkgo b{font-size:34px;font-style:italic;letter-spacing:4px;color:#ffb13b}#pkgo span{color:#ddd}
  @media (max-width:900px),(max-height:520px){
    #menu .left{width:min(480px,64%);padding:16px 22px}#menu h1{font-size:34px}#menu .tagline{margin:4px 0 8px;font-size:10px;letter-spacing:2px}#sub{margin-bottom:8px;font-size:12px}
    #menu .right{padding:14px}#tips{font-size:11px}.btn{padding:11px 0;font-size:19px;flex:none}.set{grid-template-columns:110px 1fr 34px;font-size:12px}.picks,.maps{gap:6px}.pick img{height:44px}.pick b,.maps b{font-size:11px}
    #mini{width:104px;height:104px;top:8px;left:8px}#compass{display:none}
    #score{top:6px}#score .t{font-size:18px;min-width:48px;padding:2px 10px}#score .mid{font-size:14px;min-width:60px;padding:2px 10px}#score .mid small{font-size:8px}#scorebars{top:38px;width:200px}
    #feed{font-size:11px;top:8px;right:8px}#hp{left:16px;bottom:12px;width:170px}#hp .num{font-size:26px}
    #ammo{right:16px;bottom:10px}#ammo .a{font-size:32px}#ammo .a small{font-size:15px}#ammo .w{font-size:10px}#bullets{height:8px;margin-top:3px}#nd{font-size:11px;margin-top:2px}
    #streak{font-size:24px;letter-spacing:2px}#xp{font-size:16px}#dead .box{padding:8px 60px}#dead h2{font-size:22px}#board{min-width:0;width:94%;padding:10px}#board table{font-size:11px}#board td,#board th{padding:2px 6px}
    #loading h1{font-size:34px}
  }`;
  if (TOUCH) css.textContent += `
  .wf-tab[data-tab="controls"],#keylist,#keyreset,#keymsg,.keyhint,.sec.keys0,#tips{display:none!important}
  html,body{touch-action:none;-webkit-user-select:none;-webkit-touch-callout:none}#menu .left{touch-action:pan-y}
  #tc{position:fixed;inset:0;z-index:3;display:none;touch-action:none}#tc.on{display:block}
  #tc .b{position:absolute;display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:#0006;border:2px solid #fff6;color:#fff}
  #tc .b svg{width:56%;height:56%;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
  #tc .b.dn,#tc .b.act{background:#ffb13b88;border-color:#ffb13b}
  #tc .fire{width:78px;height:78px;right:96px;bottom:74px;background:#ff5a2a66;border-color:#ff9a6a}
  #tc .aim{right:22px;bottom:112px;width:60px;height:60px}#tc .jump{right:28px;bottom:184px}#tc .crouch{right:192px;bottom:62px}
  #tc .reload{right:114px;bottom:166px}#tc .nade{right:192px;bottom:128px}#tc .swap{right:262px;bottom:34px}#tc .pause{right:12px;top:10px;width:42px;height:42px}
  #tc .st{position:absolute;width:112px;height:112px;margin:-56px;border-radius:50%;border:2px solid #fff5;background:#0003;left:100px;bottom:20px;top:auto}
  #tc .st i{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px;border-radius:50%;background:#fff8}
  #hp{left:176px;bottom:10px;width:130px}#mini{left:72px}  /* Platz für den Poki-Knopf oben links */
  #feed{right:64px}
  #rot{position:fixed;inset:0;z-index:12;display:none;flex-direction:column;gap:16px;align-items:center;justify-content:center;background:#0b0805;font-size:20px;font-weight:800;color:#ffb13b}
  #rot svg{width:80px;stroke:#ffb13b;fill:none;stroke-width:2}
  @media (orientation:portrait){#rot{display:flex}}`;
  document.head.appendChild(css);

  function build() {
    document.querySelectorAll('.sec').forEach(s => { if (s.textContent.trim() === 'MULTIPLAYER') s.classList.add('nomp'); });
    const kl = $('keylist'); if (kl) { let p = kl.previousElementSibling; while (p && !p.classList.contains('sec')) p = p.previousElementSibling; if (p) p.classList.add('keys0'); }
    const go = document.createElement('div'); go.id = 'pkgo'; go.innerHTML = '<b>WEITERSPIELEN</b><span>Klicken zum Weiterspielen</span>'; document.body.append(go);
    go.onclick = () => { go.classList.remove('on'); resume(); };
    // Klick auf SPIELEN abfangen: beim ersten Mal sofort los, danach vorher eine mögliche Werbepause
    document.addEventListener('click', e => {
      const b = e.target && e.target.closest && e.target.closest('#play'); if (!b || pass) return;
      if (adBusy) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (!G().started || !ready) return;
      e.preventDefault(); e.stopImmediatePropagation(); adBreak();
    }, true);
    if (TOUCH) buildTouch();
  }
  function resume() { pass = true; try { $('play').click(); } finally { pass = false; } }
  function adBreak() {
    adBusy = true; let shown = false; const tAd = performance.now(); mute(true);
    const done = () => {
      if (!adBusy) return; adBusy = false; mute(false);
      // Nach echter Werbung braucht der Browser einen neuen Klick, um die Maus zu fangen
      if ((shown || performance.now() - tAd > 2000) && !TOUCH) $('pkgo').classList.add('on'); else resume();
    };
    try { window.PokiSDK.commercialBreak(() => { shown = true; mute(true); }).then(done, done); } catch (e) { done(); }
  }
  // Während der Werbung keine Eingaben ins Spiel; Leertaste/Pfeile/Mausrad dürfen die Poki-Seite nicht scrollen
  for (const t of ['keydown', 'keyup', 'mousedown']) addEventListener(t, e => { if (adBusy) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  addEventListener('keydown', e => { if (['ArrowUp', 'ArrowDown', ' '].includes(e.key) && !(e.target && /INPUT/.test(e.target.tagName))) e.preventDefault(); });
  addEventListener('wheel', e => { if (!(e.target.closest && e.target.closest('#menu .left'))) e.preventDefault(); }, { passive: false });

  // ---------- Takt: Zustand an Poki melden ----------
  const t0 = performance.now();
  setInterval(() => {
    const g = G();
    if (ready && !loaded && (!$('loading') || performance.now() - t0 > 30000)) { loaded = true; sdk('gameLoadingFinished'); }
    const now = !!(g.started && !g.gameOver && g.locked && !adBusy);
    if (now !== playing && loaded) { playing = now; sdk(now ? 'gameplayStart' : 'gameplayStop'); }
    if (TOUCH && $('tc')) { $('tc').classList.toggle('on', !!(g.started && g.locked && !g.gameOver)); btn.crouch.classList.toggle('act', !!g.crouch); btn.aim.classList.toggle('act', !!g.aiming); }
  }, 100);

  // ---------- Touch-Steuerung ----------
  const btn = {};
  function buildTouch() {
    const I = { fire: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>', aim: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/>', jump: '<path d="M12 20V5M5 11l7-7 7 7"/>', crouch: '<path d="M12 4v13M5 12l7 7 7-7"/>',
      reload: '<path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5"/>', nade: '<circle cx="11" cy="15" r="6"/><path d="M11 9V5h5l3 4"/>', swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>', pause: '<path d="M8 5v14M16 5v14"/>' };
    const tc = document.createElement('div'); tc.id = 'tc'; tc.innerHTML = '<div class="st"><i></i></div>' + Object.keys(I).map(k => `<div class="b ${k}" data-k="${k}"><svg viewBox="0 0 24 24">${I[k]}</svg></div>`).join('');
    document.body.append(tc); tc.querySelectorAll('.b').forEach(b => { btn[b.dataset.k] = b; });
    const rot = document.createElement('div'); rot.id = 'rot'; rot.innerHTML = '<svg viewBox="0 0 24 24"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M3 9a9 9 0 0 0 0 6M21 9a9 9 0 0 1 0 6"/></svg><span>Bitte dreh dein Handy quer</span>'; document.body.append(rot);
    const sens = $('sens').closest('label').firstChild; sens.data = 'Empfindlichkeit ';
    const st = tc.querySelector('.st'), knob = st.querySelector('i'), T = new Map(); let sid = null, sx = 0, sy = 0, sprint = false;
    const setStick = (x, y) => { // x,y in Pixeln ab Mitte
      const L = Math.hypot(x, y), k = L > 50 ? 50 / L : 1; x *= k; y *= k; knob.style.transform = `translate(${x}px,${y}px)`;
      const s = G().stick; if (!s) return; s.x = L < 8 ? 0 : x / 50; s.y = L < 8 ? 0 : -y / 50;
      const run = L > 46 && s.y > 0.8; if (run !== sprint) { sprint = run; run ? G().press('sprint') : G().release('sprint'); }
    };
    const endStick = () => { sid = null; setStick(0, 0); st.style.left = st.style.top = st.style.bottom = ''; };
    const reset = () => { T.clear(); endStick(); Object.values(btn).forEach(b => b.classList.remove('dn')); if (G().release) { G().release('fire'); G().release('aim'); } };
    tc.addEventListener('touchstart', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const el = document.elementFromPoint(t.clientX, t.clientY), b = el && el.closest('.b'), k = b && b.dataset.k;
        if (!k && t.clientX < innerWidth * 0.42 && sid === null) { sid = t.identifier; sx = t.clientX; sy = t.clientY; st.style.left = sx + 'px'; st.style.top = sy + 'px'; st.style.bottom = 'auto'; continue; }
        T.set(t.identifier, { x: t.clientX, y: t.clientY, k });
        if (!k) continue; b.classList.add('dn');
        if (k === 'aim') G().aiming ? G().release('aim') : G().press('aim');
        else if (k === 'swap') G().swap(); else if (k === 'pause') { reset(); G().pause(); } else G().press(k);
      }
    }, { passive: false });
    tc.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === sid) { setStick(t.clientX - sx, t.clientY - sy); continue; }
        const o = T.get(t.identifier); if (!o) continue;
        G().look((t.clientX - o.x) * 1.1, (t.clientY - o.y) * 1.1); o.x = t.clientX; o.y = t.clientY; // auch beim Schießen weiterzielen
      }
    }, { passive: false });
    const up = e => { for (const t of e.changedTouches) {
      if (t.identifier === sid) { endStick(); continue; }
      const o = T.get(t.identifier); T.delete(t.identifier); if (!o || !o.k) continue; btn[o.k].classList.remove('dn');
      if (!['aim', 'swap', 'pause'].includes(o.k)) G().release(o.k);
    } };
    tc.addEventListener('touchend', up); tc.addEventListener('touchcancel', up);
    const stop = () => { if (G().locked) { reset(); G().pause(); } };
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
    matchMedia('(orientation: portrait)').addEventListener('change', e => { if (e.matches) stop(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
