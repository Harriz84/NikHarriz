// Verantwoording: de voortgangsnotitie per hoofdactiviteit. Tellen (uit de registratie) en vertellen
// (signalen, ervaringen en de toelichting van de coördinator). Alleen opgetelde gegevens.
import { api, bewaarBestand, datumNL, euro, h, keuzeknoppen, kies, knop, leeg, meldFout, PROEF, SOORT_LABEL, staat, vandaag } from '../kern.js';

const toon = (g) => (g.klein ? '<5' : String(g.n));

function cijfer(waarde, label, toelichting = '') {
  return h('div', { class: 'cijfer' }, h('strong', {}, waarde), h('span', {}, label), toelichting ? h('small', {}, toelichting) : null);
}

function verdeling(titel, rijen, waardeVan = (r) => r.n, tekstVan = toon) {
  if (!rijen.length) return null;
  const max = Math.max(1, ...rijen.map((r) => waardeVan(r) || 0));
  return h('div', { class: 'verdeling' }, h('h5', {}, titel),
    h('table', { class: 'verdeling-tabel' }, h('tbody', {}, rijen.map((r) => {
      const balk = h('span', { class: 'balk' });
      balk.style.width = `${Math.round(((waardeVan(r) || 0) / max) * 100)}%`;
      return h('tr', {}, h('th', { scope: 'row' }, r.naam), h('td', { class: 'balk-cel' }, balk), h('td', { class: 'getal' }, tekstVan(r)));
    }))));
}

const BLOKKEN = {
  bereik: (r) => h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(toon(r.bereik.uniek), 'unieke inwoners'), cijfer(String(r.bereik.deelnames), 'deelnames aan activiteiten')),
    h('div', { class: 'verdelingen' }, verdeling('Unieke inwoners per kern', r.bereik.perKern), verdeling('Unieke inwoners per doelgroep', r.bereik.perDoelgroep),
      r.bereik.perDienst.length > 1 ? verdeling('Unieke inwoners per dienst', r.bereik.perDienst) : null)),
  wachttijd: (r) => h('div', { class: 'blok' }, h('div', { class: 'cijfers' },
    cijfer(r.wachttijd.gemiddelde === null ? '–' : `${String(r.wachttijd.gemiddelde).replace('.', ',')} d`, 'gemiddelde wachttijd',
      r.wachttijd.teWeinig ? 'Te weinig starts om te tonen' : r.wachttijd.mediaan === null ? '' : `mediaan ${String(r.wachttijd.mediaan).replace('.', ',')} dagen`),
    cijfer(String(r.wachttijd.gestart), 'gestart na aanmelding'),
    cijfer(String(r.wachttijd.wachtend), 'wacht nog op eerste contact'))),
  spreiding: (r) => h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(String(r.spreiding.momenten), 'keer aanwezig met een activiteit'), cijfer(String(r.spreiding.perKern.length), 'kernen bereikt')),
    verdeling('Aanwezigheid per kern', r.spreiding.perKern, (x) => x.momenten, (x) => `${x.momenten}× · ${x.deelnames} deelnames`)),
  ervaring_inwoner: (r) => ervaring(r.ervaring_inwoner, 'inwoners'),
  ervaring_partner: (r) => ervaring(r.ervaring_partner, 'partners'),
  verwijzingen: (r) => h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(toon(r.verwijzingen.inTotaal), 'verwezen door partners'), cijfer(toon(r.verwijzingen.uitTotaal), 'doorverwezen naar partners')),
    h('div', { class: 'verdelingen' }, verdeling('Verwezen door', r.verwijzingen.in), verdeling('Doorverwezen naar', r.verwijzingen.uit))),
  netwerk: (r) => h('div', { class: 'blok' }, h('div', { class: 'cijfers' },
    cijfer(String(r.netwerk.netwerkoverleg), 'keer netwerkoverleg'), cijfer(String(r.netwerk.casusoverleg), 'keer casusoverleg'))),
  signalen: (r) => h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(String(r.signalen.aantal), 'signalen gemeld')),
    verdeling('Soort signaal', r.signalen.perAard, (x) => x.n, (x) => String(x.n)),
    r.signalen.items.length ? h('div', { class: 'signaal-tabel' }, r.signalen.items.map((s) => h('article', { class: 'signaal' },
      h('p', {}, h('strong', {}, [s.aard, s.kern].filter(Boolean).join(' · ') || 'Signaal'), ` (${datumNL(s.datum, { jaar: true })})`),
      h('p', {}, h('em', {}, 'Signaal: '), s.wat),
      s.actie ? h('p', {}, h('em', {}, 'Onze actie: '), s.actie) : null,
      s.vraag ? h('p', {}, h('em', {}, 'Nodig van de gemeente: '), s.vraag) : null))) : null),
  vragen: (r) => h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(toon(r.vragen.nieuw), 'nieuwe vragen van inwoners'),
      cijfer(r.vragen.meervoudigPct === null ? toon(r.vragen.meervoudig) : `${r.vragen.meervoudigPct}%`, 'meervoudig: er speelt meer tegelijk',
        r.vragen.meervoudigPct === null ? '' : `${toon(r.vragen.meervoudig)} van de nieuwe vragen`)),
    verdeling('Waar gaan de vragen over', r.vragen.perOnderwerp),
    r.vragen.perOnderwerp.length ? h('p', { class: 'stil' }, 'Een vraag kan over meer onderwerpen gaan; de aantallen tellen daarom niet op tot het totaal.')
      : h('p', { class: 'stil' }, 'Bij de aanmeldingen in deze periode is geen onderwerp gekozen.')),
  resultaat: (r) => h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(toon(r.resultaat.afgesloten), 'dossiers afgesloten'),
      cijfer(r.resultaat.bereiktPct === null ? '–' : `${r.resultaat.bereiktPct}%`, 'doel geheel of deels bereikt',
        r.resultaat.bereiktPct === null ? 'Te weinig afsluitingen met een resultaat om te tonen' : `van ${r.resultaat.metResultaat} afsluitingen met een resultaat`)),
    h('div', { class: 'verdelingen' }, verdeling('Doel van de inwoner', r.resultaat.perResultaat), verdeling('Hoe gaat de inwoner verder', r.resultaat.perVervolg),
      verdeling('Reden van afsluiten', r.resultaat.perReden))),
  output: (r) => h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(String(r.output.contacten), 'contacten en activiteiten'), cijfer(toon(r.output.nieuw), 'nieuwe aanmeldingen'),
      r.output.koppelingen ? cijfer(String(r.output.koppelingen), 'koppelingen gemaakt') : null,
      cijfer(toon(r.output.afgesloten), 'afgesloten'), cijfer(`${r.output.afsprakenNagekomen}/${r.output.afsprakenGemaakt}`, 'afspraken nagekomen')),
    verdeling('Naar soort', r.output.perSoort.map((s) => ({ ...s, naam: SOORT_LABEL[s.naam] || s.naam })), (x) => x.n, (x) => String(x.n))),
};

