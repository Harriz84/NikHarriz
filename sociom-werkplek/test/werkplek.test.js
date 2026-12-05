'use strict';
// Controleert de afspraken die het systeem moet nakomen: toegang, versleuteling, live meekijken en verantwoording.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { start } = require('../server/server');
const bev = require('../server/beveiliging');
const { onderdruk } = require('../server/rapportage');

const WACHTWOORD = 'Een-testwachtwoord-van-genoeg-lengte';
let s; let basis; let hash; let A; let B; let DA; let DB; let TA; let TB;

async function sessie(gebruikersnaam, wachtwoord = WACHTWOORD) {
  const login = await fetch(`${basis}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gebruikersnaam, wachtwoord }) });
  const data = await login.json();
  if (!login.ok) return { status: login.status, data };
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const roep = async (methode, pad, body, { csrf = data.csrf } = {}) => {
    const antwoord = await fetch(basis + pad, {
      method: methode, headers: { Cookie: cookie, 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF': csrf } : {}) },
      body: methode === 'GET' ? undefined : JSON.stringify(body || {}),
    });
    const tekst = await antwoord.text();
    let json; try { json = JSON.parse(tekst); } catch { json = tekst; }
    return { status: antwoord.status, data: json };
  };
  roep.cookie = cookie;
  roep.setCookie = login.headers.get('set-cookie');
  return roep;
}

function maakGebruiker(gebruikersnaam, rol, teams = []) {
  return Number(s.db.prepare('INSERT INTO gebruikers(gebruikersnaam, naam, rol, teams, wachtwoord, moet_wijzigen, aangemaakt) VALUES (?,?,?,?,?,0,?)')
    .run(gebruikersnaam, `Test ${gebruikersnaam}`, rol, JSON.stringify(teams), hash, new Date().toISOString()).lastInsertRowid);
}
const dag = (terug) => { const d = new Date(); d.setDate(d.getDate() - terug); return d.toLocaleDateString('sv-SE'); };

test.before(async () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'werkplek-test-'));
  s = await start({ poort: 0, host: '127.0.0.1', dataMap: map, maxGebruikers: 7 });
  basis = `http://127.0.0.1:${s.poort}`;
  hash = await bev.hashWachtwoord(WACHTWOORD);
  maakGebruiker('coordinator', 'coordinator');
  const c = await sessie('coordinator');
  const { data } = await c('POST', '/api/opdracht/import', {
    opdracht: { naam: 'Test', jaar: new Date().getFullYear(), kernen: ['Noord', 'Zuid'], doelgroepen: ['Volwassenen'], partners: ['Huisarts'] },
    hoofdactiviteiten: [{ naam: 'A', budget: 100 }, { naam: 'B', budget: 200 }],
    themas: [{ naam: 'Bereik', indicatoren: ['bereik', 'wachttijd', 'bestaat-niet'] }],
    leveringen: [{ datum: '2099-01-01', omschrijving: 'Notitie' }],
  });
  [A, B] = data.hoofdactiviteiten.map((h) => h.id);
  // Zonder diensten en teams in het bestand krijgt elke hoofdactiviteit er vanzelf één van beide.
  const org = (await c('GET', '/api/teams')).data;
  DA = org.diensten.find((d) => d.hoofdactiviteit_id === A).id;
  DB = org.diensten.find((d) => d.hoofdactiviteit_id === B).id;
  TA = org.teams.find((t) => t.diensten.includes(DA)).id;
  TB = org.teams.find((t) => t.diensten.includes(DB)).id;
  maakGebruiker('anna', 'medewerker', [TA]);
  maakGebruiker('bas', 'medewerker', [TB]);
  maakGebruiker('collega-a', 'medewerker', [TA]);
});

test.after(async () => { await s.sluit(); fs.rmSync(s.config.dataMap, { recursive: true, force: true }); });

