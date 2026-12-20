'use strict';
/* Nur im Poki-Paket, läuft als Allererstes:
   - Inkognito-Modus: ist der Browser-Speicher gesperrt, merkt sich das Spiel die Einstellungen nur für diesen Tab
   - Handy/Tablet erkennen und passende Startwerte setzen */
(function () {
  if (window.WF_PORTAL !== 'poki') return;
  let ok = false;
  try { localStorage.setItem('wf_test', '1'); localStorage.removeItem('wf_test'); ok = true; } catch (e) {}
  if (!ok) {
    let d = {}; try { if (window.name.startsWith('wf:')) d = JSON.parse(window.name.slice(3)); } catch (e) {}
    const save = () => { try { window.name = 'wf:' + JSON.stringify(d); } catch (e) {} }; // übersteht das Neuladen beim Kartenwechsel
    const mem = { getItem: k => Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null, setItem(k, v) { d[k] = String(v); save(); }, removeItem(k) { delete d[k]; save(); }, clear() { d = {}; save(); } };
    try { Object.defineProperty(window, 'localStorage', { value: mem, configurable: true }); } catch (e) {}
  }
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  window.WF_TOUCH = navigator.maxTouchPoints > 0 && (coarse || /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent));
  const def = (k, v) => { try { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch (e) {} };
  def('wf_q', window.WF_TOUCH ? '0' : '1');                                    // flüssig statt maximal schön
  if (window.WF_TOUCH) { def('wf_aim', 'ads'); def('wf_diff', '0'); def('wf_sens', '3'); }
})();
