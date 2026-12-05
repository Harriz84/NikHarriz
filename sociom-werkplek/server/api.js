'use strict';
// Alle handelingen van de werkplek: inloggen, dossiers, verslagen, afspraken, signalen,
// de opdracht van de gemeente, teams en diensten, verantwoording en beheer.
const fs = require('node:fs');
const path = require('node:path');
const { transactie } = require('./db');
const bev = require('./beveiliging');
const { bereken, naarCsv, INDICATOREN } = require('./rapportage');

class Fout extends Error {
  constructor(status, bericht, code = '') {
    super(bericht);
    this.status = status;
    this.code = code;
  }
}

const SOORTEN = {
  individueel: ['gesprek', 'huisbezoek', 'telefonisch', 'online', 'koppeling'],
  collectief: ['groepsactiviteit', 'ambulant', 'bijeenkomst', 'advies'],
  overleg: ['netwerkoverleg', 'casusoverleg'],
};
const ALLE_SOORTEN = Object.values(SOORTEN).flat();
const ROLLEN = ['medewerker', 'coordinator', 'beheerder'];
// Bij afsluiten: twee korte vragen over de uitkomst. De waarden staan vast, zodat ze telbaar zijn.
const RESULTATEN = ['bereikt', 'deels', 'niet'];
const VERVOLGEN = ['zelf', 'netwerk', 'hulp', 'onbekend'];
// Waar een vraag over kan gaan. Een organisatie kan de lijst in de inrichting vervangen.
const ONDERWERPEN = ['Geld en administratie', 'Wonen', 'Gezondheid', 'Mentaal welbevinden', 'Relaties en gezin', 'Eenzaamheid en meedoen',
  'Werk en dagbesteding', 'Opvoeden en opgroeien', 'Veiligheid', 'Zorgen voor een ander'];
const STIL_NA_DAGEN = 28; // zo lang geen contact: het dossier komt op het Portal onder de aandacht

const nu = () => new Date().toISOString();
const vandaag = () => new Date().toLocaleDateString('sv-SE'); // JJJJ-MM-DD, lokale tijd

// ---- Invoercontrole ----
function tekst(waarde, max, { verplicht = false, naam = 'Veld' } = {}) {
  const s = waarde === null || waarde === undefined ? '' : String(waarde).trim();
  if (verplicht && !s) throw new Fout(400, `${naam} is verplicht.`);
  if (s.length > max) throw new Fout(400, `${naam} is te lang (maximaal ${max} tekens).`);
  return s;
}
function datum(waarde, { verplicht = false, naam = 'Datum' } = {}) {
  if (!waarde) {
    if (verplicht) throw new Fout(400, `${naam} is verplicht.`);
    return null;
  }
  const s = String(waarde);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new Fout(400, `${naam} is geen geldige datum.`);
  return s;
}
function geheel(waarde, min, max, { naam = 'Getal', leeg = null } = {}) {
  if (waarde === null || waarde === undefined || waarde === '') return leeg;
  const n = Number(waarde);
  if (!Number.isInteger(n) || n < min || n > max) throw new Fout(400, `${naam} moet een heel getal zijn tussen ${min} en ${max}.`);
  return n;
}
function keuze(waarde, lijst, naam) {
  if (!lijst.includes(waarde)) throw new Fout(400, `${naam} is ongeldig.`);
  return waarde;
}
const lijst = (waarde, max = 200) =>
  [...new Set((Array.isArray(waarde) ? waarde : []).map((v) => tekst(v, 120)).filter(Boolean))].slice(0, max);

