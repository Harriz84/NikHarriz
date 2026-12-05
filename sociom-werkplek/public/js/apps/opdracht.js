// Opdracht: wat vraagt de gemeente, wanneer moet wat geleverd worden, en hoe komt dat uit de registratie?
import { api, bevestig, bewaarBestand, dagenTot, datumNL, euro, h, keuzeknoppen, kies, knop, leeg, meldFout, staat, toast, veld } from '../kern.js';

// Per bouwsteen: waar de medewerker het vastlegt. Zo is zichtbaar dat er niets dubbel geregistreerd hoeft te worden.
export const HOE = {
  bereik: 'Telt vanzelf: elke inwoner met minstens één contact in de periode, plus de deelnemers bij activiteiten. Kern en doelgroep komen uit het dossier.',
  wachttijd: 'Telt vanzelf: het aantal dagen tussen "aangemeld op" en het eerste vastgelegde contact.',
  spreiding: 'Telt vanzelf: de kern die je kiest bij een activiteit.',
  ervaring_inwoner: 'Bij het afsluiten van een dossier, of los via Signalen > Ervaring vastleggen.',
  ervaring_partner: 'Via Signalen > Ervaring vastleggen.',
  verwijzingen: '"Verwezen door" bij de aanmelding en "Doorverwezen naar" bij een gesprek.',
  netwerk: 'Leg een netwerkoverleg of casusoverleg vast als soort contact.',
  signalen: 'Via de app Signalen: het patroon, de plek, onze actie en wat er nodig is.',
  vragen: 'Tik bij een aanmelding aan waar de vraag over gaat, en of er meer tegelijk speelt.',
  resultaat: 'Bij het afsluiten van een dossier: is het doel bereikt en hoe gaat de inwoner verder?',
  output: 'Telt vanzelf: alle vastgelegde gesprekken en activiteiten. Een koppeling (bijvoorbeeld vrijwilliger en organisatie) leg je vast als soort contact.',
};

const kwartaalVanVandaag = () => `K${Math.floor(new Date().getMonth() / 3) + 1}`;

