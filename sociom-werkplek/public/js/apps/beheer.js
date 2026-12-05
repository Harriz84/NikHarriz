// Beheer: accounts (maximaal 200 actief), het logboek en back-ups. De beheerder ziet geen dossiers.
import { api, bevestig, h, keuzeknoppen, kies, knop, leeg, meldFout, staat, teamNaam, tijdNL, toast, veld } from '../kern.js';

const ROL_LABEL = { medewerker: 'Medewerker', coordinator: 'Coördinator', beheerder: 'Beheerder' };

export default {
  id: 'beheer', titel: 'Beheer', icoon: 'beheer', kleur: 'grijs', rollen: ['beheerder'], breedte: 1040, hoogte: 660,
  start(el, ctx) {
    let tab = 'accounts';
    const inhoud = h('div', { class: 'tab-inhoud' });
    leeg(el, h('div', { class: 'app-vlak' },
      keuzeknoppen([{ waarde: 'accounts', label: 'Accounts' }, { waarde: 'logboek', label: 'Logboek' }, { waarde: 'backup', label: 'Back-up' }], tab, (w) => { tab = w; teken(); }, { label: 'Onderdeel' }),
      inhoud));

    const teken = () => (tab === 'accounts' ? tekenAccounts() : tab === 'logboek' ? tekenLogboek() : tekenBackup());

    function wachtwoordPaneel(naam, wachtwoord) {
      return h('div', { class: 'paneel wachtwoord-paneel', role: 'status' },
        h('h3', {}, `Tijdelijk wachtwoord voor ${naam}`),
        h('p', { class: 'wachtwoord-toon' }, wachtwoord),
        h('p', { class: 'stil' }, 'Geef dit persoonlijk of telefonisch door, niet per e-mail. Het wordt maar één keer getoond. Bij de eerste keer inloggen kiest de medewerker een eigen wachtwoord.'));
    }

    function accountFormulier(g, klaar) {
      const gebruikersnaam = h('input', { type: 'text', maxlength: 60, required: true, pattern: '[a-z0-9._\\-]{3,60}', autocapitalize: 'none', spellcheck: 'false', value: g?.gebruikersnaam || '', disabled: !!g });
      const naam = h('input', { type: 'text', maxlength: 120, required: true, value: g?.naam || '' });
      const rol = kies(Object.entries(ROL_LABEL).map(([waarde, label]) => ({ waarde, label })), g?.rol || 'medewerker');
      const vinkjes = staat.basis.teams.map((a) => ({ id: a.id, vak: h('input', { type: 'checkbox', checked: g?.teams.includes(a.id) }), naam: a.naam }));
      const activiteitenVeld = h('fieldset', { class: 'veld' }, h('legend', { class: 'veld-label' }, 'Team (bepaalt welke dossiers zichtbaar zijn en voor welke diensten iemand registreert)'),
        vinkjes.length ? vinkjes.map((v) => h('label', { class: 'vink-label' }, v.vak, v.naam)) : h('p', { class: 'stil' }, 'Er zijn nog geen teams. Maak ze aan in de app Teams.'));
      const pasRolToe = () => { activiteitenVeld.hidden = rol.value !== 'medewerker'; };
      rol.addEventListener('change', pasRolToe);
      pasRolToe();
      return h('form', { class: 'formulier paneel', onsubmit: async (e) => {
        e.preventDefault();
        const body = { gebruikersnaam: gebruikersnaam.value, naam: naam.value, rol: rol.value, teams: vinkjes.filter((v) => v.vak.checked).map((v) => v.id) };
        try {
          if (g) { await api(`/api/gebruikers/${g.id}`, { methode: 'PUT', body }); toast('Account opgeslagen'); klaar(); }
          else { const r = await api('/api/gebruikers', { methode: 'POST', body }); klaar(wachtwoordPaneel(naam.value, r.tijdelijk_wachtwoord)); }
        } catch (err) { meldFout(err); }
      } },
        h('h3', {}, g ? `Account van ${g.naam}` : 'Nieuw account'),
        h('div', { class: 'veld-rij' }, veld('Gebruikersnaam', gebruikersnaam, g ? '' : 'Kleine letters, cijfers, punt of streepje'), veld('Naam', naam), veld('Rol', rol)),
        activiteitenVeld,
        h('p', { class: 'stil' }, 'Medewerker: eigen dossiers en die van het eigen team. Coördinator: alle dossiers en de verantwoording. Beheerder: accounts en techniek, geen dossiers.'),
        h('div', { class: 'formulier-knoppen' }, knop(g ? 'Opslaan' : 'Account aanmaken', null, { soort: 'primair', type: 'submit' }), knop('Annuleren', () => klaar())));
    }

    async function tekenAccounts(boven = null) {
      let d;
      try { d = await api('/api/gebruikers'); } catch (err) { return meldFout(err); }
      const formulierVak = h('div', {}, boven);
      const open = (g) => leeg(formulierVak, accountFormulier(g, (paneel) => tekenAccounts(paneel || null)));
      return leeg(inhoud,
        h('div', { class: 'werkbalk' },
          h('p', { class: 'teller' }, h('strong', {}, `${d.actief} van ${d.max}`), ' accounts in gebruik · ', `${d.online} nu online`),
          h('span', { class: 'werkbalk-rek' }),
          knop('Nieuw account', () => open(null), { soort: 'primair', icoon: 'plus' })),
        formulierVak,
        h('div', { class: 'tabel-wrap' }, h('table', { class: 'tabel' },
          h('thead', {}, h('tr', {}, ['Naam', 'Gebruikersnaam', 'Rol', 'Team', 'Laatst ingelogd', 'Status', ''].map((k) => h('th', {}, k)))),
          h('tbody', {}, d.gebruikers.map((g) => h('tr', { class: g.actief ? '' : 'inactief' },
            h('th', { scope: 'row' }, g.naam), h('td', {}, g.gebruikersnaam), h('td', {}, ROL_LABEL[g.rol]),
            h('td', {}, g.rol === 'medewerker' ? g.teams.map(teamNaam).filter(Boolean).join(', ') || '–' : g.rol === 'coordinator' ? 'Alle teams' : '–'),
            h('td', {}, g.laatst_ingelogd ? tijdNL(g.laatst_ingelogd) : 'Nog nooit'),
            h('td', {}, h('span', { class: `label ${!g.actief ? 'grijs' : g.geblokkeerd ? 'rood' : g.moet_wijzigen ? 'oranje' : 'groen'}` },
              !g.actief ? 'Uitgeschakeld' : g.geblokkeerd ? 'Geblokkeerd' : g.moet_wijzigen ? 'Tijdelijk wachtwoord' : 'Actief')),
            h('td', { class: 'acties' },
              h('button', { type: 'button', class: 'link', onclick: () => open(g) }, 'Wijzigen'),
              h('button', { type: 'button', class: 'link', onclick: async () => {
                if (!(await bevestig(`Nieuw tijdelijk wachtwoord maken voor ${g.naam}? Het oude werkt daarna niet meer.`, { ja: 'Nieuw wachtwoord maken' }))) return;
                try { const r = await api(`/api/gebruikers/${g.id}/reset`, { methode: 'POST' }); tekenAccounts(wachtwoordPaneel(g.naam, r.tijdelijk_wachtwoord)); } catch (err) { meldFout(err); }
              } }, 'Nieuw wachtwoord'),
              g.id !== staat.ik.id ? h('button', { type: 'button', class: 'link', onclick: async () => {
                if (g.actief && !(await bevestig(`${g.naam} kan daarna niet meer inloggen. Dossiers en verslagen blijven bewaard. Doorgaan?`, { ja: 'Uitschakelen' }))) return;
                try { await api(`/api/gebruikers/${g.id}`, { methode: 'PUT', body: { actief: !g.actief } }); tekenAccounts(); } catch (err) { meldFout(err); }
              } }, g.actief ? 'Uitschakelen' : 'Inschakelen') : null)))))));
    }

    async function tekenLogboek(zoek = '') {
      let d;
      try { d = await api(`/api/audit?zoek=${encodeURIComponent(zoek)}`); } catch (err) { return meldFout(err); }
      const veldZoek = h('input', { type: 'search', placeholder: 'Zoek op gebruiker of handeling', value: zoek, 'aria-label': 'Zoek in logboek' });
      return leeg(inhoud,
        h('form', { class: 'werkbalk', onsubmit: (e) => { e.preventDefault(); tekenLogboek(veldZoek.value); } }, veldZoek, knop('Zoeken', null, { type: 'submit' })),
        h('p', { class: 'stil' }, 'Het logboek toont wie wat deed en wie welk dossier inzag. De inhoud van dossiers staat er niet in. Laatste 300 regels.'),
        h('div', { class: 'tabel-wrap' }, h('table', { class: 'tabel compact' },
          h('thead', {}, h('tr', {}, ['Tijd', 'Gebruiker', 'Handeling', 'Onderdeel', 'Toelichting', 'Apparaat'].map((k) => h('th', {}, k)))),
          h('tbody', {}, d.regels.map((r) => h('tr', {},
            h('td', {}, tijdNL(r.tijd)), h('td', {}, r.gebruiker || '–'), h('td', {}, r.actie),
            h('td', {}, r.object ? `${r.object}${r.object_id ? ` #${r.object_id}` : ''}` : ''), h('td', {}, r.detail), h('td', {}, r.ip)))))));
    }

    function tekenBackup() {
      const uitkomst = h('div', {});
      leeg(inhoud, h('section', { class: 'paneel' },
        h('h3', {}, 'Back-up maken'),
        h('p', {}, 'Maakt een kopie van de database op de server, in de map "backups". Namen, verslagen en afspraken zijn daarin versleuteld. Bewaar het sleutelbestand apart van de back-up: zonder sleutel is de back-up onleesbaar, met sleutel en back-up samen niet meer beschermd.'),
        knop('Nu een back-up maken', async () => {
          try { const r = await api('/api/backup', { methode: 'POST' }); leeg(uitkomst, h('p', { class: 'melding-vast' }, `Back-up gemaakt: ${r.bestand}`)); } catch (err) { meldFout(err); }
        }, { soort: 'primair' }), uitkomst));
    }

    ctx.opLive((g) => { if ((g.wat === 'gebruikers' || g.wat === 'organisatie') && tab === 'accounts' && !inhoud.querySelector('form')) tekenAccounts(); });
    teken();
    return {};
  },
};
