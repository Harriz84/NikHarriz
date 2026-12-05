// Gedeelde bouwstenen voor alle apps: praten met de server, schermelementen maken, datums.

export const staat = { ik: null, csrf: '', basis: null, online: [], kijkers: [] };
export const bus = new EventTarget();
// De proefversie draait volledig in de browser; afdrukken en downloaden kunnen daar niet.
export const PROEF = !!globalThis.SOCIOM_PROEF;

export class ApiFout extends Error {
  constructor(bericht, status, code) {
    super(bericht);
    this.status = status;
    this.code = code;
  }
}

export async function api(pad, { methode = 'GET', body } = {}) {
  const opties = { method: methode, credentials: 'same-origin', headers: {} };
  if (methode !== 'GET') {
    opties.headers['Content-Type'] = 'application/json';
    opties.headers['X-CSRF'] = staat.csrf;
    opties.body = JSON.stringify(body ?? {});
  }
  let antwoord;
  try {
    antwoord = await fetch(pad, opties);
  } catch {
    throw new ApiFout('Geen verbinding met de server. Controleer of je op het netwerk van de organisatie zit.', 0);
  }
  const data = await antwoord.json().catch(() => ({}));
  if (!antwoord.ok) {
    if (antwoord.status === 401 && data.code === 'sessie') bus.dispatchEvent(new Event('uitgelogd'));
    throw new ApiFout(data.fout || 'Er ging iets mis.', antwoord.status, data.code);
  }
  return data;
}

// ---- Elementen maken zonder HTML-tekst samen te plakken (voorkomt dat invoer als code wordt uitgevoerd) ----
const EIGENSCHAPPEN = new Set(['value', 'checked', 'disabled', 'selected', 'required', 'hidden', 'readOnly', 'open', 'htmlFor']);

export function h(tag, attrs, ...kinderen) {
  const el = document.createElement(tag);
  for (const [naam, waarde] of Object.entries(attrs || {})) {
    if (waarde === null || waarde === undefined || waarde === false) continue;
    if (naam === 'class') el.className = waarde;
    else if (naam.startsWith('on')) el.addEventListener(naam.slice(2), waarde);
    else if (naam === 'dataset') Object.assign(el.dataset, waarde);
    else if (EIGENSCHAPPEN.has(naam)) el[naam] = waarde;
    else el.setAttribute(naam, waarde === true ? '' : waarde);
  }
  voegToe(el, kinderen);
  return el;
}

function voegToe(el, kinderen) {
  for (const kind of kinderen) {
    if (kind === null || kind === undefined || kind === false) continue;
    if (Array.isArray(kind)) voegToe(el, kind);
    else el.append(kind instanceof Node ? kind : String(kind));
  }
}

export function leeg(el, ...kinderen) {
  el.replaceChildren();
  voegToe(el, kinderen);
  return el;
}

const ICONEN = {
  huis: 'M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6',
  map: 'M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  vink: 'M8.5 12.5l2.5 2.5 4.5-5M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z',
  signaal: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0',
  doel: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10zM12 11a1 1 0 1 0 0 2a1 1 0 0 0 0-2z',
  grafiek: 'M5 20V11M12 20V4M19 20v-6M2 20h20',
  beheer: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  persoon: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0',
  groep: 'M9 5a3 3 0 1 0 0 6a3 3 0 0 0 0-6zM3 20a6 6 0 0 1 12 0M17 5.5a3 3 0 0 1 0 5.5M18 14.5a6 6 0 0 1 3 5.5',
  plus: 'M12 5v14M5 12h14',
  zoek: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM20 20l-4-4',
  sluit: 'M6 6l12 12M18 6L6 18',
  min: 'M5 18h14',
  max: 'M5 5h14v14H5z',
  uit: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  pen: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  kalender: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  print: 'M7 8V4h10v4M7 17H4V9h16v8h-3M7 14h10v6H7z',
  praat: 'M4 5h16v11H9l-5 4z',
  team: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
};

export function icoon(naam, grootte = 20) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', grootte);
  svg.setAttribute('height', grootte);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icoon');
  const pad = document.createElementNS(ns, 'path');
  pad.setAttribute('d', ICONEN[naam] || ICONEN.map);
  svg.append(pad);
  return svg;
}

export function knop(tekst, bijKlik, { soort = '', icoon: i = '', titel = '', type = 'button' } = {}) {
  return h('button', { type, class: `knop ${soort}`.trim(), onclick: bijKlik, title: titel || null }, i ? icoon(i, 18) : null, tekst);
}

export function veld(label, invoer, hint = '') {
  return h('label', { class: 'veld' }, h('span', { class: 'veld-label' }, label), invoer, hint ? h('small', { class: 'veld-hint' }, hint) : null);
}

// Keuzelijst. opties: tekst of { waarde, label }.
export function kies(opties, gekozen = '', { leegLabel = null, ...attrs } = {}) {
  const select = h('select', attrs);
  if (leegLabel !== null) select.append(h('option', { value: '' }, leegLabel));
  for (const o of opties) {
    const waarde = typeof o === 'object' ? o.waarde : o;
    const label = typeof o === 'object' ? o.label : o;
    select.append(h('option', { value: String(waarde), selected: String(waarde) === String(gekozen ?? '') }, label));
  }
  return select;
}

