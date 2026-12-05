// Mijn account: wie ben ik in het systeem, en mijn wachtwoord wijzigen.
import { activiteitNaam, api, h, knop, leeg, staat, toast, veld } from '../kern.js';

const ROL_LABEL = { medewerker: 'Medewerker', coordinator: 'Coördinator', beheerder: 'Beheerder' };

function wachtwoordFormulier(klaar, labelHuidig = 'Huidig wachtwoord') {
  const huidig = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const nieuw = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 12 });
  const herhaal = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 12 });
  const fout = h('p', { class: 'formulier-fout', role: 'alert', hidden: true });
  return h('form', { class: 'formulier', onsubmit: async (e) => {
    e.preventDefault();
    fout.hidden = true;
    if (nieuw.value !== herhaal.value) { fout.textContent = 'De twee nieuwe wachtwoorden zijn niet gelijk.'; fout.hidden = false; return; }
    try {
      const data = await api('/api/wachtwoord', { methode: 'POST', body: { huidig: huidig.value, nieuw: nieuw.value } });
      e.target.reset();
      klaar(data);
    } catch (err) { fout.textContent = err.message; fout.hidden = false; }
  } },
    veld(labelHuidig, huidig),
    veld('Nieuw wachtwoord', nieuw, 'Minstens 12 tekens. Een zin van een paar woorden is sterk en goed te onthouden.'),
    veld('Nieuw wachtwoord nogmaals', herhaal), fout,
    knop('Wachtwoord opslaan', null, { soort: 'primair', type: 'submit' }));
}

export default {
  id: 'account', titel: 'Mijn account', icoon: 'persoon', kleur: 'grijs', breedte: 520, hoogte: 560,
  wachtwoordFormulier,
  start(el) {
    const ik = staat.ik;
    leeg(el, h('div', { class: 'app-vlak smal' },
      h('h2', {}, ik.naam),
      h('p', { class: 'stil' }, `${ik.gebruikersnaam} · ${ROL_LABEL[ik.rol]}`,
        ik.rol === 'medewerker' ? ` · ${ik.activiteiten.map(activiteitNaam).join(', ') || 'nog geen hoofdactiviteit gekoppeld'}` : ''),
      h('h3', {}, 'Wachtwoord wijzigen'),
      wachtwoordFormulier(() => toast('Je wachtwoord is gewijzigd')),
      h('p', { class: 'stil' }, 'Je wordt automatisch uitgelogd als je een half uur niets doet. Sluit de werkplek af als je van je laptop wegloopt.')));
    return {};
  },
};