function maakApi({ db, kluis, live, config }) {
  const q = (sql) => db.prepare(sql);
  const dummyHash = bev.hashWachtwoord(bev.willekeurig());
  const pogingen = new Map(); // ip -> { aantal, tot }

  // ---- Algemene hulpjes ----
  function audit(ctx, actie, object = '', objectId = null, detail = '') {
    q('INSERT INTO audit(tijd, gebruiker_id, gebruiker, actie, object, object_id, detail, ip) VALUES (?,?,?,?,?,?,?,?)')
      .run(nu(), ctx.gebruiker?.id ?? null, ctx.gebruiker?.gebruikersnaam ?? '', actie, object, objectId, detail, ctx.ip || '');
  }
  function instelling(sleutel, standaard) {
    const rij = q('SELECT waarde FROM instellingen WHERE sleutel = ?').get(sleutel);
    return rij ? JSON.parse(rij.waarde) : standaard;
  }
  function bewaarInstelling(sleutel, waarde) {
    q('INSERT INTO instellingen(sleutel, waarde) VALUES (?, ?) ON CONFLICT(sleutel) DO UPDATE SET waarde = excluded.waarde')
      .run(sleutel, JSON.stringify(waarde));
  }
  const OPDRACHT_LEEG = {
    naam: '', opdrachtgever: '', jaar: new Date().getFullYear(), status: 'concept',
    bandbreedte_pct: 0, bandbreedte_basis: 'hoofdactiviteit',
    kernen: [], doelgroepen: [], partners: [], signaalsoorten: [], onderwerpen: ONDERWERPEN,
  };
  const opdracht = () => ({ ...OPDRACHT_LEEG, ...instelling('opdracht', {}) });
  const activiteitBestaat = (id) => !!q('SELECT 1 FROM hoofdactiviteiten WHERE id = ?').get(id);
  const ids = (waarde) => { try { return JSON.parse(waarde || '[]').filter(Number.isInteger); } catch { return []; } };
  const alleTeams = () => q('SELECT * FROM teams ORDER BY naam').all().map((t) => ({ ...t, diensten: ids(t.diensten), actief: !!t.actief }));
  const alleDiensten = () => q('SELECT * FROM diensten ORDER BY volgorde, naam').all().map((d) => ({ ...d, actief: !!d.actief }));
  // De hoofdactiviteiten waar iemand via zijn teams en hun diensten voor werkt.
  function activiteitenVan(teamIds) {
    const teams = alleTeams().filter((t) => t.actief && teamIds.includes(t.id));
    const dienstIds = new Set(teams.flatMap((t) => t.diensten));
    return [...new Set(alleDiensten().filter((d) => d.actief && dienstIds.has(d.id)).map((d) => d.hoofdactiviteit_id))];
  }
  const gebruikerUit = (g) => {
    const teams = ids(g.teams);
    return {
      id: g.id, gebruikersnaam: g.gebruikersnaam, naam: g.naam, rol: g.rol,
      teams, activiteiten: activiteitenVan(teams), moet_wijzigen: !!g.moet_wijzigen,
    };
  };

  // Seintje naar alle open werkplekken, plus een regel in de activiteitenlijst.
  // In de tekst staan nooit namen van inwoners.
  function sein(wat, { dossier = null, tekstRegel = '', door = null } = {}) {
    if (tekstRegel && door) q('INSERT INTO activiteit(tijd, gebruiker_id, tekst) VALUES (?,?,?)').run(nu(), door.id, tekstRegel);
    live.stuur((ontvanger) => ({
      type: 'wijziging', wat,
      dossier_id: dossier && magDossier(ontvanger, dossier) ? dossier.id : null,
      tekst: tekstRegel && door ? `${door.naam} ${tekstRegel}` : '',
      door: door?.id ?? null,
    }));
  }

  // ---- Toegang ----
  function eisRol(ctx, ...rollen) {
    if (!rollen.includes(ctx.gebruiker.rol)) throw new Fout(403, 'Je hebt hier geen rechten voor.');
  }
  // Wie mag in een dossier? De coördinator, de eigenaar en de collega's van het team waar het dossier bij hoort.
  // De beheerder regelt accounts en techniek en ziet bewust geen dossiers.
  function magDossier(g, d) {
    if (g.rol === 'coordinator') return true;
    if (g.rol !== 'medewerker') return false;
    return d.eigenaar_id === g.id || (d.team_id !== null && d.team_id !== undefined && g.teams.includes(d.team_id));
  }
  function dossierFilter(g, alias = 'd') {
    if (g.rol === 'coordinator') return { sql: '1=1', p: [] };
    if (g.rol !== 'medewerker') return { sql: '1=0', p: [] };
    const teams = g.teams.filter(Number.isInteger);
    const inLijst = teams.length ? ` OR ${alias}.team_id IN (${teams.map(() => '?').join(',')})` : '';
    return { sql: `(${alias}.eigenaar_id = ?${inLijst})`, p: [g.id, ...teams] };
  }
  function haalDossier(ctx, id) {
    const d = q('SELECT * FROM dossiers WHERE id = ?').get(Number(id));
    if (!d || !magDossier(ctx.gebruiker, d)) throw new Fout(404, 'Dossier niet gevonden.');
    return d;
  }
  const dossierUit = (d) => ({
    id: d.id, soort: d.soort, hoofdactiviteit_id: d.hoofdactiviteit_id, dienst_id: d.dienst_id, team_id: d.team_id,
    naam: kluis.ontsleutel(d.naam_v),
    geboortejaar: d.geboortejaar, contact: kluis.ontsleutel(d.contact_v), vraag: kluis.ontsleutel(d.vraag_v),
    doel: kluis.ontsleutel(d.doel_v), netwerk: kluis.ontsleutel(d.netwerk_v), letop: kluis.ontsleutel(d.letop_v),
    onderwerpen: JSON.parse(d.onderwerpen || '[]'), meervoudig: !!d.meervoudig,
    kern: d.kern, doelgroep: d.doelgroep, verwezen_door: d.verwezen_door, eigenaar_id: d.eigenaar_id,
    status: d.status, aangemeld_op: d.aangemeld_op, afgesloten_op: d.afgesloten_op, afsluitreden: d.afsluitreden,
    resultaat: d.resultaat, vervolg: d.vervolg,
    versie: d.versie, gewijzigd: d.gewijzigd,
  });
  const contactUit = (c) => ({
    id: c.id, dossier_id: c.dossier_id, datum: c.datum, soort: c.soort, duur_min: c.duur_min, deelnemers: c.deelnemers,
    kern: c.kern, verslag: kluis.ontsleutel(c.verslag_v), doorverwezen_naar: c.doorverwezen_naar,
    auteur_id: c.auteur_id, versie: c.versie, gewijzigd: c.gewijzigd,
  });
  function magAfspraak(g, a, d) {
    if (d) return magDossier(g, d);
    return g.rol === 'coordinator' || a.eigenaar_id === g.id || a.aangemaakt_door === g.id;
  }
  const afspraakUit = (a, dossierNaam = '') => ({
    id: a.id, dossier_id: a.dossier_id, dossier_naam: dossierNaam, contact_id: a.contact_id,
    tekst: kluis.ontsleutel(a.tekst_v), eigenaar_id: a.eigenaar_id, wie_extern: a.wie_extern,
    deadline: a.deadline, status: a.status, aangemaakt: a.aangemaakt, afgerond_op: a.afgerond_op,
  });

  function leesAfspraak(invoer, ctx) {
    const eigenaar = geheel(invoer.eigenaar_id, 1, 1e9);
    if (eigenaar && !q('SELECT 1 FROM gebruikers WHERE id = ? AND actief = 1').get(eigenaar)) throw new Fout(400, 'Onbekende collega.');
    const extern = tekst(invoer.wie_extern, 120);
    return {
      tekst: tekst(invoer.tekst, 1000, { verplicht: true, naam: 'De afspraak' }),
      eigenaar_id: eigenaar || (extern ? null : ctx.gebruiker.id),
      wie_extern: extern,
      deadline: datum(invoer.deadline, { naam: 'De datum van de afspraak' }),
    };
  }
  function voegAfspraakToe(a, ctx, dossierId, contactId) {
    return q(`INSERT INTO afspraken(dossier_id, contact_id, tekst_v, eigenaar_id, wie_extern, deadline, aangemaakt_door, aangemaakt)
              VALUES (?,?,?,?,?,?,?,?)`)
      .run(dossierId, contactId, kluis.versleutel(a.tekst), a.eigenaar_id, a.wie_extern, a.deadline, ctx.gebruiker.id, nu()).lastInsertRowid;
  }

  // ---- Sessies ----
  function leesSessie(cookieToken) {
    if (!cookieToken) return null;
    const hash = bev.sha256(cookieToken);
    const s = q('SELECT * FROM sessies WHERE token = ?').get(hash);
    if (!s) return null;
    const t = Date.now();
    if (t - s.actief > config.sessieInactiefMin * 60000 || t - s.gestart > config.sessieMaxUur * 3600000) {
      q('DELETE FROM sessies WHERE token = ?').run(hash);
      return null;
    }
    const g = q('SELECT * FROM gebruikers WHERE id = ? AND actief = 1').get(s.gebruiker_id);
    if (!g) return null;
    if (t - s.actief > 30000) q('UPDATE sessies SET actief = ? WHERE token = ?').run(t, hash);
    return { hash, csrf: s.csrf, gebruiker: gebruikerUit(g) };
  }

  function basis() {
    return {
      opdracht: opdracht(),
      hoofdactiviteiten: q('SELECT id, naam, doel, prioriteit FROM hoofdactiviteiten WHERE actief = 1 ORDER BY volgorde, id').all(),
      diensten: alleDiensten().filter((d) => d.actief).map(({ id, naam, hoofdactiviteit_id }) => ({ id, naam, hoofdactiviteit_id })),
      teams: alleTeams().filter((t) => t.actief).map(({ id, naam, diensten }) => ({ id, naam, diensten })),
      collegas: q('SELECT id, naam FROM gebruikers WHERE actief = 1 ORDER BY naam').all(),
      soorten: SOORTEN,
    };
  }

  const r = []; // [methode, patroon, handler, opties]
  const route = (methode, pad, handler, opties = {}) => {
    const patroon = new RegExp('^' + pad.replace(/:(\w+)/g, '(?<$1>\\d+)') + '$');
    r.push({ methode, patroon, handler, ...opties });
  };

  // ================= Inloggen =================
  route('POST', '/api/login', async (ctx) => {
    const t = Date.now();
    const p = pogingen.get(ctx.ip);
    if (p && p.tot > t && p.aantal >= 20) throw new Fout(429, 'Te veel inlogpogingen vanaf dit apparaat. Probeer het over een kwartier opnieuw.');
    const naam = tekst(ctx.body.gebruikersnaam, 80);
    const wachtwoord = String(ctx.body.wachtwoord ?? '').slice(0, 256);
    const g = q('SELECT * FROM gebruikers WHERE gebruikersnaam = ?').get(naam);
    const mislukt = (reden) => {
      const huidig = p && p.tot > t ? p : { aantal: 0, tot: t + 15 * 60000 };
      huidig.aantal += 1;
      pogingen.set(ctx.ip, huidig);
      audit(ctx, 'inloggen mislukt', 'gebruiker', g?.id ?? null, `${naam}: ${reden}`);
      throw new Fout(401, 'Gebruikersnaam of wachtwoord klopt niet.');
    };
    if (!g || !g.actief) {
      await bev.controleerWachtwoord(wachtwoord, await dummyHash); // gelijke reactietijd, verklapt niet of een account bestaat
      mislukt('onbekend of inactief account');
    }
    if (g.geblokkeerd_tot > t) {
      audit(ctx, 'inloggen geblokkeerd', 'gebruiker', g.id, naam);
      throw new Fout(423, `Dit account is tijdelijk geblokkeerd na te veel pogingen. Probeer het over ${Math.ceil((g.geblokkeerd_tot - t) / 60000)} minuten opnieuw of vraag de beheerder om een nieuw wachtwoord.`);
    }
    if (!(await bev.controleerWachtwoord(wachtwoord, g.wachtwoord))) {
      const aantal = g.mislukt + 1;
      if (aantal >= config.maxMislukt) q('UPDATE gebruikers SET mislukt = 0, geblokkeerd_tot = ? WHERE id = ?').run(t + config.blokkadeMin * 60000, g.id);
      else q('UPDATE gebruikers SET mislukt = ? WHERE id = ?').run(aantal, g.id);
      mislukt('onjuist wachtwoord');
    }
    const token = bev.willekeurig(32);
    const csrf = bev.willekeurig(24);
    q('INSERT INTO sessies(token, gebruiker_id, csrf, gestart, actief) VALUES (?,?,?,?,?)').run(bev.sha256(token), g.id, csrf, t, t);
    q('UPDATE gebruikers SET mislukt = 0, geblokkeerd_tot = 0, laatst_ingelogd = ? WHERE id = ?').run(nu(), g.id);
    q('DELETE FROM sessies WHERE actief < ?').run(t - config.sessieMaxUur * 3600000);
    ctx.gebruiker = gebruikerUit(g);
    audit(ctx, 'ingelogd', 'gebruiker', g.id);
    ctx.zetSessie(token);
    return { gebruiker: ctx.gebruiker, csrf, basis: g.moet_wijzigen ? null : basis() };
  }, { open: true });

  route('GET', '/api/ik', (ctx) => ({
    gebruiker: ctx.gebruiker, csrf: ctx.sessie.csrf, basis: ctx.gebruiker.moet_wijzigen ? null : basis(),
  }), { ookBijWijzigen: true });

  route('POST', '/api/logout', (ctx) => {
    q('DELETE FROM sessies WHERE token = ?').run(ctx.sessie.hash);
    audit(ctx, 'uitgelogd', 'gebruiker', ctx.gebruiker.id);
    ctx.zetSessie('');
    return { ok: true };
  }, { ookBijWijzigen: true });

  route('POST', '/api/wachtwoord', async (ctx) => {
    const g = q('SELECT * FROM gebruikers WHERE id = ?').get(ctx.gebruiker.id);
    const nieuw = String(ctx.body.nieuw ?? '');
    if (!(await bev.controleerWachtwoord(String(ctx.body.huidig ?? ''), g.wachtwoord))) throw new Fout(400, 'Je huidige wachtwoord klopt niet.');
    if (nieuw.length < config.minWachtwoord) throw new Fout(400, `Kies een wachtwoord van minstens ${config.minWachtwoord} tekens. Een zin van een paar woorden werkt goed.`);
    if (nieuw.length > 256) throw new Fout(400, 'Dit wachtwoord is te lang.');
    if (nieuw === ctx.body.huidig || nieuw.toLowerCase().includes(g.gebruikersnaam.toLowerCase())) throw new Fout(400, 'Kies een ander wachtwoord dan je huidige, zonder je gebruikersnaam erin.');
    q('UPDATE gebruikers SET wachtwoord = ?, moet_wijzigen = 0 WHERE id = ?').run(await bev.hashWachtwoord(nieuw), g.id);
    q('DELETE FROM sessies WHERE gebruiker_id = ? AND token <> ?').run(g.id, ctx.sessie.hash);
    audit(ctx, 'wachtwoord gewijzigd', 'gebruiker', g.id);
    return { ok: true, basis: basis() };
  }, { ookBijWijzigen: true });

  // ================= Live =================
  route('GET', '/api/live', (ctx) => {
    live.verbind(ctx.res, ctx.gebruiker);
    return undefined; // verbinding blijft open
  }, { stroom: true });

  route('POST', '/api/aanwezig', (ctx) => {
    const id = geheel(ctx.body.dossier_id, 1, 1e12);
    if (id) haalDossier(ctx, id);
    live.kijktNaar(ctx.gebruiker.id, id);
    return { ok: true };
  });

  // ================= Startscherm (Portal) =================
  route('GET', '/api/start', (ctx) => {
    const g = ctx.gebruiker;
    const f = dossierFilter(g);
    const mijnAfspraken = q(`SELECT a.*, d.naam_v FROM afspraken a LEFT JOIN dossiers d ON d.id = a.dossier_id
        WHERE a.eigenaar_id = ? AND a.status = 'open' ORDER BY a.deadline IS NULL, a.deadline, a.id LIMIT 100`).all(g.id)
      .map((a) => afspraakUit(a, a.naam_v ? kluis.ontsleutel(a.naam_v) : ''));
    const wachtend = q(`SELECT d.* FROM dossiers d WHERE ${f.sql} AND d.soort = 'individueel' AND d.status = 'aangemeld'
        AND NOT EXISTS (SELECT 1 FROM contacten c WHERE c.dossier_id = d.id) ORDER BY d.aangemeld_op LIMIT 50`).all(...f.p)
      .map((d) => ({
        id: d.id, naam: kluis.ontsleutel(d.naam_v), kern: d.kern, hoofdactiviteit_id: d.hoofdactiviteit_id, dienst_id: d.dienst_id,
        team_id: d.team_id, aangemeld_op: d.aangemeld_op,
        dagen: Math.max(0, Math.round((Date.parse(vandaag()) - Date.parse(d.aangemeld_op)) / 86400000)),
      }));
    const recent = g.rol === 'beheerder' ? [] : q(`SELECT d.* FROM dossiers d WHERE d.eigenaar_id = ? AND d.status <> 'afgesloten'
        ORDER BY d.gewijzigd DESC LIMIT 6`).all(g.id)
      .map((d) => ({ id: d.id, naam: kluis.ontsleutel(d.naam_v), soort: d.soort, kern: d.kern, hoofdactiviteit_id: d.hoofdactiviteit_id, dienst_id: d.dienst_id }));
    // Lopende dossiers van mijzelf waar al een tijd geen contact is geweest: zo raakt niemand uit beeld.
    const grens = new Date(Date.parse(vandaag()) - STIL_NA_DAGEN * 86400000).toISOString().slice(0, 10);
    const stil = g.rol === 'beheerder' ? [] : q(`SELECT d.*, (SELECT MAX(datum) FROM contacten c WHERE c.dossier_id = d.id) laatste
        FROM dossiers d WHERE d.eigenaar_id = ? AND d.soort = 'individueel' AND d.status = 'actief'
        AND COALESCE((SELECT MAX(datum) FROM contacten c WHERE c.dossier_id = d.id), d.aangemeld_op) < ?
        ORDER BY laatste LIMIT 50`).all(g.id, grens)
      .map((d) => ({
        id: d.id, naam: kluis.ontsleutel(d.naam_v), kern: d.kern, hoofdactiviteit_id: d.hoofdactiviteit_id, dienst_id: d.dienst_id,
        laatste: d.laatste, dagen: Math.round((Date.parse(vandaag()) - Date.parse(d.laatste || d.aangemeld_op)) / 86400000),
      }));
    const maandag = new Date(Date.parse(vandaag()) - ((new Date(vandaag()).getDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
    const tel = (sql, ...p) => q(sql).get(...p).n;
    const mijn = g.rol === 'beheerder' ? null : {
      lopend: tel("SELECT COUNT(*) n FROM dossiers WHERE eigenaar_id = ? AND status <> 'afgesloten'", g.id),
      contactenWeek: tel('SELECT COUNT(*) n FROM contacten WHERE auteur_id = ? AND datum >= ?', g.id, maandag),
      afsprakenOpen: mijnAfspraken.length,
      afsprakenTeLaat: mijnAfspraken.filter((a) => a.deadline && a.deadline < vandaag()).length,
    };
    return {
      afspraken: mijnAfspraken, wachtend, recent, stil, mijn, stilNaDagen: STIL_NA_DAGEN,
      berichten: q(`SELECT b.id, b.titel, b.tekst, b.aangemaakt, u.naam auteur FROM berichten b JOIN gebruikers u ON u.id = b.auteur_id
        ORDER BY b.id DESC LIMIT 5`).all(),
      feed: q(`SELECT a.tijd, u.naam || ' ' || a.tekst tekst FROM activiteit a JOIN gebruikers u ON u.id = a.gebruiker_id
        ORDER BY a.id DESC LIMIT 15`).all(),
      leveringen: g.rol === 'medewerker' ? [] : q(`SELECT * FROM leveringen WHERE geleverd_op IS NULL AND datum IS NOT NULL
        ORDER BY datum LIMIT 3`).all(),
    };
  });

  // ================= Dossiers =================
  route('GET', '/api/dossiers', (ctx) => {
    const g = ctx.gebruiker;
    const f = dossierFilter(g);
    const waar = [f.sql];
    const p = [...f.p];
    const zoek = (ctx.url.searchParams.get('zoek') || '').trim().toLowerCase();
    const status = ctx.url.searchParams.get('status') || 'open';
    if (ctx.url.searchParams.get('mijn') === '1') { waar.push('d.eigenaar_id = ?'); p.push(g.id); }
    if (status === 'open') waar.push("d.status <> 'afgesloten'");
    else if (status === 'afgesloten') waar.push("d.status = 'afgesloten'");
    const soort = ctx.url.searchParams.get('soort');
    if (soort === 'individueel' || soort === 'collectief') { waar.push('d.soort = ?'); p.push(soort); }
    const team = geheel(ctx.url.searchParams.get('team'), 1, 1e9);
    if (team) { waar.push('d.team_id = ?'); p.push(team); }
    const dienst = geheel(ctx.url.searchParams.get('dienst'), 1, 1e9);
    if (dienst) { waar.push('d.dienst_id = ?'); p.push(dienst); }
    const rijen = q(`SELECT d.*,
        (SELECT MAX(datum) FROM contacten c WHERE c.dossier_id = d.id) laatste_contact,
        (SELECT COUNT(*) FROM afspraken a WHERE a.dossier_id = d.id AND a.status = 'open') open_afspraken
        FROM dossiers d WHERE ${waar.join(' AND ')} ORDER BY d.gewijzigd DESC`).all(...p);
    const uit = [];
    for (const d of rijen) {
      const naam = kluis.ontsleutel(d.naam_v);
      if (zoek && !`${naam} ${d.kern}`.toLowerCase().includes(zoek)) continue;
      uit.push({
        id: d.id, soort: d.soort, naam, kern: d.kern, hoofdactiviteit_id: d.hoofdactiviteit_id, dienst_id: d.dienst_id, team_id: d.team_id, status: d.status,
        eigenaar_id: d.eigenaar_id, aangemeld_op: d.aangemeld_op, laatste_contact: d.laatste_contact, open_afspraken: d.open_afspraken,
      });
      if (uit.length >= 300) break;
    }
    return { dossiers: uit };
  });

  function leesDossier(b, ctx, bestaand = null) {
    const soort = bestaand ? bestaand.soort : keuze(b.soort, ['individueel', 'collectief'], 'Soort dossier');
    // De medewerker kiest een dienst; de hoofdactiviteit en het team volgen daaruit.
    const g = ctx.gebruiker;
    const dienstId = geheel(b.dienst_id, 1, 1e9, { naam: 'Dienst' });
    const dienst = dienstId ? q('SELECT * FROM diensten WHERE id = ?').get(dienstId) : null;
    const ongewijzigd = !!bestaand && bestaand.dienst_id === dienstId;
    if (!dienst || (!dienst.actief && !ongewijzigd)) throw new Fout(400, 'Kies een dienst.');
    const teams = alleTeams().filter((t) => t.actief && t.diensten.includes(dienst.id));
    const eigen = teams.filter((t) => g.teams.includes(t.id));
    if (g.rol === 'medewerker' && !eigen.length && !ongewijzigd) throw new Fout(403, 'Je kunt alleen registreren voor de diensten van je eigen team.');
    let teamId = geheel(b.team_id, 1, 1e9, { naam: 'Team' });
    if (teamId) {
      const magTeam = g.rol === 'coordinator' ? teams.some((t) => t.id === teamId) : eigen.some((t) => t.id === teamId);
      if (!magTeam && !(bestaand && bestaand.team_id === teamId && ongewijzigd)) throw new Fout(400, 'Dit team levert deze dienst niet, of je zit niet in dit team.');
    } else if (ongewijzigd) teamId = bestaand.team_id;
    else teamId = (eigen[0] || teams[0] || { id: null }).id;
    const jaar = new Date().getFullYear();
    return {
      soort, hoofdactiviteit_id: dienst.hoofdactiviteit_id, dienst_id: dienst.id, team_id: teamId,
      naam: tekst(b.naam, 200, { verplicht: true, naam: 'Naam' }),
      geboortejaar: soort === 'individueel' ? geheel(b.geboortejaar, 1900, jaar, { naam: 'Geboortejaar' }) : null,
      contact: tekst(b.contact, 300),
      vraag: tekst(b.vraag, 4000),
      doel: tekst(b.doel, 2000),
      netwerk: tekst(b.netwerk, 2000),
      letop: tekst(b.letop, 300),
      onderwerpen: soort === 'individueel' ? lijst(b.onderwerpen).slice(0, 12) : [],
      meervoudig: soort === 'individueel' && (b.meervoudig === true || b.meervoudig === 1 || b.meervoudig === '1') ? 1 : 0,
      kern: tekst(b.kern, 120),
      doelgroep: tekst(b.doelgroep, 120),
      verwezen_door: tekst(b.verwezen_door, 120),
      aangemeld_op: datum(b.aangemeld_op, { naam: 'Datum aanmelding' }) || (bestaand ? bestaand.aangemeld_op : vandaag()),
    };
  }

  route('POST', '/api/dossiers', (ctx) => {
    eisRol(ctx, 'medewerker', 'coordinator');
    const d = leesDossier(ctx.body, ctx);
    if (d.aangemeld_op > vandaag()) throw new Fout(400, 'De datum van aanmelding kan niet in de toekomst liggen.');
    const t = nu();
    const id = q(`INSERT INTO dossiers(soort, hoofdactiviteit_id, dienst_id, team_id, naam_v, geboortejaar, contact_v, vraag_v, doel_v, netwerk_v, letop_v,
        onderwerpen, meervoudig, kern, doelgroep, verwezen_door,
        eigenaar_id, status, aangemeld_op, aangemaakt, gewijzigd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(d.soort, d.hoofdactiviteit_id, d.dienst_id, d.team_id, kluis.versleutel(d.naam), d.geboortejaar, kluis.versleutel(d.contact), kluis.versleutel(d.vraag),
        kluis.versleutel(d.doel), kluis.versleutel(d.netwerk), kluis.versleutel(d.letop), JSON.stringify(d.onderwerpen), d.meervoudig,
        d.kern, d.doelgroep, d.verwezen_door, ctx.gebruiker.id, d.soort === 'collectief' ? 'actief' : 'aangemeld', d.aangemeld_op, t, t).lastInsertRowid;
    audit(ctx, 'dossier aangemaakt', 'dossier', Number(id));
    const nieuw = q('SELECT * FROM dossiers WHERE id = ?').get(id);
    sein('dossier', { dossier: nieuw, door: ctx.gebruiker, tekstRegel: d.soort === 'individueel' ? 'heeft een nieuwe aanmelding vastgelegd' : 'heeft een nieuwe groep of activiteit aangemaakt' });
    return { dossier: dossierUit(nieuw) };
  });

  route('GET', '/api/dossiers/:id', (ctx) => {
    const d = haalDossier(ctx, ctx.params.id);
    audit(ctx, 'dossier ingezien', 'dossier', d.id);
    return {
      dossier: dossierUit(d),
      contacten: q('SELECT * FROM contacten WHERE dossier_id = ? ORDER BY datum DESC, id DESC').all(d.id).map(contactUit),
      afspraken: q(`SELECT * FROM afspraken WHERE dossier_id = ? ORDER BY status <> 'open', deadline IS NULL, deadline, id`).all(d.id).map((a) => afspraakUit(a)),
    };
  });

  route('PUT', '/api/dossiers/:id', (ctx) => {
    const oud = haalDossier(ctx, ctx.params.id);
    if (Number(ctx.body.versie) !== oud.versie) throw new Fout(409, 'Een collega heeft dit dossier zojuist gewijzigd. De nieuwste versie is geladen; controleer je wijziging en sla opnieuw op.', 'versie');
    const d = leesDossier(ctx.body, ctx, oud);
    let eigenaar = oud.eigenaar_id;
    const nieuweEigenaar = geheel(ctx.body.eigenaar_id, 1, 1e9);
    if (nieuweEigenaar && nieuweEigenaar !== eigenaar) {
      if (!q("SELECT 1 FROM gebruikers WHERE id = ? AND actief = 1 AND rol <> 'beheerder'").get(nieuweEigenaar)) throw new Fout(400, 'Onbekende collega.');
      eigenaar = nieuweEigenaar;
    }
    q(`UPDATE dossiers SET hoofdactiviteit_id = ?, dienst_id = ?, team_id = ?, naam_v = ?, geboortejaar = ?, contact_v = ?, vraag_v = ?,
        doel_v = ?, netwerk_v = ?, letop_v = ?, onderwerpen = ?, meervoudig = ?, kern = ?, doelgroep = ?,
        verwezen_door = ?, aangemeld_op = ?, eigenaar_id = ?, versie = versie + 1, gewijzigd = ? WHERE id = ?`)
      .run(d.hoofdactiviteit_id, d.dienst_id, d.team_id, kluis.versleutel(d.naam), d.geboortejaar, kluis.versleutel(d.contact), kluis.versleutel(d.vraag),
        kluis.versleutel(d.doel), kluis.versleutel(d.netwerk), kluis.versleutel(d.letop), JSON.stringify(d.onderwerpen), d.meervoudig, d.kern,
        d.doelgroep, d.verwezen_door, d.aangemeld_op, eigenaar, nu(), oud.id);
    audit(ctx, 'dossier gewijzigd', 'dossier', oud.id);
    const nieuw = q('SELECT * FROM dossiers WHERE id = ?').get(oud.id);
    sein('dossier', { dossier: nieuw, door: ctx.gebruiker });
    return { dossier: dossierUit(nieuw) };
  });

  route('POST', '/api/dossiers/:id/afsluiten', (ctx) => {
    const d = haalDossier(ctx, ctx.params.id);
    if (d.status === 'afgesloten') throw new Fout(400, 'Dit dossier is al afgesloten.');
    const reden = tekst(ctx.body.reden, 200, { verplicht: true, naam: 'Reden van afsluiten' });
    const score = geheel(ctx.body.score, 1, 5, { naam: 'Score' });
    const ervaring = tekst(ctx.body.ervaring, 1000);
    const resultaat = ctx.body.resultaat ? keuze(ctx.body.resultaat, RESULTATEN, 'Resultaat') : '';
    const vervolg = ctx.body.vervolg ? keuze(ctx.body.vervolg, VERVOLGEN, 'Vervolg') : '';
    transactie(db, () => {
      q(`UPDATE dossiers SET status = 'afgesloten', afgesloten_op = ?, afsluitreden = ?, resultaat = ?, vervolg = ?, versie = versie + 1, gewijzigd = ? WHERE id = ?`)
        .run(vandaag(), reden, resultaat, vervolg, nu(), d.id);
      // De ervaring wordt los van het dossier bewaard: wel bruikbaar voor de verantwoording, niet herleidbaar.
      if (score || ervaring) {
        q('INSERT INTO ervaringen(datum, soort, hoofdactiviteit_id, score, tekst, aangemaakt) VALUES (?,?,?,?,?,?)')
          .run(vandaag(), 'inwoner', d.hoofdactiviteit_id, score, ervaring, nu());
      }
    });
    audit(ctx, 'dossier afgesloten', 'dossier', d.id, reden);
    sein('dossier', { dossier: d, door: ctx.gebruiker, tekstRegel: 'heeft een dossier afgesloten' });
    return { ok: true };
  });

  // Overdracht bij afwezigheid of vertrek: alle lopende dossiers en open afspraken van de ene collega naar de andere.
  route('POST', '/api/overdracht', (ctx) => {
    eisRol(ctx, 'coordinator');
    const van = geheel(ctx.body.van, 1, 1e9, { naam: 'Van' });
    const naar = geheel(ctx.body.naar, 1, 1e9, { naam: 'Naar' });
    if (!van || !naar || van === naar) throw new Fout(400, 'Kies twee verschillende collega\'s.');
    const ontvanger = q("SELECT id, naam, teams FROM gebruikers WHERE id = ? AND actief = 1 AND rol <> 'beheerder'").get(naar);
    if (!ontvanger || !q('SELECT 1 FROM gebruikers WHERE id = ?').get(van)) throw new Fout(400, 'Onbekende collega.');
    const metAfspraken = ctx.body.afspraken !== false;
    const uitkomst = transactie(db, () => {
      const dossiers = q("UPDATE dossiers SET eigenaar_id = ?, versie = versie + 1, gewijzigd = ? WHERE eigenaar_id = ? AND status <> 'afgesloten'")
        .run(naar, nu(), van).changes;
      const afspraken = metAfspraken
        ? q("UPDATE afspraken SET eigenaar_id = ? WHERE eigenaar_id = ? AND status = 'open'").run(naar, van).changes : 0;
      return { dossiers: Number(dossiers), afspraken: Number(afspraken) };
    });
    audit(ctx, 'dossiers overgedragen', 'gebruiker', van, `naar ${naar}: ${uitkomst.dossiers} dossiers, ${uitkomst.afspraken} afspraken`);
    sein('dossier', { door: ctx.gebruiker, tekstRegel: `heeft ${uitkomst.dossiers} dossiers overgedragen aan ${ontvanger.naam}` });
    return uitkomst;
  });

  route('POST', '/api/dossiers/:id/heropenen', (ctx) => {
    const d = haalDossier(ctx, ctx.params.id);
    if (d.status !== 'afgesloten') throw new Fout(400, 'Dit dossier is niet afgesloten.');
    q(`UPDATE dossiers SET status = 'actief', afgesloten_op = NULL, afsluitreden = '', resultaat = '', vervolg = '', versie = versie + 1, gewijzigd = ? WHERE id = ?`).run(nu(), d.id);
    audit(ctx, 'dossier heropend', 'dossier', d.id);
    sein('dossier', { dossier: d, door: ctx.gebruiker });
    return { ok: true };
  });

  // ================= Contactmomenten en gespreksverslagen =================
  function leesContact(b, d) {
    const c = {
      datum: datum(b.datum, { verplicht: true }),
      soort: keuze(b.soort, ALLE_SOORTEN, 'Soort contact'),
      duur_min: geheel(b.duur_min, 0, 1440, { naam: 'Duur' }),
      deelnemers: d.soort === 'collectief' ? geheel(b.deelnemers, 0, 100000, { naam: 'Aantal deelnemers', leeg: 0 }) : 1,
      kern: tekst(b.kern, 120),
      verslag: tekst(b.verslag, 20000, { naam: 'Het verslag' }),
      doorverwezen_naar: tekst(b.doorverwezen_naar, 120),
    };
    if (c.datum > vandaag()) throw new Fout(400, 'Een contactmoment kan niet in de toekomst liggen. Gebruik een afspraak voor een vervolg.');
    return c;
  }

  route('POST', '/api/dossiers/:id/contacten', (ctx) => {
    const d = haalDossier(ctx, ctx.params.id);
    if (d.status === 'afgesloten') throw new Fout(400, 'Dit dossier is afgesloten. Heropen het om verder te registreren.');
    const c = leesContact(ctx.body, d);
    const afspraken = (Array.isArray(ctx.body.afspraken) ? ctx.body.afspraken : []).slice(0, 25).map((a) => leesAfspraak(a, ctx));
    const t = nu();
    const id = transactie(db, () => {
      const contactId = q(`INSERT INTO contacten(dossier_id, datum, soort, duur_min, deelnemers, kern, verslag_v, doorverwezen_naar, auteur_id, aangemaakt, gewijzigd)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(d.id, c.datum, c.soort, c.duur_min, c.deelnemers, c.kern, kluis.versleutel(c.verslag), c.doorverwezen_naar, ctx.gebruiker.id, t, t).lastInsertRowid;
      for (const a of afspraken) voegAfspraakToe(a, ctx, d.id, contactId);
      // Het eerste contact maakt van een aanmelding automatisch een lopend dossier.
      q(`UPDATE dossiers SET status = CASE WHEN status = 'aangemeld' THEN 'actief' ELSE status END, gewijzigd = ? WHERE id = ?`).run(t, d.id);
      return Number(contactId);
    });
    audit(ctx, 'contact vastgelegd', 'dossier', d.id, `${c.soort}, ${afspraken.length} afspraken`);
    const soortTekst = SOORTEN.overleg.includes(c.soort) ? 'een overleg' : d.soort === 'collectief' ? 'een activiteit' : 'een gespreksverslag';
    sein('contact', { dossier: d, door: ctx.gebruiker, tekstRegel: `heeft ${soortTekst} vastgelegd${afspraken.length ? ` met ${afspraken.length} ${afspraken.length === 1 ? 'afspraak' : 'afspraken'}` : ''}` });
    return { id };
  });

  route('PUT', '/api/contacten/:id', (ctx) => {
    const oud = q('SELECT * FROM contacten WHERE id = ?').get(Number(ctx.params.id));
    if (!oud) throw new Fout(404, 'Verslag niet gevonden.');
    const d = haalDossier(ctx, oud.dossier_id);
    if (oud.auteur_id !== ctx.gebruiker.id && ctx.gebruiker.rol !== 'coordinator') throw new Fout(403, 'Alleen de schrijver of de coördinator kan dit verslag wijzigen.');
    if (Number(ctx.body.versie) !== oud.versie) throw new Fout(409, 'Dit verslag is zojuist door iemand anders gewijzigd. Open het opnieuw.', 'versie');
    const c = leesContact(ctx.body, d);
    q(`UPDATE contacten SET datum = ?, soort = ?, duur_min = ?, deelnemers = ?, kern = ?, verslag_v = ?, doorverwezen_naar = ?,
        versie = versie + 1, gewijzigd = ? WHERE id = ?`)
      .run(c.datum, c.soort, c.duur_min, c.deelnemers, c.kern, kluis.versleutel(c.verslag), c.doorverwezen_naar, nu(), oud.id);
    audit(ctx, 'contact gewijzigd', 'dossier', d.id, `contact ${oud.id}`);
    sein('contact', { dossier: d, door: ctx.gebruiker });
    return { ok: true };
  });

  // ================= Afspraken =================
  route('GET', '/api/afspraken', (ctx) => {
    const g = ctx.gebruiker;
    const mijn = ctx.url.searchParams.get('mijn') !== '0';
    const status = ctx.url.searchParams.get('status') === 'afgerond' ? "a.status <> 'open'" : "a.status = 'open'";
    const rijen = q(`SELECT a.*, d.naam_v, d.eigenaar_id d_eigenaar, d.team_id d_team FROM afspraken a
        LEFT JOIN dossiers d ON d.id = a.dossier_id WHERE ${status} ${mijn ? 'AND a.eigenaar_id = ?' : ''}
        ORDER BY a.deadline IS NULL, a.deadline, a.id LIMIT 1000`).all(...(mijn ? [g.id] : []));
    const uit = [];
    for (const a of rijen) {
      const d = a.dossier_id ? { id: a.dossier_id, eigenaar_id: a.d_eigenaar, team_id: a.d_team } : null;
      const magZien = magAfspraak(g, a, d);
      if (!magZien && a.eigenaar_id !== g.id) continue;
      // Een afspraak op jouw naam zie je altijd; de naam van het dossier alleen als je in dat dossier mag.
      uit.push(afspraakUit(a, magZien && a.naam_v ? kluis.ontsleutel(a.naam_v) : ''));
    }
    return { afspraken: uit.slice(0, 400) };
  });

  route('POST', '/api/afspraken', (ctx) => {
    eisRol(ctx, 'medewerker', 'coordinator');
    const dossierId = geheel(ctx.body.dossier_id, 1, 1e12);
    const d = dossierId ? haalDossier(ctx, dossierId) : null;
    const a = leesAfspraak(ctx.body, ctx);
    const id = Number(voegAfspraakToe(a, ctx, d ? d.id : null, null));
    audit(ctx, 'afspraak vastgelegd', 'afspraak', id);
    sein('afspraak', { dossier: d, door: ctx.gebruiker, tekstRegel: 'heeft een afspraak vastgelegd' });
    return { id };
  });

  route('PUT', '/api/afspraken/:id', (ctx) => {
    const oud = q('SELECT * FROM afspraken WHERE id = ?').get(Number(ctx.params.id));
    const d = oud?.dossier_id ? q('SELECT * FROM dossiers WHERE id = ?').get(oud.dossier_id) : null;
    if (!oud || !(magAfspraak(ctx.gebruiker, oud, d) || oud.eigenaar_id === ctx.gebruiker.id)) throw new Fout(404, 'Afspraak niet gevonden.');
    const b = ctx.body;
    if (b.status !== undefined) {
      const status = keuze(b.status, ['open', 'nagekomen', 'vervallen'], 'Status');
      q('UPDATE afspraken SET status = ?, afgerond_op = ? WHERE id = ?').run(status, status === 'open' ? null : nu(), oud.id);
      audit(ctx, `afspraak ${status}`, 'afspraak', oud.id);
    }
    if (b.tekst !== undefined) {
      const a = leesAfspraak(b, ctx);
      q('UPDATE afspraken SET tekst_v = ?, eigenaar_id = ?, wie_extern = ?, deadline = ? WHERE id = ?')
        .run(kluis.versleutel(a.tekst), a.eigenaar_id, a.wie_extern, a.deadline, oud.id);
      audit(ctx, 'afspraak gewijzigd', 'afspraak', oud.id);
    }
    sein('afspraak', { dossier: d, door: ctx.gebruiker, tekstRegel: b.status === 'nagekomen' ? 'heeft een afspraak afgerond' : '' });
    return { ok: true };
  });

  // ================= Signalen en ervaringen =================
  route('GET', '/api/signalen', () => ({
    signalen: q(`SELECT s.*, u.naam auteur FROM signalen s JOIN gebruikers u ON u.id = s.auteur_id ORDER BY s.datum DESC, s.id DESC LIMIT 200`).all(),
  }));

  route('POST', '/api/signalen', (ctx) => {
    eisRol(ctx, 'medewerker', 'coordinator');
    const b = ctx.body;
    const activiteit = geheel(b.hoofdactiviteit_id, 1, 1e9);
    if (!activiteit || !activiteitBestaat(activiteit)) throw new Fout(400, 'Kies een hoofdactiviteit.');
    const id = Number(q(`INSERT INTO signalen(datum, hoofdactiviteit_id, kern, aard, wat, actie, vraag, auteur_id, aangemaakt) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(datum(b.datum) || vandaag(), activiteit, tekst(b.kern, 120), tekst(b.aard, 120),
        tekst(b.wat, 2000, { verplicht: true, naam: 'Wat je ziet' }), tekst(b.actie, 2000), tekst(b.vraag, 2000), ctx.gebruiker.id, nu()).lastInsertRowid);
    audit(ctx, 'signaal gemeld', 'signaal', id);
    sein('signaal', { door: ctx.gebruiker, tekstRegel: 'heeft een signaal gemeld' });
    return { id };
  });

  route('POST', '/api/ervaringen', (ctx) => {
    eisRol(ctx, 'medewerker', 'coordinator');
    const b = ctx.body;
    const activiteit = geheel(b.hoofdactiviteit_id, 1, 1e9);
    if (!activiteit || !activiteitBestaat(activiteit)) throw new Fout(400, 'Kies een hoofdactiviteit.');
    const score = geheel(b.score, 1, 5, { naam: 'Score' });
    const ervaring = tekst(b.tekst, 1000);
    if (!score && !ervaring) throw new Fout(400, 'Vul een score of een toelichting in.');
    const id = Number(q('INSERT INTO ervaringen(datum, soort, hoofdactiviteit_id, score, tekst, partner, aangemaakt) VALUES (?,?,?,?,?,?,?)')
      .run(datum(b.datum) || vandaag(), keuze(b.soort, ['inwoner', 'partner'], 'Soort'), activiteit, score, ervaring, tekst(b.partner, 120), nu()).lastInsertRowid);
    audit(ctx, 'ervaring vastgelegd', 'ervaring', id);
    sein('ervaring');
    return { id };
  });

  // ================= Mededelingen =================
  route('POST', '/api/berichten', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const id = Number(q('INSERT INTO berichten(titel, tekst, auteur_id, aangemaakt) VALUES (?,?,?,?)')
      .run(tekst(ctx.body.titel, 120, { verplicht: true, naam: 'Titel' }), tekst(ctx.body.tekst, 2000, { verplicht: true, naam: 'Tekst' }), ctx.gebruiker.id, nu()).lastInsertRowid);
    audit(ctx, 'mededeling geplaatst', 'bericht', id);
    sein('bericht', { door: ctx.gebruiker, tekstRegel: 'heeft een mededeling geplaatst' });
    return { id };
  });
  route('DELETE', '/api/berichten/:id', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    q('DELETE FROM berichten WHERE id = ?').run(Number(ctx.params.id));
    audit(ctx, 'mededeling verwijderd', 'bericht', Number(ctx.params.id));
    sein('bericht');
    return { ok: true };
  });

  // ================= De opdracht van de gemeente =================
  const opdrachtVolledig = () => ({
    opdracht: opdracht(),
    hoofdactiviteiten: q('SELECT * FROM hoofdactiviteiten ORDER BY volgorde, id').all(),
    diensten: alleDiensten(),
    themas: q('SELECT * FROM themas ORDER BY volgorde, id').all().map((t) => ({ ...t, indicatoren: JSON.parse(t.indicatoren) })),
    leveringen: q('SELECT * FROM leveringen ORDER BY datum IS NULL, datum, id').all(),
    indicatoren: INDICATOREN,
  });

  route('GET', '/api/opdracht', () => opdrachtVolledig());

  function leesOpdracht(b, oud) {
    return {
      naam: tekst(b.naam ?? oud.naam, 200),
      opdrachtgever: tekst(b.opdrachtgever ?? oud.opdrachtgever, 200),
      jaar: geheel(b.jaar ?? oud.jaar, 2000, 2100, { naam: 'Jaar', leeg: oud.jaar }),
      status: keuze(b.status ?? oud.status, ['concept', 'definitief'], 'Status'),
      bandbreedte_pct: Math.min(100, Math.max(0, Number(b.bandbreedte_pct ?? oud.bandbreedte_pct) || 0)),
      bandbreedte_basis: keuze(b.bandbreedte_basis ?? oud.bandbreedte_basis, ['hoofdactiviteit', 'totaal'], 'Bandbreedte'),
      kernen: lijst(b.kernen ?? oud.kernen),
      doelgroepen: lijst(b.doelgroepen ?? oud.doelgroepen),
      partners: lijst(b.partners ?? oud.partners),
      signaalsoorten: lijst(b.signaalsoorten ?? oud.signaalsoorten),
      onderwerpen: lijst(b.onderwerpen ?? oud.onderwerpen),
    };
  }
  function leesActiviteit(b) {
    return {
      naam: tekst(b.naam, 120, { verplicht: true, naam: 'Naam van de hoofdactiviteit' }),
      doel: tekst(b.doel, 1000), prioriteit: tekst(b.prioriteit, 1000),
      budget: Math.max(0, Number(b.budget) || 0),
    };
  }

  route('PUT', '/api/opdracht', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    bewaarInstelling('opdracht', leesOpdracht(ctx.body, opdracht()));
    audit(ctx, 'opdracht gewijzigd', 'opdracht');
    sein('opdracht', { door: ctx.gebruiker });
    return opdrachtVolledig();
  });

  route('POST', '/api/hoofdactiviteiten', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const a = leesActiviteit(ctx.body);
    if (q('SELECT 1 FROM hoofdactiviteiten WHERE naam = ?').get(a.naam)) throw new Fout(400, 'Er bestaat al een hoofdactiviteit met deze naam.');
    const volgorde = q('SELECT COALESCE(MAX(volgorde), 0) + 1 v FROM hoofdactiviteiten').get().v;
    q('INSERT INTO hoofdactiviteiten(naam, doel, prioriteit, budget, volgorde) VALUES (?,?,?,?,?)').run(a.naam, a.doel, a.prioriteit, a.budget, volgorde);
    zorgVoorDiensten();
    audit(ctx, 'hoofdactiviteit toegevoegd', 'opdracht', null, a.naam);
    sein('opdracht', { door: ctx.gebruiker });
    return opdrachtVolledig();
  });

  route('PUT', '/api/hoofdactiviteiten/:id', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const a = leesActiviteit(ctx.body);
    const id = Number(ctx.params.id);
    if (q('SELECT 1 FROM hoofdactiviteiten WHERE naam = ? AND id <> ?').get(a.naam, id)) throw new Fout(400, 'Er bestaat al een hoofdactiviteit met deze naam.');
    q('UPDATE hoofdactiviteiten SET naam = ?, doel = ?, prioriteit = ?, budget = ?, actief = ? WHERE id = ?')
      .run(a.naam, a.doel, a.prioriteit, a.budget, ctx.body.actief === false ? 0 : 1, id);
    audit(ctx, 'hoofdactiviteit gewijzigd', 'opdracht', id, a.naam);
    sein('opdracht', { door: ctx.gebruiker });
    return opdrachtVolledig();
  });

  // Inrichting in één keer laden vanuit een bestand (bijvoorbeeld na een nieuwe beschikking).
  // Bestaande hoofdactiviteiten met dezelfde naam blijven gekoppeld aan hun dossiers.
  route('POST', '/api/opdracht/import', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const b = ctx.body;
    const nieuw = leesOpdracht(b.opdracht || {}, opdracht());
    const activiteiten = (Array.isArray(b.hoofdactiviteiten) ? b.hoofdactiviteiten : []).slice(0, 50).map(leesActiviteit);
    const themas = (Array.isArray(b.themas) ? b.themas : []).slice(0, 30).map((t) => ({
      naam: tekst(t.naam, 120, { verplicht: true, naam: 'Naam van het thema' }), toelichting: tekst(t.toelichting, 1000),
      indicatoren: lijst(t.indicatoren).filter((i) => INDICATOREN[i]),
    }));
    const leveringen = (Array.isArray(b.leveringen) ? b.leveringen : []).slice(0, 100).map((l) => ({
      datum: datum(l.datum), moment: tekst(l.moment, 120), omschrijving: tekst(l.omschrijving, 1000, { verplicht: true, naam: 'Omschrijving van de levering' }),
      overleg: tekst(l.overleg, 200),
    }));
    const diensten = (Array.isArray(b.diensten) ? b.diensten : []).slice(0, 200).map((d) => ({
      naam: tekst(d.naam, 120, { verplicht: true, naam: 'Naam van de dienst' }), hoofdactiviteit: tekst(d.hoofdactiviteit, 120, { verplicht: true, naam: 'Hoofdactiviteit van de dienst' }),
      omschrijving: tekst(d.omschrijving, 500),
    }));
    const teams = (Array.isArray(b.teams) ? b.teams : []).slice(0, 100).map((t) => ({
      naam: tekst(t.naam, 120, { verplicht: true, naam: 'Naam van het team' }), omschrijving: tekst(t.omschrijving, 500), diensten: lijst(t.diensten),
    }));
    transactie(db, () => {
      bewaarInstelling('opdracht', nieuw);
      activiteiten.forEach((a, i) => {
        q(`INSERT INTO hoofdactiviteiten(naam, doel, prioriteit, budget, volgorde, actief) VALUES (?,?,?,?,?,1)
           ON CONFLICT(naam) DO UPDATE SET doel = excluded.doel, prioriteit = excluded.prioriteit, budget = excluded.budget, volgorde = excluded.volgorde, actief = 1`)
          .run(a.naam, a.doel, a.prioriteit, a.budget, i + 1);
      });
      if (b.themas) {
        q('DELETE FROM themas').run();
        themas.forEach((t, i) => q('INSERT INTO themas(naam, toelichting, indicatoren, volgorde) VALUES (?,?,?,?)').run(t.naam, t.toelichting, JSON.stringify(t.indicatoren), i + 1));
      }
      if (b.leveringen) {
        q('DELETE FROM leveringen WHERE geleverd_op IS NULL').run();
        for (const l of leveringen) q('INSERT INTO leveringen(datum, moment, omschrijving, overleg) VALUES (?,?,?,?)').run(l.datum, l.moment, l.omschrijving, l.overleg);
      }
      // Diensten en teams: op naam bijwerken, zodat bestaande dossiers en medewerkers gekoppeld blijven.
      diensten.forEach((d, i) => {
        const h = q('SELECT id FROM hoofdactiviteiten WHERE naam = ?').get(d.hoofdactiviteit);
        if (!h) throw new Fout(400, `De dienst "${d.naam}" verwijst naar een onbekende hoofdactiviteit: ${d.hoofdactiviteit}.`);
        q(`INSERT INTO diensten(naam, hoofdactiviteit_id, omschrijving, volgorde, actief) VALUES (?,?,?,?,1)
           ON CONFLICT(naam) DO UPDATE SET hoofdactiviteit_id = excluded.hoofdactiviteit_id, omschrijving = excluded.omschrijving, volgorde = excluded.volgorde, actief = 1`)
          .run(d.naam, h.id, d.omschrijving, i + 1);
      });
      zorgVoorDiensten();
      for (const t of teams) {
        const dienstIds = t.diensten.map((naam) => {
          const d = q('SELECT id FROM diensten WHERE naam = ?').get(naam);
          if (!d) throw new Fout(400, `Het team "${t.naam}" verwijst naar een onbekende dienst: ${naam}.`);
          return d.id;
        });
        q(`INSERT INTO teams(naam, omschrijving, diensten, actief) VALUES (?,?,?,1)
           ON CONFLICT(naam) DO UPDATE SET omschrijving = excluded.omschrijving, diensten = excluded.diensten, actief = 1`)
          .run(t.naam, t.omschrijving, JSON.stringify(dienstIds));
      }
      zorgVoorTeams();
    });
    audit(ctx, 'opdracht geladen uit bestand', 'opdracht', null, `${activiteiten.length} hoofdactiviteiten, ${themas.length} thema's, ${leveringen.length} leveringen, ${diensten.length} diensten, ${teams.length} teams`);
    sein('opdracht', { door: ctx.gebruiker, tekstRegel: 'heeft de inrichting van de opdracht bijgewerkt' });
    return opdrachtVolledig();
  });

  route('GET', '/api/opdracht/export', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const v = opdrachtVolledig();
    return {
      opdracht: v.opdracht,
      hoofdactiviteiten: v.hoofdactiviteiten.filter((h) => h.actief).map(({ naam, doel, prioriteit, budget }) => ({ naam, doel, prioriteit, budget })),
      themas: v.themas.map(({ naam, toelichting, indicatoren }) => ({ naam, toelichting, indicatoren })),
      leveringen: v.leveringen.map(({ datum: d, moment, omschrijving, overleg }) => ({ datum: d, moment, omschrijving, overleg })),
      diensten: alleDiensten().filter((d) => d.actief).map((d) => ({
        naam: d.naam, hoofdactiviteit: v.hoofdactiviteiten.find((h) => h.id === d.hoofdactiviteit_id)?.naam || '', omschrijving: d.omschrijving,
      })),
      teams: alleTeams().filter((t) => t.actief).map((t) => ({
        naam: t.naam, omschrijving: t.omschrijving, diensten: alleDiensten().filter((d) => t.diensten.includes(d.id)).map((d) => d.naam),
      })),
    };
  });

  route('PUT', '/api/leveringen/:id', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    q('UPDATE leveringen SET geleverd_op = ?, notitie = ? WHERE id = ?')
      .run(ctx.body.geleverd ? vandaag() : null, tekst(ctx.body.notitie, 1000), Number(ctx.params.id));
    audit(ctx, ctx.body.geleverd ? 'levering afgevinkt' : 'levering heropend', 'levering', Number(ctx.params.id));
    sein('opdracht', { door: ctx.gebruiker });
    return opdrachtVolledig();
  });

  route('PUT', '/api/voortgang', (ctx) => {
    eisRol(ctx, 'coordinator');
    const b = ctx.body;
    const activiteit = geheel(b.hoofdactiviteit_id, 1, 1e9);
    if (!activiteit || !activiteitBestaat(activiteit)) throw new Fout(400, 'Onbekende hoofdactiviteit.');
    const periode = tekst(b.periode, 20, { verplicht: true, naam: 'Periode' });
    if (!/^\d{4}(-K[1-4])?$/.test(periode)) throw new Fout(400, 'Ongeldige periode.');
    const besteding = b.besteding === '' || b.besteding === null || b.besteding === undefined ? null : Math.max(0, Number(b.besteding) || 0);
    q(`INSERT INTO voortgang(hoofdactiviteit_id, periode, prioriteit, ontwikkelingen, besteding, verschuiving, door, bijgewerkt) VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT(hoofdactiviteit_id, periode) DO UPDATE SET prioriteit = excluded.prioriteit, ontwikkelingen = excluded.ontwikkelingen,
       besteding = excluded.besteding, verschuiving = excluded.verschuiving, door = excluded.door, bijgewerkt = excluded.bijgewerkt`)
      .run(activiteit, periode, tekst(b.prioriteit, 4000), tekst(b.ontwikkelingen, 4000), besteding, tekst(b.verschuiving, 4000), ctx.gebruiker.id, nu());
    audit(ctx, 'voortgang bijgewerkt', 'voortgang', activiteit, periode);
    sein('voortgang', { door: ctx.gebruiker });
    return { ok: true };
  });

  // ================= Teams en diensten =================
  // Elke hoofdactiviteit heeft minstens één dienst, anders valt er niets op te registreren.
  function zorgVoorDiensten() {
    for (const h of q('SELECT id, naam FROM hoofdactiviteiten WHERE actief = 1 ORDER BY volgorde, id').all()) {
      if (q('SELECT 1 FROM diensten WHERE hoofdactiviteit_id = ?').get(h.id)) continue;
      const naam = q('SELECT 1 FROM diensten WHERE naam = ?').get(h.naam) ? `${h.naam} (algemeen)` : h.naam;
      q('INSERT INTO diensten(naam, hoofdactiviteit_id, volgorde) VALUES (?,?,?)').run(naam, h.id, q('SELECT COALESCE(MAX(volgorde), 0) + 1 v FROM diensten').get().v);
    }
  }
  // Zijn er nog geen teams, dan krijgt elke hoofdactiviteit een eigen team als startpunt.
  function zorgVoorTeams() {
    if (q('SELECT 1 FROM teams').get()) return;
    for (const h of q('SELECT id, naam FROM hoofdactiviteiten WHERE actief = 1 ORDER BY volgorde, id').all()) {
      const dienstIds = q('SELECT id FROM diensten WHERE hoofdactiviteit_id = ? AND actief = 1').all(h.id).map((d) => d.id);
      q('INSERT INTO teams(naam, diensten) VALUES (?,?)').run(`Team ${h.naam}`, JSON.stringify(dienstIds));
    }
  }
  function ledenVan(teamId) {
    return q("SELECT id, naam, rol, teams FROM gebruikers WHERE actief = 1 AND rol <> 'beheerder' ORDER BY naam").all()
      .filter((u) => ids(u.teams).includes(teamId)).map(({ id, naam, rol }) => ({ id, naam, rol }));
  }

  // Wie zit in welk team en wat doet dat team? Met werkvoorraad voor wie in de dossiers van dat team mag.
  route('GET', '/api/teams', (ctx) => {
    const g = ctx.gebruiker;
    const t0 = vandaag();
    const teams = alleTeams().map((t) => {
      const magCijfers = g.rol === 'coordinator' || (g.rol === 'medewerker' && g.teams.includes(t.id));
      return {
        id: t.id, naam: t.naam, omschrijving: t.omschrijving, diensten: t.diensten, actief: t.actief, leden: ledenVan(t.id),
        cijfers: magCijfers ? {
          lopend: q("SELECT COUNT(*) n FROM dossiers WHERE team_id = ? AND status <> 'afgesloten'").get(t.id).n,
          wachtend: q(`SELECT COUNT(*) n FROM dossiers d WHERE d.team_id = ? AND d.soort = 'individueel' AND d.status = 'aangemeld'
            AND NOT EXISTS (SELECT 1 FROM contacten c WHERE c.dossier_id = d.id)`).get(t.id).n,
          afspraken: q("SELECT COUNT(*) n FROM afspraken a JOIN dossiers d ON d.id = a.dossier_id WHERE d.team_id = ? AND a.status = 'open'").get(t.id).n,
          teLaat: q(`SELECT COUNT(*) n FROM afspraken a JOIN dossiers d ON d.id = a.dossier_id
            WHERE d.team_id = ? AND a.status = 'open' AND a.deadline IS NOT NULL AND a.deadline < ?`).get(t.id, t0).n,
        } : null,
      };
    });
    return {
      teams: g.rol === 'medewerker' ? teams.filter((t) => t.actief) : teams,
      diensten: alleDiensten(),
      zonderTeam: g.rol === 'medewerker' ? [] : q("SELECT id, naam, teams FROM gebruikers WHERE actief = 1 AND rol = 'medewerker' ORDER BY naam").all()
        .filter((u) => !ids(u.teams).length).map(({ id, naam }) => ({ id, naam })),
      medewerkers: g.rol === 'medewerker' ? [] : q("SELECT id, naam, rol FROM gebruikers WHERE actief = 1 AND rol <> 'beheerder' ORDER BY naam").all(),
    };
  });

  function leesTeam(b) {
    const bestaand = new Set(alleDiensten().map((d) => d.id));
    return {
      naam: tekst(b.naam, 120, { verplicht: true, naam: 'Naam van het team' }), omschrijving: tekst(b.omschrijving, 500),
      diensten: [...new Set((Array.isArray(b.diensten) ? b.diensten : []).map(Number).filter((id) => bestaand.has(id)))],
    };
  }
  // Leden van een team vastleggen. Rechten gaan direct in: wie van team wisselt, krijgt een verse verbinding.
  function zetLeden(teamId, leden) {
    const gewenst = new Set((Array.isArray(leden) ? leden : []).map(Number));
    for (const u of q("SELECT id, teams FROM gebruikers WHERE rol <> 'beheerder'").all()) {
      const huidig = ids(u.teams);
      const zitErin = huidig.includes(teamId);
      if (zitErin === gewenst.has(u.id)) continue;
      const nieuw = zitErin ? huidig.filter((t) => t !== teamId) : [...huidig, teamId];
      q('UPDATE gebruikers SET teams = ? WHERE id = ?').run(JSON.stringify(nieuw), u.id);
      live.verbreek(u.id);
    }
  }

  route('POST', '/api/teams', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const t = leesTeam(ctx.body);
    if (q('SELECT 1 FROM teams WHERE naam = ?').get(t.naam)) throw new Fout(400, 'Er bestaat al een team met deze naam.');
    const id = Number(q('INSERT INTO teams(naam, omschrijving, diensten) VALUES (?,?,?)').run(t.naam, t.omschrijving, JSON.stringify(t.diensten)).lastInsertRowid);
    if (ctx.body.leden !== undefined) zetLeden(id, ctx.body.leden);
    audit(ctx, 'team toegevoegd', 'team', id, t.naam);
    sein('organisatie', { door: ctx.gebruiker });
    return { id };
  });

  route('PUT', '/api/teams/:id', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const id = Number(ctx.params.id);
    if (!q('SELECT 1 FROM teams WHERE id = ?').get(id)) throw new Fout(404, 'Team niet gevonden.');
    const t = leesTeam(ctx.body);
    if (q('SELECT 1 FROM teams WHERE naam = ? AND id <> ?').get(t.naam, id)) throw new Fout(400, 'Er bestaat al een team met deze naam.');
    q('UPDATE teams SET naam = ?, omschrijving = ?, diensten = ?, actief = ? WHERE id = ?')
      .run(t.naam, t.omschrijving, JSON.stringify(t.diensten), ctx.body.actief === false ? 0 : 1, id);
    if (ctx.body.leden !== undefined) zetLeden(id, ctx.body.leden);
    audit(ctx, 'team gewijzigd', 'team', id, t.naam);
    sein('organisatie', { door: ctx.gebruiker });
    return { ok: true };
  });

  function leesDienst(b) {
    const activiteit = geheel(b.hoofdactiviteit_id, 1, 1e9);
    if (!activiteit || !activiteitBestaat(activiteit)) throw new Fout(400, 'Kies de hoofdactiviteit waar deze dienst onder valt.');
    return { naam: tekst(b.naam, 120, { verplicht: true, naam: 'Naam van de dienst' }), omschrijving: tekst(b.omschrijving, 500), hoofdactiviteit_id: activiteit };
  }

  route('POST', '/api/diensten', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const d = leesDienst(ctx.body);
    if (q('SELECT 1 FROM diensten WHERE naam = ?').get(d.naam)) throw new Fout(400, 'Er bestaat al een dienst met deze naam.');
    const volgorde = q('SELECT COALESCE(MAX(volgorde), 0) + 1 v FROM diensten').get().v;
    const id = Number(q('INSERT INTO diensten(naam, hoofdactiviteit_id, omschrijving, volgorde) VALUES (?,?,?,?)').run(d.naam, d.hoofdactiviteit_id, d.omschrijving, volgorde).lastInsertRowid);
    audit(ctx, 'dienst toegevoegd', 'dienst', id, d.naam);
    sein('organisatie', { door: ctx.gebruiker });
    return { id };
  });

  route('PUT', '/api/diensten/:id', (ctx) => {
    eisRol(ctx, 'coordinator', 'beheerder');
    const id = Number(ctx.params.id);
    const oud = q('SELECT * FROM diensten WHERE id = ?').get(id);
    if (!oud) throw new Fout(404, 'Dienst niet gevonden.');
    const d = leesDienst(ctx.body);
    if (q('SELECT 1 FROM diensten WHERE naam = ? AND id <> ?').get(d.naam, id)) throw new Fout(400, 'Er bestaat al een dienst met deze naam.');
    transactie(db, () => {
      q('UPDATE diensten SET naam = ?, hoofdactiviteit_id = ?, omschrijving = ?, actief = ? WHERE id = ?')
        .run(d.naam, d.hoofdactiviteit_id, d.omschrijving, ctx.body.actief === false ? 0 : 1, id);
      // Verhuist een dienst naar een andere hoofdactiviteit, dan verhuizen de dossiers mee: de verantwoording volgt de dienst.
      if (d.hoofdactiviteit_id !== oud.hoofdactiviteit_id) q('UPDATE dossiers SET hoofdactiviteit_id = ? WHERE dienst_id = ?').run(d.hoofdactiviteit_id, id);
    });
    audit(ctx, 'dienst gewijzigd', 'dienst', id, d.naam);
    sein('organisatie', { door: ctx.gebruiker });
    return { ok: true };
  });

  // ================= Verantwoording =================
  function leesPeriode(ctx) {
    const van = datum(ctx.url.searchParams.get('van'), { verplicht: true, naam: 'Begindatum' });
    const tot = datum(ctx.url.searchParams.get('tot'), { verplicht: true, naam: 'Einddatum' });
    if (van > tot) throw new Fout(400, 'De begindatum ligt na de einddatum.');
    const periode = ctx.url.searchParams.get('periode') || '';
    return { van, tot, periode: /^\d{4}(-K[1-4])?$/.test(periode) ? periode : '', kleinGetal: config.kleinGetal };
  }

  route('GET', '/api/rapportage', (ctx) => {
    const periode = leesPeriode(ctx);
    const v = opdrachtVolledig();
    return { ...periode, opdracht: v.opdracht, themas: v.themas, indicatoren: INDICATOREN, rapport: bereken(db, periode) };
  });

  route('GET', '/api/export.csv', (ctx) => {
    eisRol(ctx, 'coordinator');
    const periode = leesPeriode(ctx);
    audit(ctx, 'verantwoording geëxporteerd', 'export', null, `${periode.van} t/m ${periode.tot}`);
    return {
      bestand: `verantwoording-${periode.van}-${periode.tot}.csv`, type: 'text/csv; charset=utf-8',
      inhoud: naarCsv(bereken(db, periode), periode),
    };
  });

  // ================= Beheer =================
  const aantalActief = () => q('SELECT COUNT(*) n FROM gebruikers WHERE actief = 1').get().n;
  function leesTeams(waarde) {
    const bestaand = new Set(alleTeams().map((t) => t.id));
    return [...new Set((Array.isArray(waarde) ? waarde : []).map(Number).filter((id) => bestaand.has(id)))];
  }

  route('GET', '/api/gebruikers', (ctx) => {
    eisRol(ctx, 'beheerder');
    return {
      max: config.maxGebruikers, actief: aantalActief(), online: live.online(),
      gebruikers: q('SELECT id, gebruikersnaam, naam, rol, teams, actief, moet_wijzigen, laatst_ingelogd, geblokkeerd_tot FROM gebruikers ORDER BY actief DESC, naam').all()
        .map((g) => ({ ...g, teams: ids(g.teams), actief: !!g.actief, moet_wijzigen: !!g.moet_wijzigen, geblokkeerd: g.geblokkeerd_tot > Date.now() })),
    };
  });

  route('POST', '/api/gebruikers', async (ctx) => {
    eisRol(ctx, 'beheerder');
    const b = ctx.body;
    const gebruikersnaam = tekst(b.gebruikersnaam, 60, { verplicht: true, naam: 'Gebruikersnaam' }).toLowerCase();
    if (!/^[a-z0-9._-]{3,60}$/.test(gebruikersnaam)) throw new Fout(400, 'Een gebruikersnaam bestaat uit minstens 3 kleine letters, cijfers, punten of streepjes.');
    if (q('SELECT 1 FROM gebruikers WHERE gebruikersnaam = ?').get(gebruikersnaam)) throw new Fout(400, 'Deze gebruikersnaam bestaat al.');
    if (aantalActief() >= config.maxGebruikers) throw new Fout(400, `Het maximum van ${config.maxGebruikers} actieve medewerkers is bereikt. Zet eerst een account op inactief.`);
    const wachtwoord = bev.tijdelijkWachtwoord();
    const id = Number(q('INSERT INTO gebruikers(gebruikersnaam, naam, rol, teams, wachtwoord, aangemaakt) VALUES (?,?,?,?,?,?)')
      .run(gebruikersnaam, tekst(b.naam, 120, { verplicht: true, naam: 'Naam' }), keuze(b.rol, ROLLEN, 'Rol'),
        JSON.stringify(leesTeams(b.teams)), await bev.hashWachtwoord(wachtwoord), nu()).lastInsertRowid);
    audit(ctx, 'account aangemaakt', 'gebruiker', id, gebruikersnaam);
    sein('gebruikers');
    return { id, tijdelijk_wachtwoord: wachtwoord };
  });

  route('PUT', '/api/gebruikers/:id', (ctx) => {
    eisRol(ctx, 'beheerder');
    const id = Number(ctx.params.id);
    const oud = q('SELECT * FROM gebruikers WHERE id = ?').get(id);
    if (!oud) throw new Fout(404, 'Account niet gevonden.');
    const b = ctx.body;
    const actief = b.actief === undefined ? !!oud.actief : !!b.actief;
    const rol = keuze(b.rol ?? oud.rol, ROLLEN, 'Rol');
    if (id === ctx.gebruiker.id && (!actief || rol !== 'beheerder')) throw new Fout(400, 'Je kunt je eigen beheerdersaccount niet uitschakelen of van rol wijzigen.');
    if (actief && !oud.actief && aantalActief() >= config.maxGebruikers) throw new Fout(400, `Het maximum van ${config.maxGebruikers} actieve medewerkers is bereikt.`);
    q('UPDATE gebruikers SET naam = ?, rol = ?, teams = ?, actief = ? WHERE id = ?')
      .run(tekst(b.naam ?? oud.naam, 120, { verplicht: true, naam: 'Naam' }), rol,
        JSON.stringify(b.teams === undefined ? ids(oud.teams) : leesTeams(b.teams)), actief ? 1 : 0, id);
    // Rechten gaan direct in: lopende sessies van dit account vervallen.
    if (!actief || rol !== oud.rol || b.teams !== undefined) {
      q('DELETE FROM sessies WHERE gebruiker_id = ? AND gebruiker_id <> ?').run(id, ctx.gebruiker.id);
      if (id !== ctx.gebruiker.id) live.verbreek(id);
    }
    audit(ctx, 'account gewijzigd', 'gebruiker', id, `${rol}, ${actief ? 'actief' : 'inactief'}`);
    sein('gebruikers');
    return { ok: true };
  });

  route('POST', '/api/gebruikers/:id/reset', async (ctx) => {
    eisRol(ctx, 'beheerder');
    const id = Number(ctx.params.id);
    if (!q('SELECT 1 FROM gebruikers WHERE id = ?').get(id)) throw new Fout(404, 'Account niet gevonden.');
    const wachtwoord = bev.tijdelijkWachtwoord();
    q('UPDATE gebruikers SET wachtwoord = ?, moet_wijzigen = 1, mislukt = 0, geblokkeerd_tot = 0 WHERE id = ?').run(await bev.hashWachtwoord(wachtwoord), id);
    if (id !== ctx.gebruiker.id) { q('DELETE FROM sessies WHERE gebruiker_id = ?').run(id); live.verbreek(id); }
    audit(ctx, 'wachtwoord opnieuw ingesteld', 'gebruiker', id);
    return { tijdelijk_wachtwoord: wachtwoord };
  });

  route('GET', '/api/audit', (ctx) => {
    eisRol(ctx, 'beheerder');
    const zoek = `%${(ctx.url.searchParams.get('zoek') || '').trim()}%`;
    return {
      regels: q(`SELECT tijd, gebruiker, actie, object, object_id, detail, ip FROM audit
        WHERE gebruiker LIKE ? OR actie LIKE ? OR detail LIKE ? ORDER BY id DESC LIMIT 300`).all(zoek, zoek, zoek),
    };
  });

  route('POST', '/api/backup', (ctx) => {
    eisRol(ctx, 'beheerder');
    const map = path.join(config.dataMap, 'backups');
    fs.mkdirSync(map, { recursive: true, mode: 0o700 });
    const naam = `werkplek-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.db`;
    db.exec(`VACUUM INTO '${path.join(map, naam).replace(/'/g, "''")}'`);
    audit(ctx, 'back-up gemaakt', 'backup', null, naam);
    return { bestand: naam, map };
  });

  // Eerste start: er is nog niemand. Maak één beheerder aan en toon het tijdelijke wachtwoord eenmalig.
  async function eersteStart() {
    if (q('SELECT COUNT(*) n FROM gebruikers').get().n > 0) return null;
    const wachtwoord = bev.tijdelijkWachtwoord();
    q('INSERT INTO gebruikers(gebruikersnaam, naam, rol, wachtwoord, aangemaakt) VALUES (?,?,?,?,?)')
      .run('beheer', 'Beheerder', 'beheerder', await bev.hashWachtwoord(wachtwoord), nu());
    return { gebruikersnaam: 'beheer', wachtwoord };
  }

  return { routes: r, leesSessie, eersteStart, Fout };
}

module.exports = { maakApi, Fout, SOORTEN };