test('eerste start: één beheerder die eerst een eigen wachtwoord moet kiezen', async () => {
  assert.equal(s.eerste.gebruikersnaam, 'beheer');
  const b = await sessie('beheer', s.eerste.wachtwoord);
  assert.equal((await b('GET', '/api/gebruikers')).status, 403);
  assert.equal((await b('POST', '/api/wachtwoord', { huidig: s.eerste.wachtwoord, nieuw: 'kort' })).status, 400);
  assert.equal((await b('POST', '/api/wachtwoord', { huidig: s.eerste.wachtwoord, nieuw: WACHTWOORD })).status, 200);
  assert.equal((await b('GET', '/api/gebruikers')).status, 200);
});

test('zonder inloggen of zonder sessiekenmerk gebeurt er niets', async () => {
  assert.equal((await fetch(`${basis}/api/dossiers`)).status, 401);
  const anna = await sessie('anna');
  assert.equal((await anna('POST', '/api/dossiers', { soort: 'individueel', naam: 'X', dienst_id: DA }, { csrf: '' })).status, 403);
  const vreemd = await fetch(`${basis}/api/logout`, { method: 'POST', headers: { Cookie: anna.cookie, 'Content-Type': 'application/json', Origin: 'https://kwaadwillend.example' } });
  assert.equal(vreemd.status, 403);
  assert.match(anna.setCookie, /HttpOnly/);
  assert.match(anna.setCookie, /SameSite=Strict/);
});

