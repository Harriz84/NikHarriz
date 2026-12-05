// Afspraken: alles wat is afgesproken, over alle dossiers heen. Wie doet wat, en wanneer?
import { api, bevestig, dagenTot, datumNL, deadlineTekst, h, keuzeknoppen, knop, leeg, meldFout, staat, toast, wieKiezer, wieTekst } from '../kern.js';

function groep(a) {
  if (!a.deadline) return 'Zonder datum';
  const d = dagenTot(a.deadline);
  if (d < 0) return 'Te laat';
  if (d === 0) return 'Vandaag';
  if (d <= 7) return 'Deze week';
  return 'Later';
}
const VOLGORDE = ['Te laat', 'Vandaag', 'Deze week', 'Later', 'Zonder datum'];

export default {
  id: 'afspraken', titel: 'Afspraken', icoon: 'vink', kleur: 'groen', rollen: ['medewerker', 'coordinator'], breedte: 760, hoogte: 620,
  start(el, ctx) {
    const filter = { mijn: true, status: 'open' };
    const lijst = h('div', { class: 'afspraken-groepen' });
    const tekst = h('input', { type: 'text', placeholder: 'Nieuwe losse afspraak, bijv. met een partner of collega', maxlength: 1000, 'aria-label': 'Nieuwe afspraak' });
    const wie = wieKiezer({}, { metInwoner: false });
    const wanneer = h('input', { type: 'date', 'aria-label': 'Wanneer' });

    leeg(el, h('div', { class: 'app-vlak' },
      h('div', { class: 'werkbalk' },
        keuzeknoppen([{ waarde: '1', label: 'Mijn afspraken' }, { waarde: '0', label: 'Iedereen' }], '1', (w) => { filter.mijn = w === '1'; laad(); }, { label: 'Van wie' }),
        keuzeknoppen([{ waarde: 'open', label: 'Open' }, { waarde: 'afgerond', label: 'Afgerond' }], 'open', (w) => { filter.status = w; laad(); }, { label: 'Status' })),
      h('form', { class: 'afspraak-rij nieuw', onsubmit: async (e) => {
        e.preventDefault();
        if (!tekst.value.trim()) return tekst.focus();
        try {
          await api('/api/afspraken', { methode: 'POST', body: { tekst: tekst.value, ...wie.waarde(), deadline: wanneer.value || null } });
          tekst.value = ''; wanneer.value = '';
          toast('Afspraak vastgelegd');
        } catch (err) { meldFout(err); }
        return undefined;
      } }, tekst, wie.el, wanneer, knop('Toevoegen', null, { soort: 'primair', type: 'submit' })),
      lijst));

    function rij(a) {
      const vinkje = h('input', { type: 'checkbox', checked: a.status === 'nagekomen', 'aria-label': `Afgerond: ${a.tekst}`, onchange: async () => {
        try {
          await api(`/api/afspraken/${a.id}`, { methode: 'PUT', body: { status: vinkje.checked ? 'nagekomen' : 'open' } });
          if (vinkje.checked) toast('Afspraak afgerond');
        } catch (err) { vinkje.checked = !vinkje.checked; meldFout(err); }
      } });
      const telaat = a.status === 'open' && a.deadline && dagenTot(a.deadline) < 0;
      return h('li', { class: `${telaat ? 'telaat' : ''}${a.status !== 'open' ? ' klaar' : ''}` }, vinkje,
        h('div', { class: 'afspraak-tekst' }, h('span', {}, a.tekst),
          h('small', {}, wieTekst(a), ' · ',
            a.dossier_id && a.dossier_naam
              ? h('button', { type: 'button', class: 'link', onclick: () => ctx.open('registratie', { dossier: a.dossier_id }) }, a.dossier_naam)
              : a.dossier_id ? 'Dossier van een ander team' : 'Losse afspraak')),
        a.status === 'open'
          ? h('span', { class: `datum-label${telaat ? ' telaat' : ''}` }, deadlineTekst(a.deadline))
          : h('span', { class: 'datum-label' }, a.status === 'vervallen' ? 'vervallen' : `afgerond ${datumNL(a.afgerond_op)}`),
        a.status === 'open' ? h('button', { type: 'button', class: 'link', title: 'Afspraak gaat niet meer door', onclick: async () => {
          if (!(await bevestig('Deze afspraak laten vervallen?', { ja: 'Laten vervallen' }))) return;
          try { await api(`/api/afspraken/${a.id}`, { methode: 'PUT', body: { status: 'vervallen' } }); } catch (err) { meldFout(err); }
        } }, 'Vervalt') : null);
    }

    async function laad() {
      try {
        const { afspraken } = await api(`/api/afspraken?mijn=${filter.mijn ? '1' : '0'}&status=${filter.status}`);
        if (!afspraken.length) {
          return leeg(lijst, h('p', { class: 'stil leeg-tekst' }, filter.status === 'open' ? 'Geen openstaande afspraken.' : 'Nog geen afgeronde afspraken.'));
        }
        if (filter.status !== 'open') return leeg(lijst, h('ul', { class: 'afspraak-lijst' }, afspraken.map(rij)));
        const groepen = new Map(VOLGORDE.map((g) => [g, []]));
        afspraken.forEach((a) => groepen.get(groep(a)).push(a));
        return leeg(lijst, VOLGORDE.filter((g) => groepen.get(g).length).map((g) => h('section', { class: `afspraak-groep${g === 'Te laat' ? ' telaat' : ''}` },
          h('h3', {}, `${g} (${groepen.get(g).length})`), h('ul', { class: 'afspraak-lijst' }, groepen.get(g).map(rij)))));
      } catch (err) { return meldFout(err); }
    }

    let timer = null;
    ctx.opLive((g) => { if (g.wat === 'afspraak' || g.wat === 'contact' || g.wat === 'dossier') { clearTimeout(timer); timer = setTimeout(laad, 200); } });
    laad();
    return { navigeer: laad };
  },
};