export default {
  id: 'opdracht', titel: 'Opdracht', icoon: 'doel', kleur: 'rood', breedte: 1000, hoogte: 660,
  start(el, ctx, args) {
    const magInrichten = staat.ik.rol !== 'medewerker';
    const magVoortgang = staat.ik.rol === 'coordinator';
    let tab = args?.tab || 'overzicht';
    let data = null;
    const inhoud = h('div', { class: 'tab-inhoud' });
    const tabs = h('div', {});

    function tekenTabs() {
      leeg(tabs, keuzeknoppen([
        { waarde: 'overzicht', label: 'Wat vraagt de gemeente' },
        { waarde: 'kalender', label: 'Leverkalender' },
        ...(magVoortgang ? [{ waarde: 'voortgang', label: 'Voortgang invullen' }] : []),
        ...(magInrichten ? [{ waarde: 'inrichten', label: 'Inrichten' }] : []),
      ], tab, (w) => { tab = w; teken(); }, { label: 'Onderdeel' }));
    }
    leeg(el, h('div', { class: 'app-vlak' }, tabs, inhoud));

    async function laad() {
      try { data = await api('/api/opdracht'); teken(); } catch (err) { meldFout(err); }
    }

    function teken() {
      if (!data) return;
      tekenTabs();
      if (tab === 'overzicht') tekenOverzicht();
      else if (tab === 'kalender') tekenKalender();
      else if (tab === 'voortgang') tekenVoortgang();
      else tekenInrichten();
    }

    // ---------- Overzicht ----------
    function tekenOverzicht() {
      const o = data.opdracht;
      const actief = data.hoofdactiviteiten.filter((a) => a.actief);
      const totaal = actief.reduce((s, a) => s + a.budget, 0);
      if (!actief.length) {
        return leeg(inhoud, h('div', { class: 'leeg-staat' }, h('h3', {}, 'De opdracht is nog niet ingericht'),
          h('p', {}, magInrichten ? 'Ga naar "Inrichten" om de hoofdactiviteiten, thema\'s en leverdata vast te leggen of uit een bestand te laden.' : 'Vraag de coördinator om de opdracht in te richten.')));
      }
      const dienstenVan = (id) => (data.diensten || []).filter((d) => d.actief && d.hoofdactiviteit_id === id).map((d) => d.naam).join(' · ');
      return leeg(inhoud,
        h('header', { class: 'opdracht-kop' },
          h('div', {}, h('h2', {}, o.naam || 'Opdracht'), h('p', { class: 'stil' }, [o.opdrachtgever, o.jaar].filter(Boolean).join(' · '))),
          h('span', { class: `label ${o.status === 'definitief' ? 'groen' : 'oranje'}` }, o.status === 'definitief' ? 'Definitief' : 'Concept')),
        totaal ? h('p', { class: 'opdracht-som' }, `Totaal ${euro(totaal)}`,
          o.bandbreedte_pct ? ` · schuifruimte ${o.bandbreedte_pct}% ${o.bandbreedte_basis === 'totaal' ? 'van het totaal' : 'per hoofdactiviteit'}` : '') : null,
        h('div', { class: 'tabel-wrap' }, h('table', { class: 'tabel' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Hoofdactiviteit'), h('th', {}, 'Doel'), h('th', {}, `Prioriteit ${o.jaar}`), totaal ? h('th', { class: 'getal' }, 'Indicatief budget') : null)),
          h('tbody', {}, actief.map((a) => h('tr', {},
            h('th', { scope: 'row' }, a.naam, dienstenVan(a.id) ? h('small', { class: 'onder-naam' }, dienstenVan(a.id)) : null), h('td', {}, a.doel || '–'), h('td', {}, a.prioriteit || '–'),
            totaal ? h('td', { class: 'getal' }, euro(a.budget), h('small', {}, ` ${Math.round(a.budget / totaal * 1000) / 10}%`)) : null))))),
        h('h3', {}, 'Waarover verantwoorden we, en waar leg je het vast?'),
        data.themas.length ? h('div', { class: 'thema-raster' }, data.themas.map((t) => h('section', { class: 'kaart thema-kaart' },
          h('h4', {}, t.naam), t.toelichting ? h('p', {}, t.toelichting) : null,
          h('ul', { class: 'hoe-lijst' }, t.indicatoren.map((i) => h('li', {}, h('strong', {}, data.indicatoren[i]), h('span', {}, HOE[i] || ''))))))) : h('p', { class: 'stil' }, 'Er zijn nog geen verantwoordingsthema\'s ingericht.'),
        h('p', { class: 'stil' }, 'Onder elke hoofdactiviteit staan de diensten die eronder vallen. Een medewerker kiest bij het registreren de dienst; de hoofdactiviteit volgt daaruit. Diensten en teams beheer je in de app Teams.'),
        h('p', { class: 'stil' }, 'Rapportages bevatten alleen opgetelde gegevens. Aantallen kleiner dan 5 worden niet getoond.'));
    }

    // ---------- Leverkalender ----------
    function tekenKalender() {
      if (!data.leveringen.length) return leeg(inhoud, h('p', { class: 'stil leeg-tekst' }, 'Er staan nog geen leveringen in de kalender.'));
      return leeg(inhoud, h('ul', { class: 'kalender' }, data.leveringen.map((l) => {
        const klaar = !!l.geleverd_op;
        const dagen = l.datum ? dagenTot(l.datum) : null;
        const status = klaar ? 'groen' : dagen !== null && dagen < 0 ? 'rood' : dagen !== null && dagen <= 30 ? 'oranje' : '';
        const vinkje = h('input', { type: 'checkbox', checked: klaar, disabled: !magInrichten, 'aria-label': `Geleverd: ${l.omschrijving}`, onchange: async () => {
          try { data = await api(`/api/leveringen/${l.id}`, { methode: 'PUT', body: { geleverd: vinkje.checked, notitie: l.notitie } }); teken(); }
          catch (err) { vinkje.checked = !vinkje.checked; meldFout(err); }
        } });
        return h('li', { class: klaar ? 'klaar' : '' }, vinkje,
          h('div', { class: 'kalender-datum' }, h('strong', {}, l.datum ? datumNL(l.datum, { jaar: true }) : l.moment), l.datum && l.moment ? h('small', {}, l.moment) : null),
          h('div', { class: 'kalender-tekst' }, h('span', {}, l.omschrijving), l.overleg ? h('small', {}, `Besproken in: ${l.overleg}`) : null),
          h('span', { class: `label ${status}` }, klaar ? `Geleverd ${datumNL(l.geleverd_op)}` : dagen === null ? 'Terugkerend' : dagen < 0 ? `${-dagen} dagen te laat` : dagen === 0 ? 'Vandaag' : `Over ${dagen} dagen`));
      })));
    }

    // ---------- Voortgang (vertellen) ----------
    let periode = { jaar: null, kwartaal: kwartaalVanVandaag() };
    async function tekenVoortgang() {
      const o = data.opdracht;
      periode.jaar ??= o.jaar;
      const code = `${periode.jaar}-${periode.kwartaal}`;
      const eind = { K1: '03-31', K2: '06-30', K3: '09-30', K4: '12-31' }[periode.kwartaal];
      let rapport;
      try {
        ({ rapport } = await api(`/api/rapportage?van=${periode.jaar}-01-01&tot=${periode.jaar}-${eind}&periode=${code}`));
      } catch (err) { return meldFout(err); }
      return leeg(inhoud,
        h('div', { class: 'werkbalk' },
          kies([o.jaar - 1, o.jaar, o.jaar + 1], periode.jaar, { 'aria-label': 'Jaar', onchange: (e) => { periode.jaar = Number(e.target.value); tekenVoortgang(); } }),
          keuzeknoppen(['K1', 'K2', 'K3', 'K4'].map((k) => ({ waarde: k, label: k })), periode.kwartaal, (w) => { periode.kwartaal = w; tekenVoortgang(); }, { label: 'Kwartaal' })),
        h('p', { class: 'stil' }, 'De cijfers komen vanzelf uit de registratie. Hier vul je per kwartaal het verhaal erbij in: de voortgang op de prioriteit, wat opvalt en de stand van de besteding. Dit komt in de voortgangsnotitie in de app Verantwoording.'),
        rapport.map((r) => {
          const prioriteit = h('textarea', { rows: 2, maxlength: 4000 }, r.voortgang.prioriteit);
          const ontwikkelingen = h('textarea', { rows: 3, maxlength: 4000 }, r.voortgang.ontwikkelingen);
          const besteding = h('input', { type: 'number', min: 0, step: 1, value: r.voortgang.besteding ?? '' });
          const verschuiving = h('textarea', { rows: 2, maxlength: 4000 }, r.voortgang.verschuiving);
          return h('form', { class: 'formulier paneel', onsubmit: async (e) => {
            e.preventDefault();
            try {
              await api('/api/voortgang', { methode: 'PUT', body: { hoofdactiviteit_id: r.id, periode: code, prioriteit: prioriteit.value, ontwikkelingen: ontwikkelingen.value, besteding: besteding.value, verschuiving: verschuiving.value } });
              toast(`Voortgang ${r.naam} opgeslagen`);
            } catch (err) { meldFout(err); }
          } },
            h('h3', {}, r.naam),
            r.prioriteit ? h('p', { class: 'stil' }, h('strong', {}, 'Prioriteit: '), r.prioriteit) : null,
            veld('Voortgang op de prioriteit', prioriteit),
            veld('Opvallende ontwikkelingen', ontwikkelingen, `Er zijn ${r.signalen.aantal} signalen gemeld in deze periode; die komen vanzelf in de notitie.`),
            h('div', { class: 'veld-rij' },
              veld(`Besteed t/m ${periode.kwartaal} (euro)`, besteding, r.budget ? `Indicatief budget: ${euro(r.budget)}` : ''),
              veld('Verschuiving van budget of capaciteit, met motivering', verschuiving)),
            knop('Opslaan', null, { soort: 'primair', type: 'submit' }));
        }));
    }

    // ---------- Inrichten ----------
    function tekenInrichten() {
      const o = data.opdracht;
      const naam = h('input', { type: 'text', maxlength: 200, value: o.naam });
      const gever = h('input', { type: 'text', maxlength: 200, value: o.opdrachtgever });
      const jaar = h('input', { type: 'number', min: 2000, max: 2100, value: o.jaar });
      const status = kies([{ waarde: 'concept', label: 'Concept' }, { waarde: 'definitief', label: 'Definitief' }], o.status);
      const pct = h('input', { type: 'number', min: 0, max: 100, value: o.bandbreedte_pct });
      const basis = kies([{ waarde: 'hoofdactiviteit', label: 'Per hoofdactiviteit' }, { waarde: 'totaal', label: 'Van het totaalbedrag' }], o.bandbreedte_basis);
      const lijstVeld = (waarden) => h('textarea', { rows: 6 }, waarden.join('\n'));
      const kernen = lijstVeld(o.kernen);
      const doelgroepen = lijstVeld(o.doelgroepen);
      const partners = lijstVeld(o.partners);
      const signaalsoorten = lijstVeld(o.signaalsoorten);
      const onderwerpen = lijstVeld(o.onderwerpen || []);
      const regels = (t) => t.value.split('\n').map((s) => s.trim()).filter(Boolean);
      const bestand = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': 'Inrichtingsbestand kiezen' });

      const activiteitRij = (a) => {
        const n = h('input', { type: 'text', maxlength: 120, required: true, value: a?.naam || '', placeholder: 'Naam', 'aria-label': 'Naam hoofdactiviteit' });
        const d = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Doel', 'aria-label': 'Doel' }, a?.doel || '');
        const p = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Prioriteit dit jaar', 'aria-label': 'Prioriteit' }, a?.prioriteit || '');
        const b = h('input', { type: 'number', min: 0, step: 1, value: a?.budget || '', placeholder: 'Budget', 'aria-label': 'Indicatief budget' });
        const actief = h('input', { type: 'checkbox', checked: a ? !!a.actief : true });
        return h('form', { class: 'activiteit-rij', onsubmit: async (e) => {
          e.preventDefault();
          try {
            const body = { naam: n.value, doel: d.value, prioriteit: p.value, budget: b.value, actief: actief.checked };
            data = a ? await api(`/api/hoofdactiviteiten/${a.id}`, { methode: 'PUT', body }) : await api('/api/hoofdactiviteiten', { methode: 'POST', body });
            toast('Hoofdactiviteit opgeslagen');
            teken();
          } catch (err) { meldFout(err); }
        } }, n, d, p, b, a ? h('label', { class: 'vink-label' }, actief, 'In gebruik') : h('span', {}), knop(a ? 'Opslaan' : 'Toevoegen', null, { type: 'submit' }));
      };

      return leeg(inhoud,
        h('section', { class: 'paneel' },
          h('h3', {}, 'Laden uit bestand'),
          h('p', { class: 'stil' }, 'Na een nieuwe of gewijzigde beschikking laad je de inrichting in één keer. Bestaande dossiers blijven gekoppeld aan hoofdactiviteiten met dezelfde naam. Het bestand blijft op deze server.'),
          h('div', { class: 'formulier-knoppen' }, bestand,
            knop('Laden', async () => {
              if (!bestand.files[0]) return toast('Kies eerst een bestand.', 'fout');
              try {
                const inhoudBestand = JSON.parse(await bestand.files[0].text());
                if (!(await bevestig('De inrichting van de opdracht, de diensten en de teams worden bijgewerkt vanuit dit bestand. Doorgaan?', { ja: 'Laden' }))) return undefined;
                data = await api('/api/opdracht/import', { methode: 'POST', body: inhoudBestand });
                toast('Inrichting geladen');
                tab = 'overzicht';
                return teken();
              } catch (err) { return meldFout(err instanceof SyntaxError ? new Error('Dit bestand is geen geldig inrichtingsbestand.') : err); }
            }, { soort: 'primair' }),
            knop('Huidige inrichting downloaden', async () => {
              try {
                bewaarBestand(`opdracht-${o.jaar}.json`, JSON.stringify(await api('/api/opdracht/export'), null, 2), 'application/json');
              } catch (err) { meldFout(err); }
            }, { icoon: 'download' }))),
        h('form', { class: 'formulier paneel', onsubmit: async (e) => {
          e.preventDefault();
          try {
            data = await api('/api/opdracht', { methode: 'PUT', body: {
              naam: naam.value, opdrachtgever: gever.value, jaar: jaar.value, status: status.value, bandbreedte_pct: pct.value, bandbreedte_basis: basis.value,
              kernen: regels(kernen), doelgroepen: regels(doelgroepen), partners: regels(partners), signaalsoorten: regels(signaalsoorten),
              onderwerpen: regels(onderwerpen),
            } });
            toast('Opgeslagen');
            teken();
          } catch (err) { meldFout(err); }
        } },
          h('h3', {}, 'Opdracht en keuzelijsten'),
          h('div', { class: 'veld-rij' }, veld('Naam van de opdracht', naam), veld('Opdrachtgever', gever)),
          h('div', { class: 'veld-rij' }, veld('Jaar', jaar), veld('Status', status), veld('Schuifruimte (%)', pct), veld('Schuifruimte geldt', basis)),
          h('div', { class: 'veld-rij' }, veld('Kernen', kernen, 'Eén per regel'), veld('Doelgroepen', doelgroepen, 'Eén per regel'),
            veld('Partners', partners, 'Eén per regel'), veld('Soorten signalen', signaalsoorten, 'Eén per regel'),
            veld('Onderwerpen van vragen', onderwerpen, 'Eén per regel. Medewerkers tikken deze aan bij een aanmelding.')),
          knop('Opslaan', null, { soort: 'primair', type: 'submit' })),
        h('section', { class: 'paneel' }, h('h3', {}, 'Hoofdactiviteiten'),
          data.hoofdactiviteiten.map(activiteitRij), h('h4', {}, 'Nieuwe hoofdactiviteit'), activiteitRij(null)));
    }

    ctx.opLive((g) => { if (g.wat === 'opdracht' && tab !== 'inrichten' && tab !== 'voortgang') laad(); });
    laad();
    return { navigeer(a) { if (a?.tab) { tab = a.tab; teken(); } } };
  },
};