test('beveiligingskoppen en geen bestanden buiten de publieke map', async () => {
  const pagina = await fetch(`${basis}/`);
  assert.match(pagina.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(pagina.headers.get('x-frame-options'), 'DENY');
  assert.equal((await fetch(`${basis}/%2e%2e/server/api.js`)).status, 404);
  assert.equal((await fetch(`${basis}/..%2fpackage.json`)).status, 404);
});

test('alleen interne netwerken krijgen toegang', () => {
  const mag = bev.maakNetwerkfilter(['127.0.0.0/8', '10.0.0.0/8', '192.168.0.0/16', '::1/128', 'fc00::/7']);
  assert.equal(mag('192.168.1.20'), true);
  assert.equal(mag('::ffff:10.1.2.3'), true);
  assert.equal(mag('::1'), true);
  assert.equal(mag('fd12:3456::1'), true);
  assert.equal(mag('8.8.8.8'), false);
  assert.equal(mag('2001:4860:4860::8888'), false);
  assert.equal(mag('onzin'), false);
});

test('account blokkeert na vijf foute wachtwoorden', async () => {
  maakGebruiker('vergeetachtig', 'medewerker', [A]);
  for (let i = 0; i < 5; i++) assert.equal((await sessie('vergeetachtig', 'fout-wachtwoord')).status, 401);
  assert.equal((await sessie('vergeetachtig')).status, 423);
  assert.equal((await sessie('bestaat-niet', 'x')).status, 401);
});

test('gesprek met afspraken, wachttijd en toegang per team', async () => {
  const anna = await sessie('anna');
  const bas = await sessie('bas');
  const nieuw = await anna('POST', '/api/dossiers', { soort: 'individueel', naam: 'Geheime Naam', dienst_id: DA, kern: 'Noord', doelgroep: 'Volwassenen', aangemeld_op: dag(10), verwezen_door: 'Huisarts', vraag: 'Zeer persoonlijke vraag' });
  assert.equal(nieuw.status, 200);
  const id = nieuw.data.dossier.id;
  assert.equal(nieuw.data.dossier.status, 'aangemeld');

  // Versleuteld opgeslagen: de naam en de vraag staan niet leesbaar in de database.
  const rij = s.db.prepare('SELECT naam_v, vraag_v FROM dossiers WHERE id = ?').get(id);
  assert.ok(rij.naam_v.startsWith('v1:') && !rij.naam_v.includes('Geheime'));
  assert.ok(!rij.vraag_v.includes('persoonlijke'));

  const contact = await anna('POST', `/api/dossiers/${id}/contacten`, {
    datum: dag(4), soort: 'gesprek', duur_min: 45, verslag: 'Vertrouwelijk verslag', doorverwezen_naar: 'Huisarts',
    afspraken: [{ tekst: 'Belt de huisarts', wie_extern: 'Inwoner', deadline: dag(-7) }, { tekst: 'Stuurt overzicht' }],
  });
  assert.equal(contact.status, 200);
  assert.ok(!s.db.prepare('SELECT verslag_v FROM contacten WHERE id = ?').get(contact.data.id).verslag_v.includes('Vertrouwelijk'));

  const open = await anna('GET', `/api/dossiers/${id}`);
  assert.equal(open.data.dossier.status, 'actief', 'eerste contact maakt de aanmelding lopend');
  assert.equal(open.data.contacten[0].verslag, 'Vertrouwelijk verslag');
  assert.equal(open.data.afspraken.length, 2);
  assert.equal(open.data.afspraken.find((a) => a.tekst === 'Stuurt overzicht').eigenaar_id, open.data.dossier.eigenaar_id);

  // Een contact in de toekomst kan niet; een afgesloten dossier kan niet verder.
  assert.equal((await anna('POST', `/api/dossiers/${id}/contacten`, { datum: dag(-2), soort: 'gesprek' })).status, 400);

  // Collega van een ander team en de beheerder komen er niet in.
  assert.equal((await bas('GET', `/api/dossiers/${id}`)).status, 404);
  assert.equal((await bas('GET', '/api/dossiers?mijn=0')).data.dossiers.length, 0);
  assert.equal((await bas('POST', '/api/dossiers', { soort: 'individueel', naam: 'X', dienst_id: DA })).status, 403);
  const beheer = await sessie('beheer');
  assert.equal((await beheer('GET', `/api/dossiers/${id}`)).status, 404);
  assert.equal((await beheer('GET', '/api/dossiers?mijn=0')).data.dossiers.length, 0);
  // Teamgenoot en coördinator wel.
  assert.equal((await (await sessie('collega-a'))('GET', `/api/dossiers/${id}`)).status, 200);
  const coordinator = await sessie('coordinator');
  assert.equal((await coordinator('GET', `/api/dossiers/${id}`)).status, 200);

  // Twee mensen wijzigen tegelijk: de tweede krijgt een melding in plaats van stil overschrijven.
  const versie = open.data.dossier.versie;
  const body = { naam: 'Geheime Naam', dienst_id: DA, kern: 'Zuid', versie };
  assert.equal((await anna('PUT', `/api/dossiers/${id}`, body)).status, 200);
  assert.equal((await coordinator('PUT', `/api/dossiers/${id}`, body)).status, 409);

  // Inzage staat in het logboek.
  const log = await beheer('GET', '/api/audit?zoek=ingezien');
  assert.ok(log.data.regels.some((r) => r.actie === 'dossier ingezien' && r.object_id === id && r.gebruiker === 'coordinator'));
  assert.equal((await anna('GET', '/api/audit')).status, 403);

  // Verantwoording: wachttijd van 6 dagen is geregistreerd, maar één persoon wordt niet getoond.
  const jaar = new Date().getFullYear();
  const rapport = await anna('GET', `/api/rapportage?van=${jaar - 1}-01-01&tot=${jaar}-12-31`);
  const a = rapport.data.rapport.find((r) => r.id === A);
  assert.deepEqual(a.bereik.uniek, { n: null, klein: true });
  assert.equal(a.wachttijd.gestart, 1);
  assert.equal(a.wachttijd.gemiddelde, null);
  assert.equal(a.wachttijd.teWeinig, true);
  assert.equal(a.output.afsprakenGemaakt, 2);
  assert.deepEqual(rapport.data.themas[0].indicatoren, ['bereik', 'wachttijd']);

  // De export is voor de coördinator en bevat geen namen of verslagen.
  assert.equal((await anna('GET', `/api/export.csv?van=${jaar}-01-01&tot=${jaar}-12-31`)).status, 403);
  const csv = await coordinator('GET', `/api/export.csv?van=${jaar - 1}-01-01&tot=${jaar}-12-31`);
  assert.equal(csv.status, 200);
  assert.ok(csv.data.includes('Unieke inwoners') && csv.data.includes('<5'));
  assert.ok(!csv.data.includes('Geheime') && !csv.data.includes('Vertrouwelijk'));

  // Afsluiten met ervaring: de ervaring wordt los van het dossier bewaard.
  assert.equal((await anna('POST', `/api/dossiers/${id}/afsluiten`, { reden: 'Doel bereikt', score: 5, ervaring: 'Fijn geholpen' })).status, 200);
  assert.equal((await anna('POST', `/api/dossiers/${id}/contacten`, { datum: dag(0), soort: 'gesprek' })).status, 400);
  const ervaring = s.db.prepare("SELECT * FROM ervaringen WHERE tekst = 'Fijn geholpen'").get();
  assert.equal(ervaring.score, 5);
  assert.ok(!('dossier_id' in ervaring));
});

test('afspraak op jouw naam zie je, de naam van een afgeschermd dossier niet', async () => {
  const anna = await sessie('anna');
  const basId = s.db.prepare("SELECT id FROM gebruikers WHERE gebruikersnaam = 'bas'").get().id;
  const { data } = await anna('POST', '/api/dossiers', { soort: 'individueel', naam: 'Afgeschermd Persoon', dienst_id: DA });
  await anna('POST', '/api/afspraken', { dossier_id: data.dossier.id, tekst: 'Denkt mee over de aanpak', eigenaar_id: basId });
  const bas = await sessie('bas');
  const lijst = await bas('GET', '/api/afspraken?mijn=1&status=open');
  const afspraak = lijst.data.afspraken.find((a) => a.tekst === 'Denkt mee over de aanpak');
  assert.ok(afspraak);
  assert.equal(afspraak.dossier_naam, '');
  assert.equal((await bas('PUT', `/api/afspraken/${afspraak.id}`, { status: 'nagekomen' })).status, 200);
});

test('maximum aantal actieve accounts wordt bewaakt', async () => {
  const beheer = await sessie('beheer');
  const lijst = await beheer('GET', '/api/gebruikers');
  assert.equal(lijst.data.max, 7);
  for (let i = lijst.data.actief; i < 7; i++) {
    const r = await beheer('POST', '/api/gebruikers', { gebruikersnaam: `extra${i}`, naam: 'Extra', rol: 'medewerker', teams: [TA] });
    assert.equal(r.status, 200);
    assert.match(r.data.tijdelijk_wachtwoord, /^\w{5}-\w{5}-\w{5}$/);
  }
  const teVeel = await beheer('POST', '/api/gebruikers', { gebruikersnaam: 'teveel', naam: 'Te Veel', rol: 'medewerker' });
  assert.equal(teVeel.status, 400);
  assert.match(teVeel.data.fout, /maximum van 7/);
  // Uitschakelen maakt een plek vrij en beëindigt de sessie van die medewerker.
  const bas = await sessie('bas');
  const basId = s.db.prepare("SELECT id FROM gebruikers WHERE gebruikersnaam = 'bas'").get().id;
  assert.equal((await beheer('PUT', `/api/gebruikers/${basId}`, { actief: false })).status, 200);
  assert.equal((await bas('GET', '/api/start')).status, 401);
  assert.equal((await beheer('POST', '/api/gebruikers', { gebruikersnaam: 'nieuw', naam: 'Nieuw', rol: 'medewerker' })).status, 200);
});

test('live: een collega krijgt direct een seintje, zonder inhoud van het dossier', async () => {
  const anna = await sessie('anna');
  const collega = await sessie('collega-a');
  const { data } = await anna('POST', '/api/dossiers', { soort: 'collectief', naam: 'Inloop Noord', dienst_id: DA, kern: 'Noord' });
  const stroom = await fetch(`${basis}/api/live`, { headers: { Cookie: collega.cookie } });
  assert.equal(stroom.status, 200);
  const lezer = stroom.body.getReader();
  const ontvangen = [];
  const lees = (async () => {
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await lezer.read();
      if (done) return;
      for (const regel of decoder.decode(value).split('\n')) if (regel.startsWith('data: ')) ontvangen.push(JSON.parse(regel.slice(6)));
      if (ontvangen.some((g) => g.wat === 'contact')) return;
    }
  })();
  await new Promise((klaar) => setTimeout(klaar, 100));
  await anna('POST', `/api/dossiers/${data.dossier.id}/contacten`, { datum: dag(0), soort: 'groepsactiviteit', deelnemers: 12, kern: 'Noord', verslag: 'Niet over de lijn' });
  await lees;
  await lezer.cancel();
  const sein = ontvangen.find((g) => g.wat === 'contact');
  assert.equal(sein.dossier_id, data.dossier.id);
  assert.match(sein.tekst, /heeft een activiteit vastgelegd/);
  assert.ok(!JSON.stringify(ontvangen).includes('Niet over de lijn') && !JSON.stringify(ontvangen).includes('Inloop Noord'));
  assert.ok(ontvangen.some((g) => g.type === 'aanwezig'));
});

