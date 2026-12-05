// Het bureaublad: inloggen, pictogrammen, vensters, taakbalk en de live-verbinding.
import { api, bus, dialoog, dienstNaam, h, icoon, knop, leeg, meldFout, staat, toast, veld } from './kern.js';
import portal from './apps/portal.js';
import registratie from './apps/registratie.js';
import afspraken from './apps/afspraken.js';
import signalen from './apps/signalen.js';
import teams from './apps/teams.js';
import opdracht from './apps/opdracht.js';
import verantwoording from './apps/verantwoording.js';
import beheer from './apps/beheer.js';
import account from './apps/account.js';

const APPS = [portal, registratie, afspraken, signalen, teams, opdracht, verantwoording, beheer, account];
const inlog = document.getElementById('inlog');
const bureaublad = document.getElementById('bureaublad');
const vensterVak = document.getElementById('vensters');
const vensters = new Map(); // app-id -> { el, app, api, opruimen }
let bovenste = 10;
let stroom = null;

const magApp = (app) => !app.rollen || app.rollen.includes(staat.ik.rol);

// ================= Inloggen =================
function merk(klein = false) {
  return h('div', { class: `merk${klein ? ' klein' : ''}` },
    h('span', { class: 'merk-naam' }, 'sociom'), h('span', { class: 'merk-sub' }, 'werkplek'));
}

