'use strict';
/* Sprache: Deutsch (Original) oder Englisch – nur im CrazyGames-Paket (window.WF_PORTAL).
   Im englischen Modus wird jeder sichtbare Text über das Wörterbuch in lang-en.js ersetzt,
   auch Texte, die erst während des Spiels erscheinen (die Seite wird beobachtet).
   Auf wustenfront.github.io passiert hier nichts. */
(function () {
  if (!window.WF_PORTAL) { window.LANG = 'de'; return; }
  const D = window.WF_EN || { exact: {}, rules: [] };
  let lang = null;
  try { lang = localStorage.getItem('wf_lang'); } catch (e) {}
  if (lang !== 'de' && lang !== 'en') lang = /^de\b/i.test(navigator.language || '') ? 'de' : 'en';
  window.LANG = lang;
  const norm = s => s.replace(/\s+/g, ' ');
  const exact = new Map(); for (const k in D.exact) exact.set(norm(k).trim(), D.exact[k]);
  const rules = (D.rules || []).map(([re, rep]) => [new RegExp('^' + re + '$', 's'), rep]);
  const memo = new Map();
  function one(core) {
    let t = exact.get(core);
    if (t === undefined) for (const [re, rep] of rules) if (re.test(core)) { t = core.replace(re, rep); break; }
    if (typeof t === 'string') t = t.replace(/\{T:([^}]*)\}/g, (_, x) => T(x));
    return t;
  }
  function T(s) {
    if (lang !== 'en' || !s) return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = norm(m[2]);
    if (!core || !/[A-Za-zÄÖÜäöüß]/.test(core)) return s;
    let t = memo.get(core);
    if (t === undefined) {
      t = one(core);
      if (t === undefined && core.includes('·')) {
        const parts = core.split(/\s*·\s*/); let any = false;
        const tr = parts.map(p => { if (!/[A-Za-zÄÖÜäöüß]/.test(p)) return p; const x = one(p); if (x !== undefined) { any = true; return x; } return p; });
        if (any) t = tr.join(' · ').trim();
      }
      if (t === undefined) t = null;
      memo.set(core, t);
    }
    return t === null ? s : m[1] + t + m[3];
  }
  window.T = T;
  // Sprachauswahl im Menü (Wechsel lädt neu)
  function langRow() {
    const box = document.querySelector('#menu .left') || document.getElementById('menu'); if (!box || document.getElementById('langRow')) return;
    const row = document.createElement('div'); row.id = 'langRow';
    row.style.cssText = 'margin:10px 0 4px;display:flex;gap:8px;align-items:center;font-size:13px;color:#cbb';
    row.innerHTML = '<span>🌐</span><button data-l="de" style="padding:4px 10px">Deutsch</button><button data-l="en" style="padding:4px 10px">English</button>';
    for (const b of row.querySelectorAll('button')) {
      b.style.cssText += ';background:#2a2620;color:#fff;border:1px solid ' + (b.dataset.l === lang ? '#ffb43c' : '#555') + ';cursor:pointer;font:inherit';
      b.onclick = () => { try { localStorage.setItem('wf_lang', b.dataset.l); } catch (e) {} location.reload(); };
    }
    const h = box.querySelector('h1'); (h && h.parentNode === box ? box.insertBefore(row, h.nextSibling) : box.prepend(row));
  }
  document.addEventListener('DOMContentLoaded', langRow); if (document.readyState !== 'loading') langRow();
  if (lang !== 'en') return;
  document.documentElement.lang = 'en';
  const ATTR = ['placeholder', 'title', 'aria-label', 'alt'];
  function fixText(n) { const v = n.data, t = T(v); if (t !== v) n.data = t; }
  function fixEl(el) { for (const a of ATTR) { const v = el.getAttribute && el.getAttribute(a); if (v) { const t = T(v); if (t !== v) el.setAttribute(a, t); } } }
  function walk(root) {
    if (root.nodeType === 3) return fixText(root);
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(root.tagName)) return;
    fixEl(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: x => x.nodeType === 1 && /^(SCRIPT|STYLE)$/.test(x.tagName) ? 2 : 1 });
    let x; while ((x = w.nextNode())) { if (x.nodeType === 3) fixText(x); else fixEl(x); }
  }
  function start() {
    walk(document.body); document.title = 'Desert Front';
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') fixEl(m.target);
        else for (const n of m.addedNodes) walk(n);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