test('kleine aantallen worden verborgen, ook als ze terug te rekenen zijn', () => {
  assert.deepEqual(onderdruk([{ naam: 'a', n: 12 }, { naam: 'b', n: 7 }, { naam: 'c', n: 2 }], 5).map((r) => r.n), [12, null, null]);
  assert.deepEqual(onderdruk([{ naam: 'a', n: 12 }, { naam: 'b', n: 3 }, { naam: 'c', n: 2 }], 5).map((r) => r.n), [12, null, null]);
  assert.deepEqual(onderdruk([{ naam: 'a', n: 12 }, { naam: 'b', n: 0 }], 5).map((r) => r.n), [12, 0]);
});

test('teams en diensten: registreren per dienst, toegang per team, wisselen gaat direct in', async () => {
  const c = await sessie('coordinator');
  // Bas is in een eerdere test uitgeschakeld; hier doet hij weer mee.
  s.db.prepare("UPDATE gebruikers SET actief = 1 WHERE gebruikersnaam = 'bas'").run();
  const bas = await sessie('bas');

  // Een extra dienst onder hoofdactiviteit A, geleverd door een nieuw team met Bas erin.
  const dienst = (await c('POST', '/api/diensten', { naam: 'Spreekuur', hoofdactiviteit_id: A })).data.id;
  assert.equal((await c('POST', '/api/diensten', { naam: 'Spreekuur', hoofdactiviteit_id: A })).status, 400, 'dubbele naam geweigerd');
  assert.equal((await bas('POST', '/api/diensten', { naam: 'Eigen dienst', hoofdactiviteit_id: A })).status, 403, 'medewerker richt niet in');
  assert.equal((await bas('POST', '/api/dossiers', { soort: 'individueel', naam: 'Nog Niet', dienst_id: dienst })).status, 403, 'geen team levert deze dienst');

  const team = (await c('POST', '/api/teams', { naam: 'Team Spreekuur', diensten: [dienst], leden: [] })).data.id;
  const basId = s.db.prepare("SELECT id FROM gebruikers WHERE gebruikersnaam = 'bas'").get().id;
  assert.equal((await c('PUT', `/api/teams/${team}`, { naam: 'Team Spreekuur', diensten: [dienst], leden: [basId] })).status, 200);

  // Bas mag nu direct voor die dienst registreren; het dossier valt onder het nieuwe team en onder hoofdactiviteit A.
  const nieuw = await bas('POST', '/api/dossiers', { soort: 'individueel', naam: 'Spreekuur Bezoeker', dienst_id: dienst });
  assert.equal(nieuw.status, 200);
  assert.equal(nieuw.data.dossier.team_id, team);
  assert.equal(nieuw.data.dossier.hoofdactiviteit_id, A);
  assert.ok((await bas('GET', '/api/ik')).data.gebruiker.teams.includes(team));

  // Anna zit in een ander team en ziet dit dossier niet, ook al valt het onder dezelfde hoofdactiviteit.
  const anna = await sessie('anna');
  assert.equal((await anna('GET', `/api/dossiers/${nieuw.data.dossier.id}`)).status, 404);
  assert.equal((await anna('GET', `/api/dossiers?mijn=0&team=${team}`)).data.dossiers.length, 0);

  // Het teamoverzicht: werkvoorraad alleen voor eigen teams, de coördinator ziet alles.
  const vanBas = (await bas('GET', '/api/teams')).data.teams;
  assert.equal(vanBas.find((t) => t.id === team).cijfers.wachtend, 1);
  assert.equal(vanBas.find((t) => t.id === TA).cijfers, null);
  assert.ok((await c('GET', '/api/teams')).data.teams.every((t) => t.cijfers));

  // Bas gaat uit het team: het dossier blijft van hem (eigenaar), maar nieuwe registraties voor die dienst kan hij niet meer maken.
  await c('PUT', `/api/teams/${team}`, { naam: 'Team Spreekuur', diensten: [dienst], leden: [] });
  assert.equal((await bas('GET', `/api/dossiers/${nieuw.data.dossier.id}`)).status, 200);
  assert.equal((await bas('POST', '/api/dossiers', { soort: 'individueel', naam: 'Te Laat', dienst_id: dienst })).status, 403);

  // De verantwoording splitst uit naar dienst en de inrichting is weer als bestand op te halen.
  await c('POST', `/api/dossiers/${nieuw.data.dossier.id}/contacten`, { datum: dag(0), soort: 'gesprek', verslag: 'Kort gesprek.' });
  const rapport = (await c('GET', `/api/rapportage?van=${dag(30)}&tot=${dag(0)}`)).data.rapport.find((r) => r.id === A);
  assert.ok(rapport.output.perDienst.some((r) => r.naam === 'Spreekuur' && r.n === 1));
  const uit = (await c('GET', '/api/opdracht/export')).data;
  assert.ok(uit.diensten.some((d) => d.naam === 'Spreekuur' && d.hoofdactiviteit === 'A'));
  assert.ok(uit.teams.some((t) => t.naam === 'Team Spreekuur' && t.diensten.includes('Spreekuur')));
});