function toonInlog(bericht = '') {
  sluitAlles();
  bureaublad.hidden = true;
  inlog.hidden = false;
  const naam = h('input', { type: 'text', name: 'gebruikersnaam', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false' });
  const wachtwoord = h('input', { type: 'password', name: 'wachtwoord', autocomplete: 'current-password', required: true });
  const fout = h('p', { class: 'formulier-fout', role: 'alert', hidden: !bericht }, bericht);
  const verstuur = knop('Inloggen', null, { soort: 'primair', type: 'submit' });
  const formulier = h('form', { class: 'inlog-kaart', onsubmit: async (e) => {
    e.preventDefault();
    verstuur.disabled = true;
    fout.hidden = true;
    try {
      const data = await api('/api/login', { methode: 'POST', body: { gebruikersnaam: naam.value, wachtwoord: wachtwoord.value } });
      naInlog(data);
    } catch (err) {
      fout.textContent = err.message;
      fout.hidden = false;
      wachtwoord.value = '';
      wachtwoord.focus();
    } finally { verstuur.disabled = false; }
  } },
    merk(),
    h('p', { class: 'payoff' }, 'Altijd in de buurt'),
    veld('Gebruikersnaam', naam), veld('Wachtwoord', wachtwoord), fout, verstuur,
    h('p', { class: 'inlog-voet' }, 'Besloten omgeving voor medewerkers. Alleen bereikbaar binnen het eigen netwerk.'));
  leeg(inlog, formulier);
  naam.focus();
}

function toonWachtwoordKiezen() {
  bureaublad.hidden = true;
  inlog.hidden = false;
  const kaart = h('div', { class: 'inlog-kaart' }, merk(),
    h('h1', {}, 'Kies je eigen wachtwoord'),
    h('p', {}, 'Je logt in met een tijdelijk wachtwoord. Kies nu een wachtwoord dat alleen jij kent.'));
  kaart.append(account.wachtwoordFormulier((data) => {
    staat.basis = data.basis;
    staat.ik.moet_wijzigen = false;
    toonBureaublad();
  }, 'Tijdelijk wachtwoord'));
  leeg(inlog, kaart);
}

function naInlog(data) {
  staat.ik = data.gebruiker;
  staat.csrf = data.csrf;
  staat.basis = data.basis;
  if (staat.ik.moet_wijzigen) toonWachtwoordKiezen();
  else toonBureaublad();
}

async function uitloggen() {
  try { await api('/api/logout', { methode: 'POST' }); } catch { /* sessie was al weg */ }
  staat.ik = null;
  toonInlog();
}

// ================= Bureaublad =================
function toonBureaublad() {
  inlog.hidden = true;
  leeg(inlog);
  bureaublad.hidden = false;
  const iconen = document.getElementById('iconen');
  leeg(iconen, APPS.filter(magApp).map((app) => h('button', { class: 'bureau-icoon', type: 'button', onclick: () => openApp(app.id) },
    h('span', { class: `bureau-icoon-vlak kleur-${app.kleur || 'blauw'}` }, icoon(app.icoon, 30)), h('span', { class: 'bureau-icoon-naam' }, app.titel))));
  tekenTaakbalk();
  verbindLive();
  openApp('portal');
}

function tekenTaakbalk() {
  const balk = document.getElementById('taakbalk');
  const open = h('div', { class: 'taak-vensters', id: 'taak-vensters' });
  const ticker = h('div', { class: 'taak-ticker', id: 'taak-ticker', 'aria-live': 'off' });
  const online = h('button', { class: 'taak-online', id: 'taak-online', type: 'button', title: 'Wie is er online?', onclick: toonOnline },
    h('span', { class: 'stip' }), h('span', { id: 'taak-online-tekst' }, '1 online'));
  const klok = h('time', { class: 'taak-klok', id: 'taak-klok' });
  const tik = () => { klok.textContent = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); };
  tik();
  clearInterval(tekenTaakbalk.timer);
  tekenTaakbalk.timer = setInterval(tik, 20000);
  leeg(balk,
    h('button', { class: 'taak-start', type: 'button', title: 'Alle apps', 'aria-haspopup': 'menu', onclick: toonStartmenu }, merk(true)),
    open, ticker,
    staat.ik.rol !== 'beheerder' ? h('button', { class: 'taak-zoek', type: 'button', title: 'Zoek een dossier (Ctrl + K)', 'aria-label': 'Zoek een dossier', onclick: zoekDossier }, icoon('zoek', 18)) : null,
    online,
    h('button', { class: 'taak-ik', type: 'button', title: 'Mijn account', onclick: () => openApp('account') }, icoon('persoon', 18), h('span', {}, staat.ik.naam)),
    klok,
    h('button', { class: 'taak-uit', type: 'button', title: 'Uitloggen', 'aria-label': 'Uitloggen', onclick: uitloggen }, icoon('uit', 18)));
  tekenOpenVensters();
}

function tekenOpenVensters() {
  const vak = document.getElementById('taak-vensters');
  if (!vak) return;
  leeg(vak, [...vensters.values()].map((v) => h('button', {
    type: 'button', class: `taak-venster${v.el.classList.contains('voor') && !v.el.hidden ? ' actief' : ''}`,
    onclick: () => { if (v.el.classList.contains('voor') && !v.el.hidden) { v.el.hidden = true; tekenOpenVensters(); } else naarVoren(v); },
  }, icoon(v.app.icoon, 16), h('span', {}, v.app.titel))));
}

// Snel zoeken: vanaf elke plek met Ctrl + K naar een dossier.
function zoekDossier() {
  if (!staat.ik || staat.ik.rol === 'beheerder' || document.getElementById('snelzoek')) return;
  let sluitDialoog = () => {};
  let timer = null;
  const uitkomst = h('ul', { class: 'rij-lijst snelzoek-lijst' });
  const kies = (id, actie = null) => { sluitDialoog(); openApp('registratie', { dossier: id, actie }); };
  const zoek = async () => {
    const term = invoer.value.trim();
    if (!term) return leeg(uitkomst, h('li', { class: 'stil' }, 'Typ een naam of een kern. Je zoekt in je eigen dossiers en die van je team.'));
    try {
      const { dossiers } = await api(`/api/dossiers?mijn=0&status=alle&zoek=${encodeURIComponent(term)}`);
      leeg(uitkomst, dossiers.length ? dossiers.slice(0, 8).map((d) => h('li', {},
        h('button', { type: 'button', class: 'rij-knop', onclick: () => kies(d.id) },
          h('span', { class: 'rij-titel' }, d.naam), h('small', {}, [dienstNaam(d.dienst_id), d.kern, d.status === 'afgesloten' ? 'afgesloten' : ''].filter(Boolean).join(' · ')))))
        : h('li', { class: 'stil' }, 'Niets gevonden.'));
    } catch (err) { meldFout(err); }
    return undefined;
  };
  const invoer = h('input', { type: 'search', id: 'snelzoek', placeholder: 'Zoek een inwoner of groep', 'aria-label': 'Zoek een dossier', autocomplete: 'off',
    oninput: () => { clearTimeout(timer); timer = setTimeout(zoek, 180); },
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); uitkomst.querySelector('button')?.click(); } } });
  dialoog((sluit) => { sluitDialoog = sluit; return [h('h3', {}, 'Zoek een dossier'), invoer, uitkomst]; });
  zoek();
  invoer.focus();
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); zoekDossier(); }
});

