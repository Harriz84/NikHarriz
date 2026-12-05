// Portal: het startscherm. Wat moet ik vandaag doen, wie wacht er, wat gebeurt er nu?
import { activiteitNaam, api, bevestig, datumNL, deadlineTekst, dagenTot, dienstNaam, h, icoon, knop, leeg, meldFout, staat, tijdNL, toast, veld } from '../kern.js';

function groet() {
  const uur = new Date().getHours();
  const dagdeel = uur < 6 ? 'Goedenacht' : uur < 12 ? 'Goedemorgen' : uur < 18 ? 'Goedemiddag' : 'Goedenavond';
  return `${dagdeel}, ${staat.ik.naam.split(' ')[0]}`;
}

export default {
  id: 'portal', titel: 'Portal', icoon: 'huis', kleur: 'blauw', breedte: 1040, hoogte: 660,
  start(el, ctx) {
    const registreert = staat.ik.rol !== 'beheerder';
    const afsprakenVak = h('div', { class: 'kaart-inhoud' });
    const wachtVak = h('div', { class: 'kaart-inhoud' });
    const recentVak = h('div', { class: 'kaart-inhoud' });
    const stilVak = h('div', { class: 'kaart-inhoud' });
    const stilTitel = h('h3', {}, 'Lang geen contact gehad');
    const stilKaart = h('section', { class: 'kaart', hidden: true }, stilTitel, stilVak);
    const mijnVak = h('div', { class: 'mijn-week', hidden: true });
    const berichtenVak = h('div', { class: 'kaart-inhoud' });
    const feedVak = h('ul', { class: 'feed' });
    const onlineVak = h('div', { class: 'online-rij' });
    const leverVak = h('div', { class: 'kaart-inhoud' });
    const leverKaart = h('section', { class: 'kaart', hidden: true }, h('h3', {}, 'Eerstvolgende leveringen aan de gemeente'), leverVak);

    const snel = registreert ? h('div', { class: 'snelknoppen' },
      h('button', { type: 'button', class: 'snelknop', onclick: () => ctx.open('registratie', { actie: 'contact', soort: 'individueel' }) }, icoon('praat', 22), h('span', {}, 'Gesprek vastleggen')),
      h('button', { type: 'button', class: 'snelknop', onclick: () => ctx.open('registratie', { actie: 'contact', soort: 'collectief' }) }, icoon('groep', 22), h('span', {}, 'Activiteit registreren')),
      h('button', { type: 'button', class: 'snelknop', onclick: () => ctx.open('registratie', { actie: 'nieuw' }) }, icoon('plus', 22), h('span', {}, 'Nieuwe aanmelding')),
      h('button', { type: 'button', class: 'snelknop', onclick: () => ctx.open('signalen') }, icoon('signaal', 22), h('span', {}, 'Signaal melden'))) : null;

    leeg(el, h('div', { class: 'portal' },
      h('header', { class: 'portal-kop' },
        h('div', {}, h('h1', {}, groet()), h('p', { class: 'payoff' }, 'Altijd in de buurt')),
        h('div', { class: 'cirkels', 'aria-hidden': 'true' }, h('span', { class: 'cirkel ring' }), h('span', { class: 'cirkel stippel' }), h('span', { class: 'cirkel vol' }))),
      snel,
      mijnVak,
      h('div', { class: 'portal-raster' },
        h('div', { class: 'portal-kolom' },
          registreert ? h('section', { class: 'kaart' }, h('h3', {}, 'Mijn afspraken'), afsprakenVak) : null,
          registreert ? h('section', { class: 'kaart' }, h('h3', {}, 'Wacht op eerste contact'), wachtVak) : null,
          stilKaart,
          registreert ? h('section', { class: 'kaart' }, h('h3', {}, 'Verder waar ik was'), recentVak) : null,
          leverKaart),
        h('div', { class: 'portal-kolom' },
          h('section', { class: 'kaart' }, h('h3', {}, 'Mededelingen'), berichtenVak),
          h('section', { class: 'kaart' }, h('h3', {}, 'Nu online'), onlineVak),
          h('section', { class: 'kaart' }, h('h3', {}, 'Wat gebeurt er nu'), feedVak)))));

    function tekenOnline() {
      leeg(onlineVak, staat.online.length
        ? staat.online.map((o) => h('span', { class: 'persoon-chip' }, h('span', { class: 'stip' }), o.id === staat.ik.id ? 'Jij' : o.naam))
        : h('p', { class: 'stil' }, 'Verbinding maken…'));
    }

    async function afvinken(a, vak) {
      vak.disabled = true;
      try {
        await api(`/api/afspraken/${a.id}`, { methode: 'PUT', body: { status: 'nagekomen' } });
        toast('Afspraak afgerond');
      } catch (err) { vak.checked = false; vak.disabled = false; meldFout(err); }
    }

    function tekenBerichtFormulier() {
      const titel = h('input', { type: 'text', maxlength: 120, required: true });
      const tekst = h('textarea', { rows: 3, maxlength: 2000, required: true });
      return h('details', { class: 'inklap' }, h('summary', {}, 'Mededeling plaatsen'),
        h('form', { class: 'formulier', onsubmit: async (e) => {
          e.preventDefault();
          try {
            await api('/api/berichten', { methode: 'POST', body: { titel: titel.value, tekst: tekst.value } });
            titel.value = ''; tekst.value = '';
            e.target.closest('details').open = false;
          } catch (err) { meldFout(err); }
        } }, veld('Titel', titel), veld('Tekst', tekst), knop('Plaatsen', null, { soort: 'primair', type: 'submit' })));
    }

    let bezig = false;
    async function laad() {
      if (bezig) return;
      bezig = true;
      try {
        const d = await api('/api/start');
        leeg(afsprakenVak, d.afspraken.length ? h('ul', { class: 'afspraak-lijst' }, d.afspraken.slice(0, 8).map((a) => {
          const vak = h('input', { type: 'checkbox', 'aria-label': `Afronden: ${a.tekst}`, onchange: () => afvinken(a, vak) });
          const telaat = a.deadline && dagenTot(a.deadline) < 0;
          return h('li', { class: telaat ? 'telaat' : '' }, vak,
            h('div', { class: 'afspraak-tekst' }, h('span', {}, a.tekst),
              h('small', {}, a.dossier_id
                ? h('button', { type: 'button', class: 'link', onclick: () => ctx.open('registratie', { dossier: a.dossier_id }) }, a.dossier_naam || 'Dossier')
                : 'Losse afspraak')),
            h('span', { class: `datum-label${telaat ? ' telaat' : ''}` }, deadlineTekst(a.deadline)));
        })) : h('p', { class: 'stil' }, 'Geen openstaande afspraken. Mooi zo.'),
        d.afspraken.length > 8 ? h('button', { type: 'button', class: 'link', onclick: () => ctx.open('afspraken') }, `Alle ${d.afspraken.length} afspraken bekijken`) : null);

        leeg(wachtVak, d.wachtend.length ? h('ul', { class: 'rij-lijst' }, d.wachtend.slice(0, 6).map((w) => h('li', {},
          h('button', { type: 'button', class: 'rij-knop', onclick: () => ctx.open('registratie', { dossier: w.id, actie: 'contact' }) },
            h('span', { class: 'rij-titel' }, w.naam), h('small', {}, [dienstNaam(w.dienst_id) || activiteitNaam(w.hoofdactiviteit_id), w.kern].filter(Boolean).join(' · ')),
            h('span', { class: `datum-label${w.dagen > 7 ? ' telaat' : ''}` }, w.dagen === 0 ? 'vandaag aangemeld' : `${w.dagen} ${w.dagen === 1 ? 'dag' : 'dagen'}`)))))
          : h('p', { class: 'stil' }, 'Niemand wacht op een eerste contact.'));

        // Mijn week in vier getallen: aantikken brengt je naar de plek waar je er iets mee doet.
        mijnVak.hidden = !d.mijn;
        if (d.mijn) {
          const tegel = (getal, label, bijKlik, soort = '') => h('button', { type: 'button', class: `week-tegel ${soort}`.trim(), onclick: bijKlik },
            h('strong', {}, String(getal)), h('span', {}, label));
          leeg(mijnVak,
            tegel(d.mijn.lopend, d.mijn.lopend === 1 ? 'lopend dossier' : 'lopende dossiers', () => ctx.open('registratie')),
            tegel(d.mijn.contactenWeek, d.mijn.contactenWeek === 1 ? 'contact deze week vastgelegd' : 'contacten deze week vastgelegd', () => ctx.open('registratie')),
            tegel(d.mijn.afsprakenOpen, d.mijn.afsprakenOpen === 1 ? 'open afspraak' : 'open afspraken', () => ctx.open('afspraken')),
            tegel(d.mijn.afsprakenTeLaat, d.mijn.afsprakenTeLaat === 1 ? 'afspraak te laat' : 'afspraken te laat', () => ctx.open('afspraken'), d.mijn.afsprakenTeLaat ? 'let-op' : 'rustig'));
        }

        stilKaart.hidden = !d.stil.length;
        stilTitel.textContent = `Meer dan ${Math.round(d.stilNaDagen / 7)} weken geen contact`;
        leeg(stilVak, h('ul', { class: 'rij-lijst' }, d.stil.slice(0, 6).map((s) => h('li', {},
          h('button', { type: 'button', class: 'rij-knop', onclick: () => ctx.open('registratie', { dossier: s.id }) },
            h('span', { class: 'rij-titel' }, s.naam), h('small', {}, [dienstNaam(s.dienst_id) || activiteitNaam(s.hoofdactiviteit_id), s.kern].filter(Boolean).join(' · ')),
            h('span', { class: 'datum-label' }, s.laatste ? `${Math.round(s.dagen / 7)} weken geleden` : 'nog geen contact'))))),
        d.stil.length > 6 ? h('p', { class: 'stil' }, `En nog ${d.stil.length - 6} andere.`) : null,
        h('p', { class: 'stil' }, 'Even bellen, of afsluiten als het klaar is.'));

        leeg(recentVak, d.recent.length ? h('ul', { class: 'rij-lijst' }, d.recent.map((r) => h('li', {},
          h('button', { type: 'button', class: 'rij-knop', onclick: () => ctx.open('registratie', { dossier: r.id }) },
            h('span', { class: 'rij-titel' }, r.naam), h('small', {}, [dienstNaam(r.dienst_id) || activiteitNaam(r.hoofdactiviteit_id), r.kern].filter(Boolean).join(' · '))))))
          : h('p', { class: 'stil' }, 'Je hebt nog geen dossiers. Begin met "Nieuwe aanmelding".'));

        const magPlaatsen = staat.ik.rol !== 'medewerker';
        leeg(berichtenVak, d.berichten.length ? d.berichten.map((b) => h('article', { class: 'bericht' },
          h('h4', {}, b.titel), h('p', {}, b.tekst),
          h('small', {}, `${b.auteur} · ${datumNL(b.aangemaakt)}`,
            magPlaatsen ? h('button', { type: 'button', class: 'link', onclick: async () => {
              if (!(await bevestig('Deze mededeling verwijderen?', { ja: 'Verwijderen' }))) return;
              try { await api(`/api/berichten/${b.id}`, { methode: 'DELETE' }); } catch (err) { meldFout(err); }
            } }, 'Verwijderen') : null)))
          : h('p', { class: 'stil' }, 'Geen mededelingen.'), magPlaatsen ? tekenBerichtFormulier() : null);

        leeg(feedVak, d.feed.length ? d.feed.map((f) => h('li', {}, h('time', {}, tijdNL(f.tijd)), h('span', {}, f.tekst)))
          : h('li', { class: 'stil' }, 'Nog geen activiteit.'));

        leverKaart.hidden = !d.leveringen.length;
        leeg(leverVak, h('ul', { class: 'rij-lijst' }, d.leveringen.map((l) => h('li', {},
          h('button', { type: 'button', class: 'rij-knop', onclick: () => ctx.open('opdracht', { tab: 'kalender' }) },
            h('span', { class: 'rij-titel' }, l.omschrijving), h('small', {}, l.overleg),
            h('span', { class: `datum-label${dagenTot(l.datum) < 14 ? ' telaat' : ''}` }, datumNL(l.datum, { jaar: true })))))));
      } catch (err) { meldFout(err); } finally { bezig = false; }
    }

    let wacht = null;
    ctx.opLive(() => { clearTimeout(wacht); wacht = setTimeout(laad, 250); });
    ctx.opAanwezig(tekenOnline);
    tekenOnline();
    laad();
    return { navigeer: laad };
  },
};
