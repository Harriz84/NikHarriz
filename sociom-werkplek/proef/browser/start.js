// Proefversie: de hele werkplek draait in deze browser, zonder server en zonder netwerk.
// De handelingen zijn dezelfde als op de server (zie proef/bouw.js); alleen de database staat in het
// geheugen van de pagina en de beveiliging is vervangen door een vereenvoudigde versie.
// Collega's worden nagespeeld, zodat het live samenwerken te zien is zonder tweede computer.

const { laad, voorbeeld } = globalThis.SociomServer;
const ladenVak = document.getElementById('proef-laden');
const ladenTekst = document.getElementById('proef-laden-tekst');
const wacht = (ms) => new Promise((klaar) => setTimeout(klaar, ms));
const toonLaden = (tekst) => { ladenVak.hidden = false; ladenTekst.textContent = tekst; return wacht(0); };

globalThis.SOCIOM_SQL = await globalThis.initSqlJs();
const { DatabaseSync } = laad('node:sqlite');
const { SCHEMA } = laad('./db');
const { maakApi } = laad('./api');
const { maakLive } = laad('./live');
const { handelAf } = laad('./afhandeling');
const { maakConfig } = laad('./config');
const bev = laad('./beveiliging');
const { vulDemo, WACHTWOORD } = laad('./demo-vulling');

const config = maakConfig({ sessieInactiefMin: 24 * 60, sessieMaxUur: 24 * 30 });
const KENMERK = `proef-1-${bev.sha256(SCHEMA)}`;