// Startmenu: alle apps bereikbaar, ook als een venster het hele scherm vult.
function toonStartmenu() {
  const bestaand = document.getElementById('startmenu');
  if (bestaand) return bestaand.remove();
  const menu = h('div', { class: 'startmenu', id: 'startmenu', role: 'menu', 'aria-label': 'Apps' },
    APPS.filter(magApp).map((app) => h('button', { type: 'button', role: 'menuitem', class: 'startmenu-app', onclick: () => openApp(app.id) },
      h('span', { class: `venster-icoon kleur-${app.kleur || 'blauw'}` }, icoon(app.icoon, 18)), app.titel)));
  document.body.append(menu);
  menu.querySelector('button')?.focus();
  const sluit = (e) => { if (e.type === 'keydown' && e.key !== 'Escape') return; menu.remove(); document.removeEventListener('click', sluit); document.removeEventListener('keydown', sluit); };
  setTimeout(() => { document.addEventListener('click', sluit); document.addEventListener('keydown', sluit); }, 0);
  return undefined;
}

function toonOnline() {
  const bestaand = document.getElementById('online-lijst');
  if (bestaand) return bestaand.remove();
  const lijst = h('div', { class: 'online-lijst', id: 'online-lijst' }, h('strong', {}, 'Nu online'),
    h('ul', {}, staat.online.map((o) => h('li', {}, h('span', { class: 'stip' }), o.id === staat.ik.id ? `${o.naam} (jij)` : o.naam))));
  document.body.append(lijst);
  setTimeout(() => document.addEventListener('click', () => lijst.remove(), { once: true }), 0);
}

// ================= Vensters =================
function naarVoren(v) {
  v.el.hidden = false;
  v.el.style.zIndex = ++bovenste;
  for (const ander of vensters.values()) ander.el.classList.toggle('voor', ander === v);
  tekenOpenVensters();
}

export function openApp(id, args) {
  const app = APPS.find((a) => a.id === id);
  if (!app || !magApp(app)) return;
  const bestaand = vensters.get(id);
  if (bestaand) {
    naarVoren(bestaand);
    if (args) bestaand.api?.navigeer?.(args);
    return;
  }
  const inhoud = h('div', { class: 'venster-inhoud' });
  const titel = h('h2', {}, app.titel);
  const el = h('section', { class: 'venster', 'aria-label': app.titel, dataset: { app: id } },
    h('header', { class: 'venster-kop' },
      h('span', { class: `venster-icoon kleur-${app.kleur || 'blauw'}` }, icoon(app.icoon, 18)), titel,
      h('div', { class: 'venster-knoppen' },
        h('button', { type: 'button', title: 'Verbergen', 'aria-label': 'Venster verbergen', onclick: () => { el.hidden = true; tekenOpenVensters(); } }, icoon('min', 16)),
        h('button', { type: 'button', title: 'Schermvullend', 'aria-label': 'Schermvullend aan of uit', onclick: () => el.classList.toggle('groot') }, icoon('max', 14)),
        h('button', { type: 'button', class: 'sluiten', title: 'Sluiten', 'aria-label': 'Venster sluiten', onclick: () => sluitVenster(id) }, icoon('sluit', 16)))),
    inhoud);
  const n = vensters.size;
  const vlak = document.getElementById('werkvlak').getBoundingClientRect();
  const breedte = Math.min(app.breedte || 960, vlak.width - 24);
  const hoogte = Math.min(app.hoogte || 640, vlak.height - 24);
  Object.assign(el.style, {
    width: `${breedte}px`, height: `${hoogte}px`,
    left: `${Math.max(12, Math.min(vlak.width - breedte - 12, 150 + n * 28))}px`,
    top: `${Math.max(12, Math.min(vlak.height - hoogte - 12, 20 + n * 24))}px`,
  });
  maakVersleepbaar(el, el.querySelector('.venster-kop'));
  el.addEventListener('pointerdown', () => naarVoren(vensters.get(id)), true);
  vensterVak.append(el);

  const opruimen = [];
  const ctx = {
    open: openApp,
    titel: (t) => { titel.textContent = t ? `${app.titel} · ${t}` : app.titel; },
    // Luister naar live-seintjes zolang dit venster open is.
    opLive(fn) {
      const luisteraar = (e) => fn(e.detail);
      bus.addEventListener('wijziging', luisteraar);
      opruimen.push(() => bus.removeEventListener('wijziging', luisteraar));
    },
    opAanwezig(fn) {
      const luisteraar = () => fn();
      bus.addEventListener('aanwezig', luisteraar);
      opruimen.push(() => bus.removeEventListener('aanwezig', luisteraar));
    },
  };
  const v = { el, app, opruimen, api: null };
  vensters.set(id, v);
  try { v.api = app.start(inhoud, ctx, args) || null; } catch (err) { meldFout(err); }
  naarVoren(v);
}