// Tekstveld met suggesties: kiezen uit de lijst kan, zelf typen ook.
let lijstTeller = 0;
export function metSuggesties(suggesties, attrs = {}) {
  const id = `suggesties-${++lijstTeller}`;
  const invoer = h('input', { type: 'text', list: id, autocomplete: 'off', ...attrs });
  const lijst = h('datalist', { id }, suggesties.map((s) => h('option', { value: s })));
  return h('span', { class: 'met-suggesties' }, invoer, lijst);
}

// Rij knoppen waarvan er één actief is (sneller dan een keuzelijst).
export function keuzeknoppen(opties, gekozen, bijKeuze, { label = '' } = {}) {
  const groep = h('div', { class: 'keuzeknoppen', role: 'group', 'aria-label': label || null });
  const teken = (actief) => {
    leeg(groep, opties.map((o) => h('button', {
      type: 'button', class: `keuze${String(o.waarde) === String(actief) ? ' actief' : ''}`,
      'aria-pressed': String(o.waarde) === String(actief) ? 'true' : 'false',
      onclick: () => { groep.dataset.waarde = o.waarde; teken(o.waarde); bijKeuze(o.waarde); },
    }, o.label)));
  };
  groep.dataset.waarde = gekozen ?? '';
  teken(gekozen);
  return groep;
}

export function toast(tekst, soort = '') {
  const vak = document.getElementById('meldingen');
  const el = h('div', { class: `melding ${soort}`.trim(), role: soort === 'fout' ? 'alert' : 'status' }, tekst);
  vak.append(el);
  setTimeout(() => el.classList.add('weg'), soort === 'fout' ? 7000 : 3500);
  setTimeout(() => el.remove(), soort === 'fout' ? 7400 : 3900);
}
export const meldFout = (fout) => toast(fout?.message || 'Er ging iets mis.', 'fout');

// Venster over het scherm heen. Sluit met Escape of een klik naast het venster.
export function dialoog(inhoud, { bijSluiten = () => {} } = {}) {
  const sluit = (waarde) => { document.removeEventListener('keydown', toets, true); vlak.remove(); bijSluiten(waarde); };
  const toets = (e) => { if (e.key === 'Escape') { e.stopPropagation(); sluit(false); } };
  const kaart = h('div', { class: 'dialoog', role: 'alertdialog', 'aria-modal': 'true' });
  const vlak = h('div', { class: 'dialoog-vlak', onpointerdown: (e) => { if (e.target === vlak) sluit(false); } }, kaart);
  voegToe(kaart, [inhoud(sluit)]);
  document.addEventListener('keydown', toets, true);
  document.body.append(vlak);
  return kaart;
}

// Vraagt om bevestiging. Geeft true bij "ja".
export function bevestig(vraag, { ja = 'Doorgaan', nee = 'Annuleren' } = {}) {
  return new Promise((klaar) => {
    const kaart = dialoog((sluit) => [
      h('p', {}, vraag),
      h('div', { class: 'formulier-knoppen' }, knop(ja, () => sluit(true), { soort: 'primair' }), knop(nee, () => sluit(false)))],
    { bijSluiten: klaar });
    kaart.querySelector('button')?.focus();
  });
}

// Biedt een bestand aan. Op de server is dat een download; in de proefversie tekst om te kopiëren.
export function bewaarBestand(naam, tekst, type = 'text/plain') {
  if (!PROEF) {
    const link = h('a', { href: URL.createObjectURL(new Blob([tekst], { type })), download: naam });
    document.body.append(link);
    link.click();
    setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
    return;
  }
  const vak = h('textarea', { rows: 12, readOnly: true, 'aria-label': naam }, tekst);
  dialoog((sluit) => [
    h('h3', {}, naam),
    h('p', { class: 'stil' }, 'In de proefversie kan de browser geen bestand opslaan. Kopieer de inhoud en plak die in een eigen bestand.'),
    vak,
    h('div', { class: 'formulier-knoppen' },
      knop('Kopieer', async () => {
        try { await navigator.clipboard.writeText(tekst); toast('Gekopieerd'); } catch { vak.focus(); vak.select(); toast('Selecteer de tekst en kopieer met Ctrl + C'); }
      }, { soort: 'primair' }),
      knop('Sluiten', () => sluit(false)))]).classList.add('breed');
}

