// Teams: wie zit in welk team, welke diensten levert dat team en hoeveel werk ligt er.
// De coördinator en de beheerder richten hier ook de teams en diensten in.
import { activiteitNaam, api, h, keuzeknoppen, kies, knop, leeg, meldFout, staat, toast, veld } from '../kern.js';

export default {
  id: 'teams', titel: 'Teams', icoon: 'team', kleur: 'helder', breedte: 1060, hoogte: 680,
  start(el, ctx) {
    const magInrichten = staat.ik.rol !== 'medewerker';
    let tab = 'teams';
    let data = null;
    const inhoud = h('div', { class: 'tab-inhoud' });
    leeg(el, h('div', { class: 'app-vlak' },
      keuzeknoppen([{ waarde: 'teams', label: 'Teams' }, { waarde: 'diensten', label: 'Diensten' }], tab, (w) => { tab = w; teken(); }, { label: 'Onderdeel' }),
      inhoud));

    const dienst = (id) => data.diensten.find((d) => d.id === id);
    const isOnline = (id) => staat.online.some((o) => o.id === id);
    const formulierOpen = () => !!inhoud.querySelector('form');

    async function laad() {
      try { data = await api('/api/teams'); } catch (err) { return meldFout(err); }
      return teken();
    }
    function teken() {
      if (!data) return undefined;
      return tab === 'teams' ? tekenTeams() : tekenDiensten();
    }

    // ---------- Teams ----------
    function getal(waarde, label, opvallend = false) {
      return h('div', { class: `team-getal${opvallend && waarde ? ' let-op' : ''}` }, h('strong', {}, String(waarde)), h('span', {}, label));
    }

    function teamKaart(t, open) {
      const mijn = staat.ik.teams.includes(t.id);
      const diensten = t.diensten.map(dienst).filter(Boolean);
      return h('article', { class: `kaart team-kaart${t.actief ? '' : ' inactief'}` },
        h('header', { class: 'team-kop' },
          h('h3', {}, t.naam),
          mijn ? h('span', { class: 'label groen' }, 'Mijn team') : null,
          t.actief ? null : h('span', { class: 'label grijs' }, 'Niet meer actief'),
          h('span', { class: 'werkbalk-rek' }),
          magInrichten ? h('button', { type: 'button', class: 'link', onclick: () => open(t) }, 'Wijzigen') : null),
        t.omschrijving ? h('p', { class: 'stil' }, t.omschrijving) : null,
        t.cijfers ? h('div', { class: 'team-getallen' },
          getal(t.cijfers.lopend, 'lopende dossiers'), getal(t.cijfers.wachtend, 'wacht op eerste contact', true),
          getal(t.cijfers.afspraken, 'open afspraken'), getal(t.cijfers.teLaat, 'afspraken te laat', true)) : null,
        h('h4', {}, 'Diensten'),
        diensten.length
          ? h('ul', { class: 'chips' }, diensten.map((d) => h('li', { class: 'label blauw', title: `Telt mee onder: ${activiteitNaam(d.hoofdactiviteit_id)}` }, d.naam)))
          : h('p', { class: 'stil' }, 'Nog geen diensten gekoppeld.'),
        h('h4', {}, `Teamleden (${t.leden.length})`),
        t.leden.length
          ? h('ul', { class: 'leden' }, t.leden.map((l) => h('li', {},
            h('span', { class: `stip${isOnline(l.id) ? '' : ' uit'}`, title: isOnline(l.id) ? 'Nu online' : 'Niet online' }),
            l.id === staat.ik.id ? `${l.naam} (jij)` : l.naam, l.rol === 'coordinator' ? h('small', {}, ' coördinator') : null)))
          : h('p', { class: 'stil' }, 'Nog geen teamleden.'),
        t.cijfers && staat.ik.rol !== 'beheerder'
          ? h('div', { class: 'formulier-knoppen' }, knop('Dossiers van dit team', () => ctx.open('registratie', { team: t.id }), { icoon: 'map' })) : null);
    }

    function teamFormulier(t, klaar) {
      const naam = h('input', { type: 'text', maxlength: 120, required: true, value: t?.naam || '' });
      const omschrijving = h('input', { type: 'text', maxlength: 500, value: t?.omschrijving || '', placeholder: 'Bijvoorbeeld het werkgebied' });
      const actief = h('input', { type: 'checkbox', checked: t ? t.actief : true });
      const dienstVakjes = data.diensten.filter((d) => d.actief || t?.diensten.includes(d.id))
        .map((d) => ({ id: d.id, vak: h('input', { type: 'checkbox', checked: !!t?.diensten.includes(d.id) }), naam: d.naam, activiteit: d.hoofdactiviteit_id }));
      const ledenVakjes = data.medewerkers.map((m) => ({ id: m.id, vak: h('input', { type: 'checkbox', checked: !!t?.leden.some((l) => l.id === m.id) }), naam: m.naam, rol: m.rol }));
      const groepen = staat.basis.hoofdactiviteiten.map((a) => ({ naam: a.naam, vakjes: dienstVakjes.filter((d) => d.activiteit === a.id) })).filter((g) => g.vakjes.length);
      return h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        const body = {
          naam: naam.value, omschrijving: omschrijving.value, actief: actief.checked,
          diensten: dienstVakjes.filter((d) => d.vak.checked).map((d) => d.id), leden: ledenVakjes.filter((m) => m.vak.checked).map((m) => m.id),
        };
        try {
          if (t) await api(`/api/teams/${t.id}`, { methode: 'PUT', body }); else await api('/api/teams', { methode: 'POST', body });
          toast(t ? 'Team opgeslagen' : 'Team aangemaakt');
          klaar();
        } catch (err) { meldFout(err); }
      } },
        h('h3', {}, t ? `Team wijzigen: ${t.naam}` : 'Nieuw team'),
        h('div', { class: 'veld-rij' }, veld('Naam van het team', naam), veld('Omschrijving', omschrijving)),
        h('fieldset', { class: 'veld' }, h('legend', { class: 'veld-label' }, 'Welke diensten levert dit team?'),
          groepen.length ? groepen.map((g) => h('div', { class: 'vink-groep' }, h('small', {}, g.naam), g.vakjes.map((d) => h('label', { class: 'vink-label' }, d.vak, d.naam))))
            : h('p', { class: 'stil' }, 'Er zijn nog geen diensten. Maak ze aan op het tabblad Diensten.')),
        h('fieldset', { class: 'veld' }, h('legend', { class: 'veld-label' }, 'Wie zit in dit team?'),
          ledenVakjes.length ? ledenVakjes.map((m) => h('label', { class: 'vink-label' }, m.vak, m.rol === 'coordinator' ? `${m.naam} (coördinator)` : m.naam))
            : h('p', { class: 'stil' }, 'Er zijn nog geen medewerkers. De beheerder maakt accounts aan in de app Beheer.')),
        t ? h('label', { class: 'vink-label' }, actief, 'Team is actief') : null,
        h('p', { class: 'stil' }, 'Teamleden zien elkaars dossiers en kunnen registreren voor de diensten van het team. Een wijziging gaat direct in.'),
        h('div', { class: 'formulier-knoppen' }, knop(t ? 'Opslaan' : 'Team aanmaken', null, { soort: 'primair', type: 'submit' }), knop('Annuleren', () => klaar())));
    }

    // Overdracht bij vakantie, ziekte of vertrek: alles van de ene collega in één keer naar de andere.
    function overdrachtFormulier(klaar) {
      const mensen = data.medewerkers.filter((m) => m.rol !== 'beheerder').map((m) => ({ waarde: m.id, label: m.naam }));
      const van = kies(mensen, '', { leegLabel: 'Kies…', required: true });
      const naar = kies(mensen, '', { leegLabel: 'Kies…', required: true });
      const afspraken = h('input', { type: 'checkbox', checked: true });
      return h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        if (van.value === naar.value) return toast('Kies twee verschillende collega\'s.', 'fout');
        try {
          const uit = await api('/api/overdracht', { methode: 'POST', body: { van: van.value, naar: naar.value, afspraken: afspraken.checked } });
          toast(`${uit.dossiers} ${uit.dossiers === 1 ? 'dossier' : 'dossiers'} en ${uit.afspraken} ${uit.afspraken === 1 ? 'afspraak' : 'afspraken'} overgedragen`);
          klaar();
        } catch (err) { meldFout(err); }
        return undefined;
      } },
        h('h3', {}, 'Dossiers overdragen'),
        h('p', { class: 'stil' }, 'Voor vakantie, ziekte of vertrek. Alle lopende dossiers van de ene collega gaan naar de andere. Eén dossier overdragen doe je in het dossier zelf, bij Gegevens.'),
        h('div', { class: 'veld-rij' }, veld('Van', van), veld('Naar', naar)),
        h('label', { class: 'vink-label' }, afspraken, 'Ook de open afspraken overdragen'),
        h('div', { class: 'formulier-knoppen' }, knop('Overdragen', null, { soort: 'primair', type: 'submit' }), knop('Annuleren', () => klaar())));
    }

    function tekenTeams() {
      const formulierVak = h('div', {});
      const open = (t) => { leeg(formulierVak, teamFormulier(t, laad)); formulierVak.scrollIntoView({ block: 'nearest' }); formulierVak.querySelector('input')?.focus(); };
      leeg(inhoud,
        h('div', { class: 'werkbalk' },
          h('p', { class: 'stil' }, magInrichten ? 'Een team bestaat uit medewerkers en levert een of meer diensten.' : 'Wie zit in welk team, en wat doet dat team?'),
          h('span', { class: 'werkbalk-rek' }),
          staat.ik.rol === 'coordinator' ? knop('Dossiers overdragen', () => { leeg(formulierVak, overdrachtFormulier(laad)); formulierVak.scrollIntoView({ block: 'nearest' }); }) : null,
          magInrichten ? knop('Nieuw team', () => open(null), { soort: 'primair', icoon: 'plus' }) : null),
        data.zonderTeam.length ? h('p', { class: 'waarschuwing' },
          `Nog niet in een team: ${data.zonderTeam.map((m) => m.naam).join(', ')}. Zonder team kan een medewerker niet registreren.`) : null,
        formulierVak,
        data.teams.length ? h('div', { class: 'team-raster' }, data.teams.map((t) => teamKaart(t, open)))
          : h('p', { class: 'stil' }, 'Er zijn nog geen teams.'));
    }

    // ---------- Diensten ----------
    function dienstFormulier(d, klaar) {
      const naam = h('input', { type: 'text', maxlength: 120, required: true, value: d?.naam || '' });
      const activiteit = kies(staat.basis.hoofdactiviteiten.map((a) => ({ waarde: a.id, label: a.naam })), d?.hoofdactiviteit_id ?? '', { leegLabel: 'Kies…', required: true });
      const omschrijving = h('input', { type: 'text', maxlength: 500, value: d?.omschrijving || '' });
      const actief = h('input', { type: 'checkbox', checked: d ? d.actief : true });
      return h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        const body = { naam: naam.value, hoofdactiviteit_id: activiteit.value, omschrijving: omschrijving.value, actief: actief.checked };
        try {
          if (d) await api(`/api/diensten/${d.id}`, { methode: 'PUT', body }); else await api('/api/diensten', { methode: 'POST', body });
          toast(d ? 'Dienst opgeslagen' : 'Dienst toegevoegd');
          klaar();
        } catch (err) { meldFout(err); }
      } },
        h('h3', {}, d ? `Dienst wijzigen: ${d.naam}` : 'Nieuwe dienst'),
        h('div', { class: 'veld-rij' }, veld('Naam van de dienst', naam), veld('Valt onder hoofdactiviteit', activiteit, 'Hier telt de dienst mee in de verantwoording.')),
        veld('Omschrijving', omschrijving),
        d ? h('label', { class: 'vink-label' }, actief, 'Dienst is actief') : null,
        d ? h('p', { class: 'stil' }, 'Verhuist een dienst naar een andere hoofdactiviteit, dan tellen de bestaande dossiers van die dienst daar ook mee.') : null,
        h('div', { class: 'formulier-knoppen' }, knop(d ? 'Opslaan' : 'Dienst toevoegen', null, { soort: 'primair', type: 'submit' }), knop('Annuleren', () => klaar())));
    }

    function tekenDiensten() {
      const formulierVak = h('div', {});
      const open = (d) => { leeg(formulierVak, dienstFormulier(d, laad)); formulierVak.querySelector('input')?.focus(); };
      const zichtbaar = data.diensten.filter((d) => magInrichten || d.actief);
      const teamsVan = (id) => data.teams.filter((t) => t.actief && t.diensten.includes(id)).map((t) => t.naam);
      leeg(inhoud,
        h('div', { class: 'werkbalk' },
          h('p', { class: 'stil' }, 'Een dienst is wat we inwoners aanbieden. Elke dienst valt onder één hoofdactiviteit van de opdracht.'),
          h('span', { class: 'werkbalk-rek' }),
          magInrichten ? knop('Nieuwe dienst', () => open(null), { soort: 'primair', icoon: 'plus' }) : null),
        formulierVak,
        zichtbaar.length ? h('div', { class: 'tabel-wrap' }, h('table', { class: 'tabel' },
          h('thead', {}, h('tr', {}, ['Dienst', 'Hoofdactiviteit', 'Geleverd door', magInrichten ? '' : null].filter((k) => k !== null).map((k) => h('th', {}, k)))),
          h('tbody', {}, zichtbaar.map((d) => h('tr', { class: d.actief ? '' : 'inactief' },
            h('th', { scope: 'row' }, d.naam, d.actief ? null : h('span', { class: 'label grijs' }, 'Niet meer actief'), d.omschrijving ? h('small', { class: 'onder-naam' }, d.omschrijving) : null),
            h('td', {}, activiteitNaam(d.hoofdactiviteit_id)),
            h('td', {}, teamsVan(d.id).join(', ') || h('span', { class: 'label oranje' }, 'Nog geen team')),
            magInrichten ? h('td', { class: 'acties' }, h('button', { type: 'button', class: 'link', onclick: () => open(d) }, 'Wijzigen')) : null)))))
          : h('p', { class: 'stil' }, 'Er zijn nog geen diensten.'));
    }

    // Live: nieuwe leden, gewijzigde teams en de werkvoorraad bijwerken, maar een open formulier niet wegvegen.
    let timer = null;
    ctx.opLive((g) => {
      if (!['organisatie', 'gebruikers', 'opdracht', 'dossier', 'contact', 'afspraak'].includes(g.wat) || formulierOpen()) return;
      clearTimeout(timer);
      timer = setTimeout(laad, 300);
    });
    ctx.opAanwezig(() => { if (!formulierOpen() && tab === 'teams') teken(); });
    laad();
    return { sluit() { clearTimeout(timer); } };
  },
};