async function sluitVenster(id) {
  const v = vensters.get(id);
  if (!v) return;
  if (v.api?.magSluiten && !(await v.api.magSluiten())) return;
  if (vensters.get(id) !== v) return;
  v.opruimen.forEach((fn) => fn());
  v.api?.sluit?.();
  v.el.remove();
  vensters.delete(id);
  tekenOpenVensters();
}

function sluitAlles() {
  for (const v of vensters.values()) { v.opruimen.forEach((fn) => fn()); v.el.remove(); }
  vensters.clear();
  stroom?.close();
  stroom = null;
}

function maakVersleepbaar(el, greep) {
  greep.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || el.classList.contains('groot') || window.matchMedia('(max-width: 860px)').matches) return;
    const start = { x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop };
    const vlak = document.getElementById('werkvlak');
    greep.setPointerCapture(e.pointerId);
    const beweeg = (ev) => {
      el.style.left = `${Math.max(-el.offsetWidth + 120, Math.min(vlak.clientWidth - 120, ev.clientX - start.x))}px`;
      el.style.top = `${Math.max(0, Math.min(vlak.clientHeight - 44, ev.clientY - start.y))}px`;
    };
    const stop = () => { greep.removeEventListener('pointermove', beweeg); greep.removeEventListener('pointerup', stop); greep.removeEventListener('pointercancel', stop); };
    greep.addEventListener('pointermove', beweeg);
    greep.addEventListener('pointerup', stop);
    greep.addEventListener('pointercancel', stop);
  });
  greep.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) el.classList.toggle('groot'); });
}

// ================= Live =================
function verbindLive() {
  stroom?.close();
  stroom = new EventSource('/api/live');
  stroom.onmessage = (e) => {
    const g = JSON.parse(e.data);
    if (g.type === 'aanwezig') {
      staat.online = g.online;
      staat.kijkers = g.kijkers;
      const tekst = document.getElementById('taak-online-tekst');
      if (tekst) tekst.textContent = `${g.online.length} online`;
      bus.dispatchEvent(new Event('aanwezig'));
    } else if (g.type === 'wijziging') {
      if (g.tekst && g.door !== staat.ik?.id) {
        const ticker = document.getElementById('taak-ticker');
        if (ticker) {
          ticker.textContent = g.tekst;
          ticker.classList.remove('nieuw');
          void ticker.offsetWidth; // start de animatie opnieuw
          ticker.classList.add('nieuw');
        }
      }
      // Bij een wijziging in de inrichting eerst de basisgegevens verversen, dan pas de apps laten hertekenen.
      if (['opdracht', 'gebruikers', 'organisatie'].includes(g.wat)) ververBasis().then(() => bus.dispatchEvent(new CustomEvent('wijziging', { detail: g })));
      else bus.dispatchEvent(new CustomEvent('wijziging', { detail: g }));
    }
  };
  stroom.onerror = () => {
    // De browser probeert zelf opnieuw. Is de sessie verlopen, dan merkt de volgende handeling dat.
    document.getElementById('taak-online')?.classList.add('offline');
  };
  let eerder = false;
  stroom.onopen = () => {
    document.getElementById('taak-online')?.classList.remove('offline');
    // Na een onderbreking (ook als je rechten zijn gewijzigd) alles opnieuw ophalen: er kan iets gemist zijn.
    if (eerder) ververBasis().then(() => bus.dispatchEvent(new CustomEvent('wijziging', { detail: { type: 'wijziging', wat: 'organisatie', dossier_id: null, tekst: '', door: null } })));
    eerder = true;
  };
}

async function ververBasis() {
  try {
    const data = await api('/api/ik');
    if (data.basis) { staat.basis = data.basis; staat.ik = data.gebruiker; }
  } catch { /* volgende handeling toont de fout */ }
}

bus.addEventListener('uitgelogd', () => {
  if (!staat.ik) return;
  staat.ik = null;
  toonInlog('Je sessie is verlopen. Log opnieuw in.');
});

// ================= Start =================
(async () => {
  try {
    naInlog(await api('/api/ik'));
  } catch (err) {
    if (err.status === 401) toonInlog();
    else { toonInlog(err.message); toast(err.message, 'fout'); }
  }
})();
