// Signalen: patronen die medewerkers in de wijk opvallen, onze actie daarop en wat er van de gemeente nodig is.
// Ook de plek om een ervaring van een inwoner of partner vast te leggen. Nooit herleidbaar naar een persoon.
import { activiteitNaam, api, datumNL, h, keuzeknoppen, kies, knop, leeg, meldFout, mijnActiviteiten, staat, toast, vandaag, veld } from '../kern.js';

export default {
  id: 'signalen', titel: 'Signalen', icoon: 'signaal', kleur: 'oranje', rollen: ['medewerker', 'coordinator'], breedte: 980, hoogte: 640,
  start(el, ctx) {
    const lijst = h('div', { class: 'signaal-lijst' });
    const formulierVak = h('div', {});
    let modus = 'signaal';

    const activiteitKeuze = () => {
      const mijn = mijnActiviteiten();
      return kies(mijn.map((a) => ({ waarde: a.id, label: a.naam })), mijn.length === 1 ? mijn[0].id : '', { leegLabel: mijn.length === 1 ? null : 'Kies…', required: true });
    };

    function signaalFormulier() {
      const o = staat.basis.opdracht;
      const activiteit = activiteitKeuze();
      const kern = kies(o.kernen, '', { leegLabel: 'Meerdere of onbekend' });
      const aard = o.signaalsoorten.length ? kies(o.signaalsoorten, '', { leegLabel: 'Kies…' }) : h('input', { type: 'text', maxlength: 120, placeholder: 'Bijv. eenzaamheid, geldzorgen' });
      const wat = h('textarea', { rows: 3, maxlength: 2000, required: true, placeholder: 'Hoe vaak, bij welke groep ongeveer, sinds wanneer?' });
      const actie = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Wat hebben we gedaan of gaan we doen?' });
      const vraag = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Wat is er nodig dat wij niet zelf kunnen regelen?' });
      return h('form', { class: 'formulier', onsubmit: async (e) => {
        e.preventDefault();
        try {
          await api('/api/signalen', { methode: 'POST', body: { hoofdactiviteit_id: activiteit.value, kern: kern.value, aard: aard.value, wat: wat.value, actie: actie.value, vraag: vraag.value, datum: vandaag() } });
          toast('Signaal gemeld. Het komt in de voortgangsnotitie.');
          e.target.reset();
        } catch (err) { meldFout(err); }
      } },
        h('div', { class: 'veld-rij' }, veld('Hoofdactiviteit', activiteit), veld('Waar speelt het?', kern), veld('Soort signaal', aard)),
        veld('Wat valt je op?', wat), veld('Wat is onze actie?', actie), veld('Wat hebben we nodig van de gemeente?', vraag),
        h('p', { class: 'stil' }, 'Beschrijf het patroon, niet de persoon. Geen namen of herkenbare details.'),
        knop('Signaal melden', null, { soort: 'primair', type: 'submit' }));
    }

    function ervaringFormulier() {
      let soort = 'inwoner';
      let score = '';
      const activiteit = activiteitKeuze();
      const partner = kies(staat.basis.opdracht.partners, '', { leegLabel: 'Kies partner' });
      const partnerVeld = veld('Welke partner?', partner);
      partnerVeld.hidden = true;
      const tekst = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'Wat werd er gezegd over onze ondersteuning of samenwerking?' });
      return h('form', { class: 'formulier', onsubmit: async (e) => {
        e.preventDefault();
        try {
          await api('/api/ervaringen', { methode: 'POST', body: { soort, hoofdactiviteit_id: activiteit.value, score, tekst: tekst.value, partner: soort === 'partner' ? partner.value : '' } });
          toast('Ervaring vastgelegd');
          tekenFormulier();
        } catch (err) { meldFout(err); }
      } },
        h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Van wie is de ervaring?'),
          keuzeknoppen([{ waarde: 'inwoner', label: 'Inwoner of deelnemer' }, { waarde: 'partner', label: 'Samenwerkingspartner' }], soort, (w) => { soort = w; partnerVeld.hidden = w !== 'partner'; })),
        h('div', { class: 'veld-rij' }, veld('Hoofdactiviteit', activiteit), partnerVeld),
        h('div', { class: 'veld' }, h('span', { class: 'veld-label' }, 'Score (optioneel)'),
          keuzeknoppen([1, 2, 3, 4, 5].map((n) => ({ waarde: n, label: String(n) })), '', (w) => { score = w; }, { label: 'Score van 1 tot 5' }),
          h('small', { class: 'veld-hint' }, '1 = slecht, 5 = heel goed')),
        veld('In hun woorden', tekst),
        h('p', { class: 'stil' }, 'Een ervaring wordt zonder naam bewaard.'),
        knop('Vastleggen', null, { soort: 'primair', type: 'submit' }));
    }

    function tekenFormulier() { leeg(formulierVak, modus === 'signaal' ? signaalFormulier() : ervaringFormulier()); }

    leeg(el, h('div', { class: 'tweeluik gelijk' },
      h('section', { class: 'detail-paneel' },
        keuzeknoppen([{ waarde: 'signaal', label: 'Signaal melden' }, { waarde: 'ervaring', label: 'Ervaring vastleggen' }], modus, (w) => { modus = w; tekenFormulier(); }),
        formulierVak),
      h('section', { class: 'detail-paneel grijs' }, h('h3', {}, 'Recente signalen'), lijst)));

    async function laad() {
      try {
        const { signalen } = await api('/api/signalen');
        leeg(lijst, signalen.length ? signalen.map((s) => h('article', { class: 'signaal' },
          h('div', { class: 'labels' },
            h('span', { class: 'label blauw' }, activiteitNaam(s.hoofdactiviteit_id)),
            s.kern ? h('span', { class: 'label' }, s.kern) : null, s.aard ? h('span', { class: 'label oranje' }, s.aard) : null),
          h('p', {}, s.wat),
          s.actie ? h('p', { class: 'stil' }, h('strong', {}, 'Onze actie: '), s.actie) : null,
          s.vraag ? h('p', { class: 'stil' }, h('strong', {}, 'Nodig van gemeente: '), s.vraag) : null,
          h('small', {}, `${s.auteur} · ${datumNL(s.datum, { jaar: true })}`)))
          : h('p', { class: 'stil' }, 'Nog geen signalen gemeld.'));
      } catch (err) { meldFout(err); }
    }

    ctx.opLive((g) => { if (g.wat === 'signaal') laad(); });
    tekenFormulier();
    laad();
    return {};
  },
};