function ervaring(e, wie) {
  return h('div', { class: 'blok' },
    h('div', { class: 'cijfers' }, cijfer(e.gemiddelde === null ? '–' : String(e.gemiddelde).replace('.', ','), `gemiddelde score ${wie} (1–5)`,
      e.teWeinig ? 'Te weinig scores om te tonen' : `${e.n} ervaringen vastgelegd`)),
    e.citaten.length ? h('ul', { class: 'citaten' }, e.citaten.map((c) => h('li', {}, `“${c}”`))) : null);
}

function besteding(r, o) {
  const b = r.voortgang.besteding;
  if (b === null || b === undefined) return null;
  const pct = r.budget ? Math.round((b / r.budget) * 100) : null;
  const marge = o.bandbreedte_pct && o.bandbreedte_basis === 'hoofdactiviteit' && r.budget
    ? `Schuifruimte: ${euro(r.budget * (1 - o.bandbreedte_pct / 100))} tot ${euro(r.budget * (1 + o.bandbreedte_pct / 100))}.` : '';
  const over = marge && b > r.budget * (1 + o.bandbreedte_pct / 100);
  return h('section', { class: 'thema' }, h('h4', {}, 'Besteding'),
    h('div', { class: 'cijfers' }, cijfer(euro(b), 'besteed', pct === null ? '' : `${pct}% van indicatief budget ${euro(r.budget)}`)),
    marge ? h('p', { class: over ? 'waarschuwing' : 'stil' }, over ? `Boven de schuifruimte: stem dit vooraf af met de opdrachtgever. ${marge}` : marge) : null,
    r.voortgang.verschuiving ? h('p', {}, h('em', {}, 'Verschuiving en motivering: '), r.voortgang.verschuiving) : null);
}