test('vraag, doel en resultaat: telbaar in de verantwoording, versleuteld in de database', async () => {
  const c = await sessie('coordinator');
  const dienst = (await c('GET', '/api/teams')).data.diensten.find((d) => d.naam === 'Spreekuur').id;
  const ids = [];
  for (let n = 0; n < 6; n++) {
    const r = await c('POST', '/api/dossiers', {
      soort: 'individueel', naam: `Vraag Steller ${n}`, dienst_id: dienst, aangemeld_op: dag(3),
      onderwerpen: n < 5 ? ['Wonen', 'Geld en administratie'] : ['Wonen'], meervoudig: n < 5,
      doel: 'Geheim doel van de inwoner', netwerk: 'Geheime buurvrouw helpt', letop: 'Geheime hond in huis',
    });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.dossier.onderwerpen, n < 5 ? ['Wonen', 'Geld en administratie'] : ['Wonen']);
    ids.push(r.data.dossier.id);
  }
  // Doel, betrokkenen en geheugensteun staan niet leesbaar in de database.
  const rij = s.db.prepare('SELECT doel_v, netwerk_v, letop_v FROM dossiers WHERE id = ?').get(ids[0]);
  assert.ok(!Object.values(rij).some((v) => v.includes('Geheim')));
  assert.equal((await c('GET', `/api/dossiers/${ids[0]}`)).data.dossier.letop, 'Geheime hond in huis');

  // Een koppeling telt apart mee; afsluiten legt het resultaat vast.
  await c('POST', `/api/dossiers/${ids[0]}/contacten`, { datum: dag(1), soort: 'koppeling', verslag: 'Gekoppeld aan een organisatie.' });
  assert.equal((await c('POST', `/api/dossiers/${ids[0]}/afsluiten`, { reden: 'Ondersteuning afgerond', resultaat: 'onzin' })).status, 400);
  for (const id of ids.slice(0, 5)) {
    assert.equal((await c('POST', `/api/dossiers/${id}/afsluiten`, { reden: 'Ondersteuning afgerond', resultaat: 'bereikt', vervolg: 'zelf' })).status, 200);
  }
  const A = s.db.prepare("SELECT id FROM hoofdactiviteiten WHERE naam = 'A'").get().id;
  const rapport = (await c('GET', `/api/rapportage?van=${dag(30)}&tot=${dag(0)}`)).data.rapport.find((r) => r.id === A);
  assert.equal(rapport.vragen.perOnderwerp.find((r) => r.naam === 'Geld en administratie').n, 5);
  assert.equal(rapport.vragen.meervoudig.n, 5);
  assert.equal(rapport.resultaat.perResultaat.find((r) => r.naam === 'Doel bereikt').n, 5);
  assert.equal(rapport.resultaat.bereiktPct, 100);
  assert.equal(rapport.output.koppelingen, 1);
  const csv = await c('GET', `/api/export.csv?van=${dag(30)}&tot=${dag(0)}`);
  assert.ok(String(csv.tekst ?? csv.data).includes('Onderwerp van de vraag'));

  // Heropenen wist het resultaat weer.
  await c('POST', `/api/dossiers/${ids[1]}/heropenen`);
  assert.equal((await c('GET', `/api/dossiers/${ids[1]}`)).data.dossier.resultaat, '');
});

