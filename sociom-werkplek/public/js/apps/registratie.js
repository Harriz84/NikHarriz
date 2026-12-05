// Registratie: dossiers van inwoners en groepen, gespreksverslagen en de afspraken die daarin gemaakt worden.
import {
  RESULTAAT_LABEL, SOORT_LABEL, VERVOLG_LABEL, activiteitNaam, api, bevestig, collegaNaam, datumNL, dagenTot, deadlineTekst, dienstNaam, h, icoon,
  keuzeknoppen, kies, knop, leeg, meldFout, metSuggesties, mijnDiensten, staat, teamNaam, teamsVoorDienst, toast, vandaag, veld, wieKiezer, wieTekst,
} from '../kern.js';

// Concepten van verslagen die nog niet zijn opgeslagen. Ze staan alleen in het geheugen van dit tabblad:
// wie per ongeluk wegklikt is zijn tekst niet kwijt, en er blijft niets achter op de computer.
const concepten = new Map();
const OPBOUW = { individueel: 'Besproken: \n\nWat viel op: \n\nVervolg: ', collectief: 'Wat is er gedaan: \n\nWat viel op: \n\nVervolg: ' };

const STATUS_LABEL = { aangemeld: 'Aangemeld', actief: 'Lopend', afgesloten: 'Afgesloten' };