export default {
  id: 'verantwoording', titel: 'Verantwoording', icoon: 'grafiek', kleur: 'groen', breedte: 1000, hoogte: 680,
  start(el, ctx) {
    const jaarNu = staat.basis.opdracht.jaar || new Date().getFullYear();
    const keuze = { jaar: new Date().getFullYear() === jaarNu ? jaarNu : new Date().getFullYear(), deel: `K${Math.floor(new Date().getMonth() / 3) + 1}`, activiteit: '' };
    const rapportVak = h('div', { class: 'rapport' });
    const balk = h('div', { class: 'werkbalk niet-afdrukken' });

    function periode() {
      const grenzen = { K1: ['01-01', '03-31'], K2: ['04-01', '06-30'], K3: ['07-01', '09-30'], K4: ['10-01', '12-31'], jaar: ['01-01', '12-31'] }[keuze.deel];
      return { van: `${keuze.jaar}-${grenzen[0]}`, tot: `${keuze.jaar}-${grenzen[1]}`, code: keuze.deel === 'jaar' ? String(keuze.jaar) : `${keuze.jaar}-${keuze.deel}` };
    }

    function tekenBalk() {
      const p = periode();
      const jaren = [...new Set([jaarNu - 1, jaarNu, jaarNu + 1, new Date().getFullYear()])].sort();
      leeg(balk,
        kies(jaren, keuze.jaar, { 'aria-label': 'Jaar', onchange: (e) => { keuze.jaar = Number(e.target.value); laad(); } }),
        keuzeknoppen([...['K1', 'K2', 'K3', 'K4'].map((k) => ({ waarde: k, label: k })), { waarde: 'jaar', label: 'Heel jaar' }], keuze.deel, (w) => { keuze.deel = w; laad(); }, { label: 'Periode' }),
        kies(staat.basis.hoofdactiviteiten.map((a) => ({ waarde: a.id, label: a.naam })), keuze.activiteit, { leegLabel: 'Alle hoofdactiviteiten', 'aria-label': 'Hoofdactiviteit', onchange: (e) => { keuze.activiteit = e.target.value; laad(); } }),
        h('span', { class: 'werkbalk-rek' }),
        PROEF ? null : knop('Afdrukken of pdf', () => window.print(), { icoon: 'print' }),
        staat.ik.rol !== 'coordinator' ? null : PROEF
          ? knop('Cijfers voor Excel', async () => {
            try { bewaarBestand(`verantwoording-${p.van}-${p.tot}.csv`, await (await fetch(`/api/export.csv?van=${p.van}&tot=${p.tot}&periode=${p.code}`)).text()); } catch (err) { meldFout(err); }
          })
          : h('a', { class: 'knop', href: `/api/export.csv?van=${p.van}&tot=${p.tot}&periode=${p.code}`, download: '' }, 'Cijfers voor Excel'));
    }

    leeg(el, h('div', { class: 'app-vlak afdrukbaar' }, balk, rapportVak));

    async function laad() {
      tekenBalk();
      const p = periode();
      let d;
      try { d = await api(`/api/rapportage?van=${p.van}&tot=${p.tot}&periode=${p.code}`); } catch (err) { return meldFout(err); }
      const o = d.opdracht;
      const themas = d.themas.length ? d.themas : [{ naam: 'Cijfers uit de registratie', toelichting: '', indicatoren: Object.keys(BLOKKEN) }];
      const rapport = d.rapport.filter((r) => !keuze.activiteit || String(r.id) === String(keuze.activiteit));
      const nogBezig = p.tot > vandaag();
      return leeg(rapportVak,
        h('header', { class: 'rapport-kop' },
          h('h1', {}, keuze.deel === 'jaar' ? `Verantwoording ${keuze.jaar}` : `Voortgangsnotitie ${keuze.deel} ${keuze.jaar}`),
          h('p', {}, [o.naam, o.opdrachtgever].filter(Boolean).join(' · ')),
          h('p', { class: 'stil' }, `Periode ${datumNL(p.van, { jaar: true })} t/m ${datumNL(p.tot, { jaar: true })}${nogBezig ? ' (loopt nog; stand van vandaag)' : ''}. Alleen opgetelde gegevens, geen persoonsgegevens. Aantallen kleiner dan ${d.kleinGetal} staan als <${d.kleinGetal}.`)),
        rapport.length ? rapport.map((r) => h('section', { class: 'rapport-activiteit' },
          h('h2', {}, r.naam),
          r.doel ? h('p', { class: 'rapport-doel' }, r.doel) : null,
          r.prioriteit || r.voortgang.prioriteit ? h('section', { class: 'thema' }, h('h4', {}, 'Prioriteit'),
            r.prioriteit ? h('p', {}, h('strong', {}, r.prioriteit)) : null,
            r.voortgang.prioriteit ? h('p', {}, r.voortgang.prioriteit) : h('p', { class: 'stil niet-afdrukken' }, 'Nog geen voortgang ingevuld (Opdracht > Voortgang invullen).')) : null,
          r.voortgang.ontwikkelingen ? h('section', { class: 'thema' }, h('h4', {}, 'Opvallende ontwikkelingen'), h('p', {}, r.voortgang.ontwikkelingen)) : null,
          themas.map((t) => h('section', { class: 'thema' }, h('h4', {}, t.naam),
            t.indicatoren.filter((i) => BLOKKEN[i]).map((i) => BLOKKEN[i](r)))),
          besteding(r, o)))
          : h('p', { class: 'stil leeg-tekst' }, 'De opdracht is nog niet ingericht. Ga naar de app Opdracht.'));
    }

    let timer = null;
    ctx.opLive((g) => { if (g.wat !== 'bericht' && g.wat !== 'gebruikers') { clearTimeout(timer); timer = setTimeout(laad, 1500); } });
    laad();
    return {};
  },
};