test('lang geen contact op het Portal en overdracht van alle dossiers aan een collega', async () => {
  const c = await sessie('coordinator');
  const bas = await sessie('bas');
  const anna = await sessie('anna');
  const basId = s.db.prepare("SELECT id FROM gebruikers WHERE gebruikersnaam = 'bas'").get().id;
  const annaId = s.db.prepare("SELECT id FROM gebruikers WHERE gebruikersnaam = 'anna'").get().id;
  const eigen = (await bas('GET', '/api/dossiers?mijn=1')).data.dossiers;
  assert.ok(eigen.length > 0);
  // Een lopend dossier van Bas met een laatste contact van zes weken geleden komt onder de aandacht.
  const stilId = eigen[0].id;
  s.db.prepare("UPDATE dossiers SET status = 'actief', aangemeld_op = ? WHERE id = ?").run(dag(60), stilId);
  s.db.prepare('DELETE FROM contacten WHERE dossier_id = ?').run(stilId);
  s.db.prepare("INSERT INTO contacten(dossier_id, datum, soort, auteur_id, aangemaakt, gewijzigd) VALUES (?,?,?,?,?,?)").run(stilId, dag(42), 'gesprek', basId, '', '');
  const start = (await bas('GET', '/api/start')).data;
  assert.ok(start.stil.some((d) => d.id === stilId && d.dagen === 42));
  assert.equal(start.mijn.lopend, eigen.length);

  // Alleen de coördinator draagt in één keer over.
  assert.equal((await bas('POST', '/api/overdracht', { van: basId, naar: annaId })).status, 403);
  const uit = await c('POST', '/api/overdracht', { van: basId, naar: annaId });
  assert.equal(uit.status, 200);
  assert.equal(uit.data.dossiers, eigen.length);
  assert.equal((await bas('GET', '/api/dossiers?mijn=1')).data.dossiers.length, 0);
  assert.equal((await anna('GET', `/api/dossiers/${stilId}`)).status, 200);
});