export default {
  id: 'registratie', titel: 'Registratie', icoon: 'map', kleur: 'blauw', rollen: ['medewerker', 'coordinator'], breedte: 1120, hoogte: 690,
  start(el, ctx, args) {
    const filter = { mijn: true, status: 'open', zoek: '', soort: '', team: '' };
    let gekozen = null;      // id van het geopende dossier
    let wens = null;         // wat de gebruiker wil doen zodra een dossier gekozen is
    let vuil = false;        // staat er niet-opgeslagen tekst in een formulier?
    let huidig = null;       // laatst geladen dossiergegevens

    const zoek = h('input', { type: 'search', placeholder: 'Zoek op naam of kern', 'aria-label': 'Zoek dossier', oninput: () => { filter.zoek = zoek.value; laadLijstVertraagd(); } });
    const lijst = h('ul', { class: 'dossier-lijst' });
    const hint = h('p', { class: 'lijst-hint', hidden: true });
    const detail = h('section', { class: 'detail-paneel' });
    const filters = h('div', { class: 'lijst-filters' });

    function tekenFilters() {
      leeg(filters,
        keuzeknoppen([{ waarde: '1', label: 'Mijn' }, { waarde: '0', label: staat.ik.rol === 'coordinator' ? 'Alle' : 'Team' }], filter.mijn ? '1' : '0',
          (w) => { filter.mijn = w === '1'; tekenFilters(); laadLijst(); }, { label: 'Van wie' }),
        keuzeknoppen([{ waarde: 'open', label: 'Lopend' }, { waarde: 'afgesloten', label: 'Afgesloten' }], filter.status,
          (w) => { filter.status = w; laadLijst(); }, { label: 'Status' }),
        teamKeuze());
    }

    // Wie meer dan één team kan zien, kan de lijst tot één team beperken.
    function teamKeuze() {
      const teams = staat.basis.teams.filter((t) => staat.ik.rol === 'coordinator' || staat.ik.teams.includes(t.id));
      if (filter.mijn || teams.length < 2) { filter.team = ''; return null; }
      return kies(teams.map((t) => ({ waarde: t.id, label: t.naam })), filter.team,
        { leegLabel: staat.ik.rol === 'coordinator' ? 'Alle teams' : 'Al mijn teams', 'aria-label': 'Team', class: 'team-keuze', onchange: (e) => { filter.team = e.target.value; laadLijst(); } });
    }

    leeg(el, h('div', { class: 'tweeluik' },
      h('aside', { class: 'lijst-paneel' },
        h('div', { class: 'lijst-kop' }, zoek, knop('Nieuw', () => nieuwDossier(), { soort: 'primair', icoon: 'plus', titel: 'Nieuwe aanmelding of groep' })),
        filters, hint, lijst),
      detail));

    // ---------- Lijst ----------
    let lijstTimer = null;
    const laadLijstVertraagd = () => { clearTimeout(lijstTimer); lijstTimer = setTimeout(laadLijst, 200); };

    async function laadLijst() {
      const p = new URLSearchParams({ mijn: filter.mijn ? '1' : '0', status: filter.status, zoek: filter.zoek });
      if (filter.soort) p.set('soort', filter.soort);
      if (filter.team && !filter.mijn) p.set('team', filter.team);
      try {
        const { dossiers } = await api(`/api/dossiers?${p}`);
        leeg(lijst, dossiers.length ? dossiers.map((d) => h('li', {},
          h('button', { type: 'button', class: `dossier-rij${d.id === gekozen ? ' actief' : ''}`, onclick: () => kiesDossier(d.id) },
            h('span', { class: `soort-stip ${d.soort}` }, icoon(d.soort === 'collectief' ? 'groep' : 'persoon', 16)),
            h('span', { class: 'dossier-rij-tekst' },
              h('span', { class: 'rij-titel' }, d.naam),
              h('small', {}, [dienstNaam(d.dienst_id) || activiteitNaam(d.hoofdactiviteit_id), d.kern].filter(Boolean).join(' · '))),
            h('span', { class: 'dossier-rij-rechts' },
              d.status === 'aangemeld' ? h('span', { class: 'label oranje' }, 'Wacht') : null,
              d.open_afspraken ? h('span', { class: 'label', title: 'Openstaande afspraken' }, String(d.open_afspraken)) : null))))
          : h('li', { class: 'stil lijst-leeg' }, filter.zoek ? 'Niets gevonden. Probeer een andere zoekterm of kijk bij "Team".' : 'Nog geen dossiers in deze lijst.'));
      } catch (err) { meldFout(err); }
    }

    async function magWeg() {
      if (!vuil) return true;
      const ok = await bevestig('Je hebt tekst die nog niet is opgeslagen. Toch verdergaan?', { ja: 'Verdergaan zonder opslaan', nee: 'Terug naar mijn tekst' });
      if (ok) vuil = false;
      return ok;
    }

    async function kiesDossier(id, actie = null) {
      if (!(await magWeg())) return;
      gekozen = id;
      if (actie) wens = actie;
      hint.hidden = true;
      filter.soort = '';
      await toonDossier(true);
      laadLijst();
    }

    // ---------- Dossier ----------
    async function toonDossier(volledig) {
      if (!gekozen) return;
      let data;
      try {
        data = await api(`/api/dossiers/${gekozen}`);
      } catch (err) {
        if (err.status === 404) { gekozen = null; leegDetail(); } else meldFout(err);
        return;
      }
      huidig = data;
      const d = data.dossier;
      ctx.titel(d.naam);
      if (volledig) {
        api('/api/aanwezig', { methode: 'POST', body: { dossier_id: d.id } }).catch(() => {});
        leeg(detail,
          h('div', { class: 'dossier-kop', id: 'dossier-kop' }),
          h('div', { class: 'kijkers', id: 'dossier-kijkers', hidden: true }),
          h('div', { id: 'dossier-formulier' }),
          h('section', { class: 'dossier-sectie' }, h('h3', {}, 'Afspraken'), h('div', { id: 'dossier-afspraken' })),
          h('section', { class: 'dossier-sectie' }, h('h3', {}, d.soort === 'collectief' ? 'Activiteiten en verslagen' : 'Gesprekken en verslagen'), h('div', { id: 'dossier-tijdlijn' })));
        detail.scrollTop = 0;
      }
      tekenKop(d);
      tekenKijkers();
      tekenAfspraken(data);
      tekenTijdlijn(data);
      if (volledig && wens === 'contact' && d.status !== 'afgesloten') { wens = null; toonContactFormulier(); }
    }

    const vak = (id) => detail.querySelector(`#${id}`);

    function tekenKop(d) {
      const kop = vak('dossier-kop');
      if (!kop) return;
      const afgesloten = d.status === 'afgesloten';
      leeg(kop,
        h('div', { class: 'dossier-titel' },
          h('h2', {}, d.naam),
          h('div', { class: 'labels' },
            h('span', { class: `label ${d.status === 'aangemeld' ? 'oranje' : afgesloten ? 'grijs' : 'groen'}` }, STATUS_LABEL[d.status]),
            h('span', { class: 'label blauw', title: `Telt mee onder: ${activiteitNaam(d.hoofdactiviteit_id)}` }, dienstNaam(d.dienst_id) || activiteitNaam(d.hoofdactiviteit_id)),
            teamNaam(d.team_id) ? h('span', { class: 'label' }, teamNaam(d.team_id)) : null,
            d.kern ? h('span', { class: 'label' }, d.kern) : null,
            d.doelgroep ? h('span', { class: 'label' }, d.doelgroep) : null,
            h('span', { class: 'label' }, `Van: ${collegaNaam(d.eigenaar_id)}`)),
          d.letop ? h('p', { class: 'let-op' }, h('strong', {}, 'Let op: '), d.letop) : null,
          d.vraag ? h('p', { class: 'dossier-vraag' }, d.vraag) : null,
          d.onderwerpen.length || d.meervoudig ? h('div', { class: 'labels onderwerpen' },
            d.onderwerpen.map((o) => h('span', { class: 'label zacht' }, o)),
            d.meervoudig ? h('span', { class: 'label oranje', title: 'Er speelt meer tegelijk' }, 'Meervoudig') : null) : null,
          d.doel ? h('p', { class: 'dossier-extra' }, h('strong', {}, 'Wil bereiken: '), d.doel) : null,
          d.netwerk ? h('p', { class: 'dossier-extra' }, h('strong', {}, 'Betrokken: '), d.netwerk) : null,
          h('p', { class: 'dossier-meta' },
            [`Aangemeld ${datumNL(d.aangemeld_op, { jaar: true })}`, d.verwezen_door ? `via ${d.verwezen_door}` : '',
              d.contact ? `Contact: ${d.contact}` : '', afgesloten ? `Afgesloten ${datumNL(d.afgesloten_op, { jaar: true })}: ${[d.afsluitreden, d.resultaat ? `doel ${RESULTAAT_LABEL[d.resultaat].toLowerCase()}` : '',
                d.vervolg && d.vervolg !== 'onbekend' ? VERVOLG_LABEL[d.vervolg].toLowerCase() : ''].filter(Boolean).join(', ')}` : ''].filter(Boolean).join(' · '))),
        h('div', { class: 'dossier-acties' },
          afgesloten ? knop('Heropenen', heropen) : knop(d.soort === 'collectief' ? 'Activiteit registreren' : 'Gesprek vastleggen', () => toonContactFormulier(), { soort: 'primair', icoon: 'praat' }),
          afgesloten ? null : knop('Afspraak', () => toonAfspraakFormulier(), { icoon: 'vink' }),
          knop('Gegevens', () => toonGegevens(d), { icoon: 'pen' }),
          afgesloten ? null : knop('Afsluiten', () => toonAfsluiten(d))));
    }

    function tekenKijkers() {
      const balk = vak('dossier-kijkers');
      if (!balk) return;
      balk.hidden = !staat.kijkers.length;
      leeg(balk, h('span', { class: 'stip' }), `Ook geopend door ${staat.kijkers.join(', ')}. Wijzigingen zie je direct.`);
    }

    function tekenAfspraken({ afspraken }) {
      const doel = vak('dossier-afspraken');
      if (!doel) return;
      const open = afspraken.filter((a) => a.status === 'open');
      const klaar = afspraken.filter((a) => a.status !== 'open');
      const rij = (a) => {
        const vinkje = h('input', { type: 'checkbox', checked: a.status === 'nagekomen', disabled: a.status === 'vervallen', 'aria-label': `Afgerond: ${a.tekst}`,
          onchange: async () => {
            try { await api(`/api/afspraken/${a.id}`, { methode: 'PUT', body: { status: vinkje.checked ? 'nagekomen' : 'open' } }); }
            catch (err) { vinkje.checked = !vinkje.checked; meldFout(err); }
          } });
        const telaat = a.status === 'open' && a.deadline && dagenTot(a.deadline) < 0;
        return h('li', { class: `${a.status !== 'open' ? 'klaar' : ''}${telaat ? ' telaat' : ''}` }, vinkje,
          h('div', { class: 'afspraak-tekst' }, h('span', {}, a.tekst), h('small', {}, wieTekst(a))),
          h('span', { class: `datum-label${telaat ? ' telaat' : ''}` }, a.status === 'vervallen' ? 'vervallen' : deadlineTekst(a.deadline)));
      };
      leeg(doel,
        open.length ? h('ul', { class: 'afspraak-lijst' }, open.map(rij)) : h('p', { class: 'stil' }, 'Geen openstaande afspraken.'),
        klaar.length ? h('details', { class: 'inklap' }, h('summary', {}, `Afgerond (${klaar.length})`), h('ul', { class: 'afspraak-lijst' }, klaar.map(rij))) : null);
    }

    function tekenTijdlijn({ dossier, contacten, afspraken }) {
      const doel = vak('dossier-tijdlijn');
      if (!doel) return;
      leeg(doel, contacten.length ? h('ol', { class: 'tijdlijn' }, contacten.map((c) => {
        const bij = afspraken.filter((a) => a.contact_id === c.id);
        const magWijzigen = c.auteur_id === staat.ik.id || staat.ik.rol === 'coordinator';
        return h('li', { class: 'tijdlijn-item' },
          h('div', { class: 'tijdlijn-kop' },
            h('strong', {}, datumNL(c.datum, { jaar: true })),
            h('span', { class: 'label' }, SOORT_LABEL[c.soort] || c.soort),
            c.duur_min ? h('span', { class: 'stil' }, `${c.duur_min} min`) : null,
            dossier.soort === 'collectief' ? h('span', { class: 'stil' }, `${c.deelnemers} deelnemers${c.kern ? ` · ${c.kern}` : ''}`) : null,
            h('span', { class: 'stil tijdlijn-auteur' }, collegaNaam(c.auteur_id)),
            magWijzigen && dossier.status !== 'afgesloten' ? h('button', { type: 'button', class: 'link', onclick: () => toonContactFormulier(c) }, 'Wijzigen') : null),
          c.verslag ? h('p', { class: 'verslag' }, c.verslag) : h('p', { class: 'stil' }, 'Geen verslag.'),
          c.doorverwezen_naar ? h('p', { class: 'stil' }, `Doorverwezen naar ${c.doorverwezen_naar}`) : null,
          bij.length ? h('p', { class: 'stil' }, `${bij.length} ${bij.length === 1 ? 'afspraak' : 'afspraken'} gemaakt`) : null);
      })) : h('p', { class: 'stil' }, dossier.soort === 'collectief' ? 'Nog niets geregistreerd.' : 'Nog geen contact geweest. Leg het eerste gesprek vast; de wachttijd wordt dan automatisch berekend.'));
    }

    function zetFormulier(...inhoud) {
      const doel = vak('dossier-formulier');
      if (!doel) return;
      leeg(doel, inhoud);
      if (inhoud.length) doel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function sluitFormulier() { vuil = false; zetFormulier(); }

    // ---------- Gesprek of activiteit vastleggen ----------
    function afspraakRij(afspraak, bijVerwijder, metInwoner) {
      const tekst = h('input', { type: 'text', placeholder: 'Wat spreken jullie af?', maxlength: 1000, value: afspraak?.tekst || '', 'aria-label': 'Afspraak' });
      const wie = wieKiezer(afspraak || {}, { metInwoner });
      const wanneer = h('input', { type: 'date', value: afspraak?.deadline || '', 'aria-label': 'Wanneer' });
      const rij = h('div', { class: 'afspraak-rij' }, tekst, wie.el, wanneer,
        h('button', { type: 'button', class: 'icoon-knop', title: 'Afspraak weghalen', 'aria-label': 'Afspraak weghalen', onclick: () => { rij.remove(); bijVerwijder?.(); } }, icoon('sluit', 16)));
      rij.lees = () => (tekst.value.trim() ? { tekst: tekst.value, ...wie.waarde(), deadline: wanneer.value || null } : null);
      rij.focus = () => tekst.focus();
      return rij;
    }

    function toonContactFormulier(bestaand = null) {
      const d = huidig.dossier;
      const collectief = d.soort === 'collectief';
      const soorten = [...(collectief ? staat.basis.soorten.collectief : staat.basis.soorten.individueel), collectief ? 'netwerkoverleg' : 'casusoverleg'];
      let soort = bestaand?.soort || soorten[0];
      const datum = h('input', { type: 'date', value: bestaand?.datum || vandaag(), max: vandaag(), required: true });
      const duur = h('input', { type: 'number', min: 0, max: 1440, step: 5, value: bestaand?.duur_min ?? '', placeholder: 'min' });
      const deelnemers = h('input', { type: 'number', min: 0, max: 100000, value: bestaand?.deelnemers ?? '', required: collectief });
      const kern = kies(staat.basis.opdracht.kernen, bestaand?.kern || d.kern, { leegLabel: 'Kies kern' });
      const conceptSleutel = `${d.id}:${bestaand?.id || 'nieuw'}`;
      const concept = concepten.get(conceptSleutel);
      const verslag = h('textarea', { rows: 7, maxlength: 20000, placeholder: collectief ? 'Wat is er gedaan? Wat viel op?' : 'Wat is besproken? Wat viel op? Hoe gaat het met de vraag?',
        oninput: () => { vuil = true; if (verslag.value.trim()) concepten.set(conceptSleutel, verslag.value); else concepten.delete(conceptSleutel); } },
      concept ?? bestaand?.verslag ?? '');
      const conceptMelding = concept ? h('p', { class: 'concept-melding' }, 'Je tekst van zojuist is teruggezet. ',
        h('button', { type: 'button', class: 'link', onclick: () => { concepten.delete(conceptSleutel); verslag.value = bestaand?.verslag || ''; conceptMelding.remove(); vuil = false; verslag.focus(); } }, 'Weggooien')) : null;
      if (concept) vuil = true;
      const opbouwKnop = h('button', { type: 'button', class: 'link met-icoon', title: 'Zet kopjes in het verslag om onder te schrijven',
        onclick: () => {
          // Wat er al staat, komt onder het eerste kopje; de cursor staat daarna klaar om verder te schrijven.
          const al = verslag.value.trim();
          const [eerste, ...rest] = OPBOUW[d.soort].split('\n\n');
          verslag.value = [eerste + al, ...rest].join('\n\n');
          verslag.dispatchEvent(new Event('input'));
          verslag.focus();
          const plek = (eerste + al).length;
          verslag.setSelectionRange(plek, plek);
        } }, icoon('plus', 16), 'Opbouw invoegen');
      const verwezen = metSuggesties(staat.basis.opdracht.partners, { placeholder: 'Alleen invullen bij doorverwijzing', maxlength: 120, value: bestaand?.doorverwezen_naar || '' });
      const afsprakenVak = h('div', { class: 'afspraak-rijen' });
      const voegAfspraakToe = () => { const rij = afspraakRij(null, null, !collectief); afsprakenVak.append(rij); rij.focus(); vuil = true; };
      const opslaan = knop(bestaand ? 'Wijziging opslaan' : 'Opslaan', null, { soort: 'primair', type: 'submit' });

      const formulier = h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        opslaan.disabled = true;
        const body = {
          datum: datum.value, soort, duur_min: duur.value, deelnemers: deelnemers.value, kern: kern.value,
          verslag: verslag.value, doorverwezen_naar: verwezen.querySelector('input').value,
          afspraken: [...afsprakenVak.children].map((rij) => rij.lees()).filter(Boolean),
        };
        try {
          if (bestaand) await api(`/api/contacten/${bestaand.id}`, { methode: 'PUT', body: { ...body, versie: bestaand.versie } });
          else await api(`/api/dossiers/${d.id}/contacten`, { methode: 'POST', body });
          concepten.delete(conceptSleutel);
          toast(bestaand ? 'Wijziging opgeslagen' : `Vastgelegd${body.afspraken.length ? ` met ${body.afspraken.length} ${body.afspraken.length === 1 ? 'afspraak' : 'afspraken'}` : ''}`);
          sluitFormulier();
          await toonDossier(false);
        } catch (err) {
          meldFout(err);
          if (err.code === 'versie') { sluitFormulier(); await toonDossier(false); }
        } finally { opslaan.disabled = false; }
      }, onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) formulier.requestSubmit(); } },
        h('h3', {}, bestaand ? 'Verslag wijzigen' : collectief ? 'Activiteit registreren' : 'Gesprek vastleggen'),
        h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Soort contact'),
          keuzeknoppen(soorten.map((s) => ({ waarde: s, label: SOORT_LABEL[s] })), soort, (w) => { soort = w; }, { label: 'Soort contact' })),
        h('div', { class: 'veld-rij' }, veld('Datum', datum), veld('Duur', duur),
          collectief ? veld('Aantal deelnemers', deelnemers) : null, collectief ? veld('Kern', kern) : null),
        conceptMelding,
        h('div', { class: 'veld' }, h('span', { class: 'veld-label veld-label-rij' }, 'Verslag', opbouwKnop), verslag,
          h('small', { class: 'veld-hint' }, 'Schrijf feitelijk en zo dat de inwoner het mag lezen. Geen gegevens over anderen dan nodig. Je tekst blijft staan als je even wegklikt.')),
        bestaand ? null : h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Afspraken uit dit gesprek'), afsprakenVak,
          h('button', { type: 'button', class: 'link met-icoon', onclick: voegAfspraakToe }, icoon('plus', 16), 'Afspraak toevoegen')),
        veld('Doorverwezen naar', verwezen),
        h('div', { class: 'formulier-knoppen' }, opslaan, knop('Annuleren', async () => { if (await magWeg()) { concepten.delete(conceptSleutel); sluitFormulier(); } }),
          h('span', { class: 'stil toets-hint' }, 'Ctrl + Enter slaat op')));
      zetFormulier(formulier);
      verslag.focus();
    }

    function toonAfspraakFormulier() {
      const d = huidig.dossier;
      const rij = afspraakRij(null, null, d.soort === 'individueel');
      rij.querySelector('.icoon-knop').remove();
      const formulier = h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        const a = rij.lees();
        if (!a) return rij.focus();
        try {
          await api('/api/afspraken', { methode: 'POST', body: { ...a, dossier_id: d.id } });
          toast('Afspraak vastgelegd');
          sluitFormulier();
          await toonDossier(false);
        } catch (err) { meldFout(err); }
      } }, h('h3', {}, 'Afspraak vastleggen'), rij,
        h('div', { class: 'formulier-knoppen' }, knop('Opslaan', null, { soort: 'primair', type: 'submit' }), knop('Annuleren', sluitFormulier)));
      zetFormulier(formulier);
      rij.focus();
    }

    // ---------- Nieuw dossier / gegevens wijzigen ----------
    function gegevensFormulier(d) {
      const nieuw = !d;
      const o = staat.basis.opdracht;
      let soort = d?.soort || (wens === 'contact-collectief' || filter.soort === 'collectief' ? 'collectief' : 'individueel');
      const diensten = mijnDiensten();
      const naam = h('input', { type: 'text', maxlength: 200, required: true, value: d?.naam || '', oninput: () => { vuil = true; } });
      // De medewerker kiest de dienst. Onder welke hoofdactiviteit dat meetelt en bij welk team het hoort, volgt daaruit.
      const dienst = kies(diensten.map((a) => ({ waarde: a.id, label: a.naam })), d?.dienst_id ?? (diensten.length === 1 ? diensten[0].id : ''),
        { leegLabel: diensten.length === 1 ? null : 'Kies…', required: true });
      if (d?.dienst_id && !diensten.some((a) => a.id === d.dienst_id)) dienst.append(h('option', { value: d.dienst_id, selected: true }, dienstNaam(d.dienst_id) || 'Huidige dienst'));
      const dienstHint = h('small', { class: 'veld-hint' });
      const team = h('select', { 'aria-label': 'Team' });
      const teamVeld = veld('Team', team);
      const pasDienstToe = () => {
        const gekozenDienst = staat.basis.diensten.find((a) => a.id === Number(dienst.value));
        dienstHint.textContent = gekozenDienst ? `Telt mee onder ${activiteitNaam(gekozenDienst.hoofdactiviteit_id)}.` : '';
        const teams = teamsVoorDienst(dienst.value);
        const huidig = d && Number(dienst.value) === d.dienst_id ? d.team_id : teams[0]?.id;
        leeg(team, teams.map((t) => h('option', { value: t.id, selected: t.id === huidig }, t.naam)));
        teamVeld.hidden = teams.length < 2;   // één team: geen keuze nodig
      };
      dienst.addEventListener('change', pasDienstToe);
      pasDienstToe();
      const kern = kies(o.kernen, d?.kern || '', { leegLabel: 'Kies kern' });
      const doelgroep = kies(o.doelgroepen, d?.doelgroep || '', { leegLabel: 'Kies doelgroep' });
      const verwezen = metSuggesties(['Zelf gemeld', 'Familie of bekenden', ...o.partners], { placeholder: 'Bijv. huisarts, wijkteam, zelf gemeld', maxlength: 120, value: d?.verwezen_door || '' });
      const aangemeld = h('input', { type: 'date', value: d?.aangemeld_op || vandaag(), max: vandaag() });
      const vraag = h('textarea', { rows: 3, maxlength: 4000, oninput: () => { vuil = true; } }, d?.vraag || '');
      // Waar gaat de vraag over? Aantikken is genoeg; dit maakt trends in vragen telbaar zonder extra schrijfwerk.
      const gekozenOnderwerpen = new Set(d?.onderwerpen || []);
      const alleOnderwerpen = [...new Set([...(o.onderwerpen || []), ...gekozenOnderwerpen])];
      const onderwerpKnop = (naamOnderwerp) => {
        const knopje = h('button', { type: 'button', class: `kies-chip${gekozenOnderwerpen.has(naamOnderwerp) ? ' aan' : ''}`, 'aria-pressed': String(gekozenOnderwerpen.has(naamOnderwerp)),
          onclick: () => {
            if (gekozenOnderwerpen.has(naamOnderwerp)) gekozenOnderwerpen.delete(naamOnderwerp); else gekozenOnderwerpen.add(naamOnderwerp);
            knopje.classList.toggle('aan', gekozenOnderwerpen.has(naamOnderwerp));
            knopje.setAttribute('aria-pressed', String(gekozenOnderwerpen.has(naamOnderwerp)));
            if (gekozenOnderwerpen.size > 1 && !meervoudigAangeraakt) meervoudig.checked = true;
          } }, naamOnderwerp);
        return knopje;
      };
      let meervoudigAangeraakt = !!d;
      const meervoudig = h('input', { type: 'checkbox', checked: !!d?.meervoudig, onchange: () => { meervoudigAangeraakt = true; } });
      const onderwerpVeld = alleOnderwerpen.length ? h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Waar gaat de vraag over?'),
        h('div', { class: 'kies-chips' }, alleOnderwerpen.map(onderwerpKnop)),
        h('label', { class: 'vink-label' }, meervoudig, 'Er speelt meer tegelijk (meervoudige vraag)')) : null;
      const doel = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'In de woorden van de inwoner', oninput: () => { vuil = true; } }, d?.doel || '');
      const netwerk = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Bijv. dochter helpt met post, huisarts weet ervan', oninput: () => { vuil = true; } }, d?.netwerk || '');
      const letop = h('input', { type: 'text', maxlength: 300, value: d?.letop || '', placeholder: 'Bijv. bel eerst, hond in huis, slechthorend' });
      const meer = h('details', { class: 'inklap', open: !!(d && (d.doel || d.netwerk || d.letop)) },
        h('summary', {}, 'Doel, betrokkenen en geheugensteun (optioneel)'),
        veld('Wat wil de inwoner bereiken?', doel, 'Bij afsluiten vraagt het systeem of dit is gelukt.'),
        veld('Wie zijn er betrokken?', netwerk, 'Familie, buren, huisarts of andere hulp. Alleen wat nodig is.'),
        veld('Let op', letop, 'Staat bovenaan het dossier, voor jou en je teamgenoten.'));
      const geboortejaar = h('input', { type: 'number', min: 1900, max: new Date().getFullYear(), value: d?.geboortejaar ?? '', placeholder: 'jjjj' });
      const contact = h('input', { type: 'text', maxlength: 300, value: d?.contact || '', placeholder: 'Telefoon of e-mail' });
      const eigenaar = d ? kies(staat.basis.collegas.map((c) => ({ waarde: c.id, label: c.naam })), d.eigenaar_id) : null;
      const naamLabel = h('span', { class: 'veld-label' });
      const alleenPersoon = h('div', { class: 'veld-rij' }, veld('Geboortejaar', geboortejaar), veld('Contactgegevens', contact));
      const persoonVelden = h('div', { class: 'veld-rij' }, veld('Aangemeld op', aangemeld, 'Telt voor de wachttijd.'), veld('Verwezen door', verwezen));
      const pasSoortToe = () => {
        naamLabel.textContent = soort === 'collectief' ? 'Naam van de groep, activiteit of organisatie' : 'Naam inwoner';
        alleenPersoon.hidden = soort === 'collectief';
        persoonVelden.hidden = soort === 'collectief';
        if (onderwerpVeld) onderwerpVeld.hidden = soort === 'collectief';
        meer.hidden = soort === 'collectief';
      };
      pasSoortToe();
      const opslaan = knop(nieuw ? 'Aanmaken' : 'Opslaan', null, { soort: 'primair', type: 'submit' });

      return h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        opslaan.disabled = true;
        const body = {
          soort, naam: naam.value, dienst_id: dienst.value, team_id: teamVeld.hidden ? null : team.value, kern: kern.value, doelgroep: doelgroep.value,
          verwezen_door: verwezen.querySelector('input').value, aangemeld_op: aangemeld.value, vraag: vraag.value,
          geboortejaar: geboortejaar.value, contact: contact.value,
          onderwerpen: [...gekozenOnderwerpen], meervoudig: meervoudig.checked, doel: doel.value, netwerk: netwerk.value, letop: letop.value,
        };
        try {
          if (nieuw) {
            const { dossier } = await api('/api/dossiers', { methode: 'POST', body });
            vuil = false;
            toast(soort === 'collectief' ? 'Groep aangemaakt' : 'Aanmelding vastgelegd');
            gekozen = dossier.id;
            if (wens && wens.startsWith('contact')) wens = 'contact';
            await toonDossier(true);
            laadLijst();
          } else {
            await api(`/api/dossiers/${d.id}`, { methode: 'PUT', body: { ...body, versie: d.versie, eigenaar_id: eigenaar.value } });
            toast('Gegevens opgeslagen');
            sluitFormulier();
            await toonDossier(false);
            laadLijst();
          }
        } catch (err) {
          meldFout(err);
          if (err.code === 'versie') { sluitFormulier(); await toonDossier(false); }
        } finally { opslaan.disabled = false; }
      } },
        h('h3', {}, nieuw ? 'Nieuw dossier' : 'Gegevens wijzigen'),
        nieuw ? h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Voor wie registreer je?'),
          keuzeknoppen([{ waarde: 'individueel', label: 'Een inwoner' }, { waarde: 'collectief', label: 'Een groep, activiteit of organisatie' }], soort, (w) => { soort = w; pasSoortToe(); })) : null,
        h('label', { class: 'veld' }, naamLabel, naam),
        diensten.length ? null : h('p', { class: 'waarschuwing' }, 'Je zit nog niet in een team met diensten. Vraag de coördinator je aan een team toe te voegen (app Teams).'),
        h('div', { class: 'veld-rij' }, h('label', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Dienst'), dienst, dienstHint), teamVeld, veld('Kern', kern), veld('Doelgroep', doelgroep)),
        persoonVelden,
        veld(soort === 'collectief' ? 'Doel of korte omschrijving' : 'Vraag van de inwoner', vraag),
        onderwerpVeld,
        alleenPersoon,
        meer,
        eigenaar ? veld('Dossier van', eigenaar, 'Draag het dossier over aan een collega.') : null,
        h('p', { class: 'stil' }, 'Leg alleen vast wat nodig is voor de ondersteuning. Geen BSN.'),
        h('div', { class: 'formulier-knoppen' }, opslaan, knop('Annuleren', async () => { if (!(await magWeg())) return; if (nieuw) leegDetail(); else sluitFormulier(); })));
    }

    async function nieuwDossier() {
      if (!(await magWeg())) return;
      gekozen = null;
      huidig = null;
      ctx.titel('');
      api('/api/aanwezig', { methode: 'POST', body: { dossier_id: null } }).catch(() => {});
      leeg(detail, gegevensFormulier(null));
      detail.querySelector('input[type=text]')?.focus();
      laadLijst();
    }

    const toonGegevens = (d) => zetFormulier(gegevensFormulier(d));

    function toonAfsluiten(d) {
      const persoon = d.soort === 'individueel';
      const reden = kies(persoon ? ['Ondersteuning afgerond', 'Overgedragen aan partner', 'Inwoner is gestopt', 'Geen contact meer', 'Verhuisd of overleden', 'Anders']
        : ['Activiteit afgerond', 'Zelfstandig verder', 'Te weinig deelnemers', 'Anders'], '', { leegLabel: 'Kies reden', required: true });
      let score = '';
      let resultaat = '';
      let vervolg = '';
      const ervaring = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Wat zei de inwoner over de ondersteuning? Zonder naam of herkenbare details.' });
      const open = huidig.afspraken.filter((a) => a.status === 'open').length;
      zetFormulier(h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        try {
          await api(`/api/dossiers/${d.id}/afsluiten`, { methode: 'POST', body: { reden: reden.value, score, ervaring: ervaring.value, resultaat, vervolg } });
          toast('Dossier afgesloten');
          sluitFormulier();
          await toonDossier(false);
          laadLijst();
        } catch (err) { meldFout(err); }
      } },
        h('h3', {}, 'Dossier afsluiten'),
        open ? h('p', { class: 'waarschuwing' }, `Er ${open === 1 ? 'staat nog 1 afspraak' : `staan nog ${open} afspraken`} open.`) : null,
        veld('Reden', reden),
        persoon ? h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, d.doel ? `Is dit bereikt: "${d.doel}"?` : 'Is bereikt wat de inwoner wilde?'),
          keuzeknoppen(Object.entries(RESULTAAT_LABEL).map(([waarde, label]) => ({ waarde, label })), '', (w) => { resultaat = w; }, { label: 'Resultaat' })) : null,
        persoon ? h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Hoe gaat de inwoner verder?'),
          keuzeknoppen(Object.entries(VERVOLG_LABEL).map(([waarde, label]) => ({ waarde, label })), '', (w) => { vervolg = w; }, { label: 'Vervolg' })) : null,
        d.soort === 'individueel' ? h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Hoe heeft de inwoner de ondersteuning ervaren? (optioneel)'),
          keuzeknoppen([1, 2, 3, 4, 5].map((n) => ({ waarde: n, label: String(n) })), '', (w) => { score = w; }, { label: 'Score van 1 tot 5' }),
          h('small', { class: 'veld-hint' }, '1 = slecht, 5 = heel goed. Wordt los van het dossier bewaard en alleen als gemiddelde gerapporteerd.')) : null,
        d.soort === 'individueel' ? veld('Toelichting (optioneel)', ervaring) : null,
        h('div', { class: 'formulier-knoppen' }, knop('Afsluiten', null, { soort: 'primair', type: 'submit' }), knop('Annuleren', sluitFormulier))));
    }

    async function heropen() {
      try {
        await api(`/api/dossiers/${gekozen}/heropenen`, { methode: 'POST' });
        toast('Dossier heropend');
        await toonDossier(false);
        laadLijst();
      } catch (err) { meldFout(err); }
    }

    function leegDetail() {
      ctx.titel('');
      leeg(detail, h('div', { class: 'leeg-staat' }, icoon('map', 44),
        h('h3', {}, 'Kies een dossier'),
        h('p', {}, 'Zoek links op naam, of begin een nieuwe aanmelding.'),
        knop('Nieuwe aanmelding of groep', () => nieuwDossier(), { soort: 'primair', icoon: 'plus' })));
    }

    // ---------- Opdrachten van buitenaf (snelknoppen, klikken op een afspraak) ----------
    async function navigeer(a = {}) {
      if (a.dossier) return kiesDossier(a.dossier, a.actie || null);
      if (a.actie === 'nieuw') return nieuwDossier();
      if (a.team) {   // vanuit de app Teams: de dossiers van één team
        if (!(await magWeg())) return undefined;
        filter.mijn = false;
        filter.team = String(a.team);
        filter.status = 'open';
        tekenFilters();
        return laadLijst();
      }
      if (a.actie === 'contact') {
        if (!(await magWeg())) return undefined;
        filter.soort = a.soort || '';
        filter.mijn = true;
        wens = a.soort === 'collectief' ? 'contact-collectief' : 'contact';
        tekenFilters();
        hint.hidden = false;
        hint.textContent = a.soort === 'collectief'
          ? 'Kies de groep of activiteit, of maak een nieuwe aan met "Nieuw".'
          : 'Kies de inwoner met wie je sprak, of maak een nieuwe aanmelding met "Nieuw".';
        gekozen = null;
        leegDetail();
        laadLijst();
        zoek.focus();
      }
      return undefined;
    }

    // ---------- Live ----------
    let liveTimer = null;
    ctx.opLive((g) => {
      if (!['dossier', 'contact', 'afspraak', 'opdracht', 'organisatie'].includes(g.wat)) return;
      clearTimeout(liveTimer);
      liveTimer = setTimeout(() => {
        laadLijst();
        if (gekozen && g.dossier_id === gekozen) toonDossier(false);
      }, 200);
    });
    ctx.opAanwezig(tekenKijkers);

    tekenFilters();
    leegDetail();
    if (args) navigeer(args); else laadLijst();
    return {
      navigeer,
      magSluiten: magWeg,
      sluit() { api('/api/aanwezig', { methode: 'POST', body: { dossier_id: null } }).catch(() => {}); },
    };
  },
};