// ================= Bewaren in deze browser =================
// Lukt bewaren niet (sommige browsers staan het in een ingesloten pagina niet toe), dan werkt alles
// gewoon, maar begint de proefversie na het herladen opnieuw.
function opslag(soort, werk) {
  return new Promise((klaar, mis) => {
    const open = indexedDB.open('sociom-werkplek-proef', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => mis(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', soort);
      const verzoek = werk(tx.objectStore('kv'));
      tx.oncomplete = () => { open.result.close(); klaar(verzoek.result); };
      tx.onerror = () => { open.result.close(); mis(tx.error); };
    };
  });
}
const leesOpslag = async (sleutel) => { try { return await opslag('readonly', (s) => s.get(sleutel)); } catch { return null; } };
const schrijfOpslag = async (sleutel, waarde) => { try { await opslag('readwrite', (s) => s.put(waarde, sleutel)); } catch { /* dan niet bewaard */ } };

// ================= De server, in de pagina =================
let db; let api; let live;
let vullen = false;
let bewaarTimer = null;
const collegas = new Map(); // gebruikersnaam -> { roep, res, gebruiker }

function bouwServer(inhoud) {
  db = new DatabaseSync(inhoud);
  db.exec(SCHEMA);
  live = maakLive();
  api = maakApi({ db, kluis: bev.maakKluis(), live, config });
  collegas.clear();
}

const bewaar = () => schrijfOpslag('db', { kenmerk: KENMERK, bytes: db.exporteer(), wanneer: new Date().toISOString() });
const bewaarLater = () => { clearTimeout(bewaarTimer); bewaarTimer = setTimeout(bewaar, 1500); };

// Eén verzoek afhandelen, precies zoals de webserver dat doet.
async function verzoek({ methode, pad, body, token = '', csrf = '', res = null }) {
  const url = new URL(pad, 'http://werkplek');
  let nieuwToken;
  try {
    if (url.pathname === '/api/backup') throw new api.Fout(400, 'In de proefversie staat alles in je eigen browser. Een back-up maken kan alleen op de server.');
    const { uitkomst, stroom } = await handelAf(api, {
      methode, url, ip: 'proefversie', token, csrf, res,
      leesBody: async () => (body && typeof body === 'object' ? JSON.parse(JSON.stringify(body)) : {}),
      zetSessie: (t) => { nieuwToken = t; },
    });
    if (methode !== 'GET' && !vullen) bewaarLater();
    if (stroom) return { status: 200, stroom: true };
    if (uitkomst && uitkomst.inhoud !== undefined && uitkomst.type) return { status: 200, tekst: uitkomst.inhoud, type: uitkomst.type };
    return { status: 200, data: uitkomst ?? { ok: true }, token: nieuwToken };
  } catch (fout) {
    if (fout instanceof api.Fout) return { status: fout.status, data: { fout: fout.message, code: fout.code } };
    console.error('Proefversie:', methode, pad, fout);
    return { status: 500, data: { fout: 'Er ging iets mis in de proefversie. Begin eventueel opnieuw via de knop Proef.' } };
  }
}

// De open verbinding waarover de server seintjes stuurt (op de server: server-sent events).
function maakLijn(bijSeintje, bijEinde = () => {}) {
  let sluiten = () => {};
  let dicht = false;
  return {
    writeHead() {},
    write(tekst) { if (!dicht && tekst.startsWith('data: ')) { const g = JSON.parse(tekst.slice(6)); setTimeout(() => { if (!dicht) bijSeintje(g); }, 0); } },
    on(naam, fn) { if (naam === 'close') sluiten = fn; },
    end() { if (dicht) return; dicht = true; sluiten(); bijEinde(); },   // de server verbreekt
    sluit() { if (dicht) return; dicht = true; sluiten(); },             // de browser verbreekt
  };
}

// ================= De browserkant: fetch en EventSource omleiden =================
let mijnToken = '';
let ik = null;            // wie is er in dit venster ingelogd?
let openDossier = null;   // welk dossier heeft die open?

const echteFetch = window.fetch.bind(window);
window.fetch = async (invoer, opties = {}) => {
  const pad = typeof invoer === 'string' ? invoer : invoer.url;
  if (!pad.startsWith('/api/')) return echteFetch(invoer, opties);
  const methode = (opties.method || 'GET').toUpperCase();
  const body = opties.body ? JSON.parse(opties.body) : {};
  const r = await verzoek({ methode, pad, body, token: mijnToken, csrf: opties.headers?.['X-CSRF'] || '' });
  if (r.token !== undefined) mijnToken = r.token;
  volg(methode, pad.split('?')[0], body, r);
  return new Response(r.tekst ?? JSON.stringify(r.data), { status: r.status, headers: { 'Content-Type': r.type || 'application/json' } });
};

class NepStroom {
  constructor() { this.onmessage = null; this.onopen = null; this.onerror = null; this.gesloten = false; this.verbind(); }
  verbind() {
    this.lijn = maakLijn((g) => this.onmessage?.({ data: JSON.stringify(g) }), () => {
      // De server verbrak de verbinding (bijvoorbeeld omdat je team is gewijzigd): opnieuw verbinden, net als een echte browser.
      if (this.gesloten) return;
      this.onerror?.();
      setTimeout(() => { if (!this.gesloten) this.verbind(); }, 400);
    });
    verzoek({ methode: 'GET', pad: '/api/live', token: mijnToken, res: this.lijn }).then((r) => {
      if (r.status === 200) this.onopen?.(); else this.onerror?.();
    });
  }
  close() { this.gesloten = true; this.lijn.sluit(); }
}
window.EventSource = NepStroom;

function volg(methode, pad, body, r) {
  if (r.status !== 200) return;
  if (pad === '/api/login' || pad === '/api/ik') {
    const nieuw = !ik || ik.id !== r.data.gebruiker.id;
    ik = r.data.gebruiker;
    if (nieuw) zetCollegasOnline();
  } else if (pad === '/api/logout') {
    ik = null; openDossier = null; mijnToken = '';
    verbreekCollegas();
  } else if (pad === '/api/aanwezig' && methode === 'POST') openDossier = body.dossier_id || null;
}

// ================= Nagespeelde collega's =================
const een = (sql, ...p) => db.prepare(sql).get(...p);
const alle = (sql, ...p) => db.prepare(sql).all(...p);
const kies = (lijst) => lijst[Math.floor(Math.random() * lijst.length)];
const dag = (vooruit = 0) => { const d = new Date(); d.setDate(d.getDate() + vooruit); return d.toLocaleDateString('sv-SE'); };

async function aanmelden(gebruikersnaam) {
  const login = await verzoek({ methode: 'POST', pad: '/api/login', body: { gebruikersnaam, wachtwoord: WACHTWOORD } });
  if (login.status !== 200) throw new Error(login.data.fout);
  const { token } = login;
  const { csrf, gebruiker } = login.data;
  const roep = async (methode, pad, body) => {
    const r = await verzoek({ methode, pad, body, token, csrf });
    if (r.status >= 400) throw new Error(r.data.fout);
    return r.data;
  };
  return { roep, token, gebruiker };
}

// Een collega die "ook online" is: ingelogd en met een open verbinding, net als een echte werkplek.
async function collega(gebruikersnaam) {
  if (!collegas.has(gebruikersnaam)) {
    const c = await aanmelden(gebruikersnaam);
    c.res = maakLijn(() => {});
    await verzoek({ methode: 'GET', pad: '/api/live', token: c.token, res: c.res });
    collegas.set(gebruikersnaam, c);
  }
  return collegas.get(gebruikersnaam);
}

function verbreekCollegas() {
  for (const c of collegas.values()) c.res.sluit();
  collegas.clear();
}

const andereMedewerkers = () => (ik ? alle("SELECT id, gebruikersnaam, naam, teams FROM gebruikers WHERE actief = 1 AND rol = 'medewerker' AND moet_wijzigen = 0 AND id <> ?", ik.id)
  .map((u) => ({ ...u, teams: JSON.parse(u.teams) })) : []);

async function zetCollegasOnline() {
  if (!ik || ik.rol === 'beheerder') return;
  const anderen = andereMedewerkers();
  const teamgenoten = anderen.filter((u) => u.teams.some((t) => ik.teams.includes(t)));
  for (const u of [...teamgenoten, ...anderen.filter((u) => !teamgenoten.includes(u))].slice(0, 3)) {
    try { await collega(u.gebruikersnaam); } catch { /* wachtwoord gewijzigd: dan doet deze collega niet mee */ }
  }
}

const VERSLAGEN = [
  'Kort gebeld. Het gaat de goede kant op; we houden de afspraak van volgende week aan.',
  'Gesproken over de voortgang. Er is behoefte aan iemand die een keer meekijkt met de administratie.',
  'Even bijgepraat na het overleg. De inwoner wil graag weten wat de volgende stap is.',
];
const AFSPRAKEN = ['Terugbellen over het vervolg', 'Nagaan of er plek is bij de inloop', 'Samen het overzicht doornemen'];
let collegaBezig = false;
let automatisch = true;
let kern = null;

// Een teamgenoot opent een dossier, legt een verslag vast en maakt een afspraak op jouw naam.
async function collegaDoetIets({ stil = false } = {}) {
  const meld = (tekst, soort) => { if (!stil) kern.toast(tekst, soort); };
  if (collegaBezig) return;
  if (!ik || ik.rol === 'beheerder') return meld('Log in als medewerker of coördinator om een collega te zien meewerken.');
  collegaBezig = true;
  try {
    let d = openDossier ? een('SELECT id, team_id, soort, status FROM dossiers WHERE id = ?', openDossier) : null;
    if (!d || d.status === 'afgesloten' || !d.team_id) {
      const teams = ik.rol === 'medewerker' ? ik.teams : alle('SELECT id FROM teams WHERE actief = 1').map((t) => t.id);
      d = teams.length ? kies(alle(`SELECT id, team_id, soort, status FROM dossiers WHERE status <> 'afgesloten' AND soort = 'individueel'
        AND team_id IN (${teams.map(() => '?').join(',')}) ORDER BY gewijzigd DESC LIMIT 12`, ...teams)) : null;
    }
    if (!d) return meld('Er is nog geen lopend dossier in je team. Maak er eerst een aan.');
    const leden = andereMedewerkers().filter((u) => u.teams.includes(d.team_id));
    if (!leden.length) return meld('In dit team zit geen andere medewerker. Voeg er een toe in de app Teams.');
    const lid = kies(leden);
    const c = await collega(lid.gebruikersnaam);
    await c.roep('POST', '/api/aanwezig', { dossier_id: d.id });
    meld(d.id === openDossier ? `${lid.naam} opent hetzelfde dossier…` : `${lid.naam} werkt in een dossier van het team…`);
    await wacht(2500);
    await c.roep('POST', `/api/dossiers/${d.id}/contacten`, {
      datum: dag(), soort: d.soort === 'collectief' ? 'bijeenkomst' : 'telefonisch', duur_min: 15, deelnemers: 9, verslag: kies(VERSLAGEN),
      afspraken: [{ tekst: kies(AFSPRAKEN), deadline: dag(3), eigenaar_id: ik.id }],
    });
    await wacht(6000);
    await c.roep('POST', '/api/aanwezig', { dossier_id: null });
  } catch (fout) {
    meld(fout.message, 'fout');
  } finally { collegaBezig = false; }
  return undefined;
}

setInterval(() => { if (automatisch && ik && !vullen && document.visibilityState === 'visible') collegaDoetIets({ stil: true }); }, 45000);

// ================= Vullen en opnieuw beginnen =================
async function vul(inrichting) {
  const hash = await bev.hashWachtwoord(WACHTWOORD);
  vullen = true;
  try {
    return await vulDemo({
      inrichting, perMedewerker: 10, metBeheerder: true,
      maakAccount: (gebruikersnaam, naam, rol) => Number(db.prepare(
        'INSERT INTO gebruikers(gebruikersnaam, naam, rol, wachtwoord, moet_wijzigen, aangemaakt) VALUES (?,?,?,?,0,?)')
        .run(gebruikersnaam, naam, rol, hash, new Date().toISOString()).lastInsertRowid),
      sessie: async (gebruikersnaam) => (await aanmelden(gebruikersnaam)).roep,
      voortgang: (tekst) => toonLaden(`Verzonnen gegevens klaarzetten… ${tekst}`),
    });
  } finally { vullen = false; }
}

async function opnieuw(inrichting, eigen = false) {
  document.getElementById('proef-paneel')?.remove();
  // Eerst het laadscherm ervoor: zo kan niemand inloggen terwijl de gegevens worden vervangen.
  await toonLaden('De proefversie wordt opnieuw klaargezet…');
  document.querySelector('.taak-uit')?.click();   // terug naar het inlogscherm
  await wacht(150);
  verbreekCollegas();
  ik = null; openDossier = null; mijnToken = '';
  let fout = null;
  try {
    bouwServer();
    await vul(inrichting);
  } catch (err) {
    fout = err; console.warn("Eigen inrichting geweigerd:", err);
    bouwServer();
    await vul(voorbeeld);
  }
  await bewaar();
  ladenVak.hidden = true;
  document.querySelector('.proef-accounts')?.remove();
  proefAccounts();
  if (fout) kern.toast(`Dit bestand kon niet worden gebruikt: ${fout.message} De proefversie is teruggezet naar het voorbeeld.`, 'fout');
  else kern.toast(eigen ? 'Je eigen inrichting is geladen, gevuld met verzonnen registraties.' : 'De proefversie is opnieuw begonnen.');
}

// ================= Schermonderdelen van de proefversie =================
// Inlogscherm: accounts om uit te kiezen, in plaats van gebruikersnaam en wachtwoord onthouden.
function proefAccounts() {
  const formulier = document.querySelector('#inlog form.inlog-kaart');
  const naam = formulier?.querySelector('input[name=gebruikersnaam]');
  if (!naam || formulier.querySelector('.proef-accounts')) return;
  const { h } = kern;
  const teams = Object.fromEntries(alle('SELECT id, naam FROM teams').map((t) => [t.id, t.naam]));
  const accounts = alle('SELECT gebruikersnaam, naam, rol, teams FROM gebruikers WHERE actief = 1 AND moet_wijzigen = 0 ORDER BY naam');
  const log = (gebruikersnaam) => {
    naam.value = gebruikersnaam;
    formulier.querySelector('input[name=wachtwoord]').value = WACHTWOORD;
    formulier.requestSubmit();
  };
  const eerste = (rol) => accounts.find((a) => a.rol === rol);
  const medewerkers = accounts.filter((a) => a.rol === 'medewerker')
    .map((a) => ({ ...a, team: JSON.parse(a.teams).map((t) => teams[t]).filter(Boolean).join(', ') || 'geen team' }))
    .sort((a, b) => a.team.localeCompare(b.team) || a.naam.localeCompare(b.naam));
  const keuze = h('select', { 'aria-label': 'Inloggen als medewerker', onchange: (e) => { if (e.target.value) log(e.target.value); } },
    h('option', { value: '' }, 'Medewerker kiezen…'),
    medewerkers.map((a) => h('option', { value: a.gebruikersnaam }, `${a.naam} · ${a.team}`)));
  formulier.querySelector('.payoff')?.after(h('div', { class: 'proef-accounts' },
    h('strong', {}, 'Proefversie: kies als wie je wilt kijken'),
    keuze,
    h('div', { class: 'proef-rollen' },
      eerste('coordinator') ? h('button', { type: 'button', class: 'knop', onclick: () => log(eerste('coordinator').gebruikersnaam) }, 'Coördinator') : null,
      eerste('beheerder') ? h('button', { type: 'button', class: 'knop', onclick: () => log(eerste('beheerder').gebruikersnaam) }, 'Beheerder') : null),
    h('small', {}, 'Alle namen en gegevens zijn verzonnen en staan alleen in deze browser.')));
  const voet = formulier.querySelector('.inlog-voet');
  if (voet) voet.textContent = 'De echte werkplek draait op een eigen server en is alleen bereikbaar binnen het netwerk van de organisatie.';
}

// Taakbalk: de knop "Proef" met de mogelijkheden van de proefversie.
function proefKnop() {
  const balk = document.getElementById('taakbalk');
  const start = balk?.querySelector('.taak-start');
  if (!start || balk.querySelector('.proef-knop')) return;
  start.after(kern.h('button', { type: 'button', class: 'proef-knop', title: 'Mogelijkheden van de proefversie', onclick: toonPaneel }, 'Proef'));
}

function toonPaneel() {
  const bestaand = document.getElementById('proef-paneel');
  if (bestaand) return bestaand.remove();
  const { h, knop, bevestig, toast } = kern;
  const sluit = () => document.getElementById('proef-paneel')?.remove();
  const auto = h('input', { type: 'checkbox', checked: automatisch, onchange: (e) => { automatisch = e.target.checked; } });
  const bestand = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Inrichtingsbestand' });
  const paneel = h('div', { class: 'proef-paneel', id: 'proef-paneel', role: 'dialog', 'aria-label': 'Proefversie' },
    h('div', { class: 'proef-kop' }, h('h3', {}, 'Proefversie'), h('button', { type: 'button', class: 'link', onclick: sluit }, 'Sluiten')),
    h('p', {}, 'Je werkt met verzonnen gegevens. Alles staat alleen in deze browser en blijft daar bewaard tot je opnieuw begint. Niets gaat naar een server.'),
    h('h4', {}, 'Live samenwerken'),
    h('p', {}, 'Op de echte werkplek zie je collega\'s op andere computers. Hier spelen we een teamgenoot na: die opent een dossier, legt een verslag vast en maakt een afspraak op jouw naam.'),
    knop('Laat nu een collega meewerken', () => { sluit(); collegaDoetIets(); }, { soort: 'primair' }),
    h('label', { class: 'vink-label' }, auto, 'Collega\'s werken vanzelf mee (elke driekwart minuut)'),
    h('h4', {}, 'Andere rol'),
    knop('Wissel van account', () => { sluit(); document.querySelector('.taak-uit')?.click(); }),
    h('h4', {}, 'Eigen inrichting'),
    h('p', {}, 'Laad je eigen opdracht, diensten en teams (json-bestand). De proefversie begint dan opnieuw met jouw indeling en verzonnen registraties. Het bestand blijft in deze browser.'),
    bestand,
    knop('Laad eigen inrichting', async () => {
      if (!bestand.files[0]) return toast('Kies eerst een bestand.', 'fout');
      let inrichting;
      try { inrichting = JSON.parse(await bestand.files[0].text()); } catch { return toast('Dit is geen geldig json-bestand.', 'fout'); }
      if (!Array.isArray(inrichting?.hoofdactiviteiten) || !inrichting.hoofdactiviteiten.length) return toast('In dit bestand staan geen hoofdactiviteiten.', 'fout');
      if (!(await bevestig('De proefversie begint opnieuw met jouw inrichting. Wat je tot nu toe hebt ingevoerd, verdwijnt. Doorgaan?', { ja: 'Opnieuw beginnen' }))) return undefined;
      return opnieuw(inrichting, true);
    }),
    h('h4', {}, 'Opnieuw beginnen'),
    knop('Begin opnieuw met het voorbeeld', async () => {
      if (await bevestig('Alles wat je in de proefversie hebt ingevoerd, verdwijnt. Doorgaan?', { ja: 'Opnieuw beginnen' })) opnieuw(voorbeeld);
    }));
  document.body.append(paneel);
  return undefined;
}

// ================= Start =================
const bewaard = await leesOpslag('db');
let klaar = false;
if (bewaard?.kenmerk === KENMERK && bewaard.bytes) {
  try {
    bouwServer(bewaard.bytes);
    klaar = een('SELECT COUNT(*) n FROM gebruikers').n > 0;
  } catch { klaar = false; }
}
if (!klaar) {
  bouwServer();
  await vul(voorbeeld);
  await bewaar();
}

kern = await import('./js/kern.js');
new MutationObserver(proefAccounts).observe(document.getElementById('inlog'), { childList: true, subtree: true });
new MutationObserver(proefKnop).observe(document.getElementById('taakbalk'), { childList: true });
ladenVak.hidden = true;
await import('./js/bureaublad.js');