// ---- Datums ----
const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const vandaag = () => new Date().toLocaleDateString('sv-SE');
export function datumNL(iso, { jaar = 'auto' } = {}) {
  if (!iso) return '';
  const [j, m, d] = iso.slice(0, 10).split('-').map(Number);
  const metJaar = jaar === true || (jaar === 'auto' && j !== new Date().getFullYear());
  return `${d} ${MAANDEN[m - 1]}${metJaar ? ` ${j}` : ''}`;
}
export function tijdNL(iso) {
  const d = new Date(iso);
  const zelfdeDag = d.toLocaleDateString('sv-SE') === vandaag();
  const tijd = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  return zelfdeDag ? tijd : `${datumNL(d.toLocaleDateString('sv-SE'))} ${tijd}`;
}
export const dagenTot = (iso) => Math.round((Date.parse(iso) - Date.parse(vandaag())) / 86400000);
export function deadlineTekst(iso) {
  if (!iso) return 'geen datum';
  const d = dagenTot(iso);
  if (d < -1) return `${-d} dagen te laat`;
  if (d === -1) return 'gisteren';
  if (d === 0) return 'vandaag';
  if (d === 1) return 'morgen';
  return datumNL(iso);
}

// ---- Namen opzoeken ----
export const activiteitNaam = (id) => staat.basis?.hoofdactiviteiten.find((a) => a.id === id)?.naam || 'Onbekend';
export const dienstNaam = (id) => staat.basis?.diensten.find((d) => d.id === id)?.naam || '';
export const teamNaam = (id) => staat.basis?.teams.find((t) => t.id === id)?.naam || '';
// De diensten waarvoor iemand kan registreren: die van de eigen teams; de coördinator alle.
export const mijnDiensten = () => {
  const alle = staat.basis?.diensten || [];
  if (staat.ik?.rol !== 'medewerker') return alle;
  const eigen = new Set((staat.basis?.teams || []).filter((t) => staat.ik.teams.includes(t.id)).flatMap((t) => t.diensten));
  return alle.filter((d) => eigen.has(d.id));
};
// De teams die een dienst leveren en waar deze gebruiker voor mag registreren.
export const teamsVoorDienst = (dienstId) => (staat.basis?.teams || [])
  .filter((t) => t.diensten.includes(Number(dienstId)) && (staat.ik?.rol !== 'medewerker' || staat.ik.teams.includes(t.id)));
export const collegaNaam = (id) => (id === staat.ik?.id ? 'Ik' : staat.basis?.collegas.find((c) => c.id === id)?.naam || 'Oud-collega');
export const mijnActiviteiten = () => {
  const alle = staat.basis?.hoofdactiviteiten || [];
  if (staat.ik?.rol !== 'medewerker') return alle;
  return alle.filter((a) => staat.ik.activiteiten.includes(a.id));
};
export const euro = (bedrag) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(bedrag || 0);
export const SOORT_LABEL = {
  gesprek: 'Gesprek', huisbezoek: 'Huisbezoek', telefonisch: 'Telefonisch', online: 'Online of bericht',
  koppeling: 'Koppeling gemaakt',
  groepsactiviteit: 'Groepsactiviteit', ambulant: 'Ambulant', bijeenkomst: 'Bijeenkomst', advies: 'Advies of ondersteuning',
  netwerkoverleg: 'Netwerkoverleg', casusoverleg: 'Casusoverleg',
};
export const RESULTAAT_LABEL = { bereikt: 'Bereikt', deels: 'Deels bereikt', niet: 'Niet bereikt' };
export const VERVOLG_LABEL = { zelf: 'Kan zelf verder', netwerk: 'Met eigen netwerk', hulp: 'Met andere hulp', onbekend: 'Onbekend' };

// "Wie doet het?" bij een afspraak: ik, de inwoner, een collega of iemand anders.
export function wieKiezer(afspraak = {}, { metInwoner = true } = {}) {
  const collegas = (staat.basis?.collegas || []).filter((c) => c.id !== staat.ik.id);
  const select = h('select', { 'aria-label': 'Wie doet het?' },
    h('option', { value: `u:${staat.ik.id}` }, 'Ik'),
    metInwoner ? h('option', { value: 'x:Inwoner' }, 'De inwoner') : null,
    h('option', { value: 'anders' }, 'Iemand anders…'),
    h('optgroup', { label: 'Collega' }, collegas.map((c) => h('option', { value: `u:${c.id}` }, c.naam))));
  const anders = h('input', { type: 'text', placeholder: 'Wie?', maxlength: 120, hidden: true, 'aria-label': 'Naam of organisatie' });
  if (afspraak.wie_extern === 'Inwoner' && metInwoner) select.value = 'x:Inwoner';
  else if (afspraak.wie_extern) { select.value = 'anders'; anders.value = afspraak.wie_extern; anders.hidden = false; }
  else if (afspraak.eigenaar_id) select.value = `u:${afspraak.eigenaar_id}`;
  select.addEventListener('change', () => { anders.hidden = select.value !== 'anders'; if (!anders.hidden) anders.focus(); });
  return {
    el: h('span', { class: 'wie-kiezer' }, select, anders),
    waarde() {
      if (select.value.startsWith('u:')) return { eigenaar_id: Number(select.value.slice(2)), wie_extern: '' };
      if (select.value === 'anders') return { eigenaar_id: null, wie_extern: anders.value.trim() || 'Iemand anders' };
      return { eigenaar_id: null, wie_extern: select.value.slice(2) };
    },
  };
}

export const wieTekst = (a) => a.wie_extern || collegaNaam(a.eigenaar_id);
