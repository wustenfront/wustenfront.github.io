'use strict';
/* CrazyGames-Anbindung – nur im CrazyGames-Paket aktiv (window.WF_PORTAL = 'crazygames').
   - meldet Laden fertig, „Spiel läuft“ / „Pause“ (gameplayStart/Stop)
   - Werbung nur am Rundenende (Ton dabei stumm); CrazyGames-Einstellung „Ton aus“ wird beachtet
   - CrazyGames-Benutzername als Spielername, Einladungslinks über CrazyGames, Beitritt über Einladung
   Auf wustenfront.github.io passiert hier nichts. */
(function () {
  if (window.WF_PORTAL !== 'crazygames') return;
  let SDK = null, playing = false, adBusy = false, lastEnd = false, room = null;
  const G = () => window.WF || {};
  const muteWanted = () => adBusy || (SDK && SDK.game.settings && SDK.game.settings.muteAudio);
  const mute = on => { try { G().mute && G().mute(on); } catch (e) {} };
  const s = document.createElement('script'); s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
  s.onload = async () => {
    try { await window.CrazyGames.SDK.init(); SDK = window.CrazyGames.SDK; } catch (e) { return; }
    try { SDK.game.loadingStart(); } catch (e) {}
    try { SDK.game.addSettingsChangeListener(() => mute(muteWanted())); } catch (e) {}
    // Einladungslink von CrazyGames statt der eigenen Adresse
    window.WF_INVITE = code => { try { return SDK.game.inviteLink({ room: code }); } catch (e) { return ''; } };
    // Benutzername übernehmen (nur wenn noch kein eigener Name gesetzt wurde)
    try { if (SDK.user.isUserAccountAvailable) { const u = await SDK.user.getUser(); const inp = document.getElementById('mpname');
      if (u && u.username && inp && !localStorage.getItem('wf_name_own')) { inp.value = u.username.slice(0, 14); inp.dispatchEvent(new Event('input')); } } } catch (e) {}
    try { const inp = document.getElementById('mpname'); if (inp) inp.addEventListener('keydown', () => localStorage.setItem('wf_name_own', '1')); } catch (e) {}
    // Über eine Einladung gekommen → automatisch beitreten
    const join = code => { const c = document.getElementById('mpcode'), b = document.getElementById('mpjoin'); if (c && b) { c.value = code; b.click(); } };
    let invited = false;
    try { const code = SDK.game.getInviteParam('room'); if (code && /^[A-Z0-9]{4}$/.test(code) && !G().started) { invited = true; setTimeout(() => join(code), 800); } } catch (e) {}
    try { SDK.game.addJoinRoomListener(p => { const code = p && p.room; if (!code || !/^[A-Z0-9]{4}$/.test(code) || code === G().code) return;
      if (!G().role) { join(code); return; } try { SDK.game.leftRoom(); } catch (e) {} location.href = location.pathname + '?join=' + code; }); } catch (e) {}
    // „Sofort-Mehrspieler“: gleich einen eigenen Raum öffnen
    try { if (SDK.game.isInstantMultiplayer && !invited) setTimeout(() => { const b = document.getElementById('mphost'); if (b && !G().role) b.click(); }, 1000); } catch (e) {}
    // Laden fertig, sobald das Menü und die Waffen da sind (spätestens nach 15 s)
    const t0 = performance.now(), ld = setInterval(() => {
      if (document.querySelector('.pick img[src^="data"]') || performance.now() - t0 > 15000) { clearInterval(ld); try { SDK.game.loadingStop(); } catch (e) {} }
    }, 250);
  };
  document.head.appendChild(s);
  // Takt: läuft gerade echtes Spiel?
  setInterval(() => {
    if (!SDK) return;
    const g = G(), menuOpen = !document.getElementById('menu').classList.contains('hide');
    const now = !!(g.started && !g.gameOver && !menuOpen && !adBusy);
    if (now !== playing) { playing = now; try { now ? SDK.game.gameplayStart() : SDK.game.gameplayStop(); } catch (e) {} }
    // Rundenende: einmal Werbung (CrazyGames achtet selbst auf genug Abstand)
    const ended = !!g.gameOver;
    if (ended && !lastEnd && !adBusy) {
      adBusy = true; mute(true);
      const done = () => { adBusy = false; mute(muteWanted()); };
      try { SDK.ad.requestAd('midgame', { adStarted: () => mute(true), adFinished: done, adError: done }); } catch (e) { done(); }
    }
    lastEnd = ended;
    // Raum an CrazyGames melden, damit Freunde beitreten können
    if (g.role === 'host' && g.code && room !== g.code) { room = g.code; try { SDK.game.updateRoom({ roomId: g.code, isJoinable: true, inviteParams: { room: g.code } }); } catch (e) {} }
  }, 400);
})();
