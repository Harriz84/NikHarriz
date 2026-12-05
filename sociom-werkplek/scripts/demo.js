'use strict';
// Vult een lege werkplek met verzonnen gegevens om het systeem te kunnen laten zien.
// Alle namen, verslagen en cijfers zijn fictief. Niet gebruiken op een omgeving met echte gegevens.
//
// Gebruik: npm run demo                             (fictieve voorbeeldopdracht)
//          npm run demo -- pad/naar/opdracht.json   (eigen inrichting, fictieve registraties)
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('../server/server');
const bev = require('../server/beveiliging');
const { vulDemo, WACHTWOORD } = require('./demo-vulling');

(async () => {
  const bestand = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'voorbeeld-opdracht.json');
  const inrichting = JSON.parse(fs.readFileSync(bestand, 'utf8'));
  const s = await start({ poort: 0, host: '127.0.0.1' });
  const basis = `http://127.0.0.1:${s.poort}`;
  try {
    if (s.db.prepare('SELECT COUNT(*) n FROM dossiers').get().n > 0) throw new Error('Deze werkplek bevat al dossiers. De demo vult alleen een lege omgeving.');
    const hash = await bev.hashWachtwoord(WACHTWOORD);

    const uitkomst = await vulDemo({
      inrichting,
      metBeheerder: !s.eerste,
      maakAccount: (gebruikersnaam, naam, rol) => Number(s.db.prepare(
        'INSERT INTO gebruikers(gebruikersnaam, naam, rol, wachtwoord, moet_wijzigen, aangemaakt) VALUES (?,?,?,?,0,?)')
        .run(gebruikersnaam, naam, rol, hash, new Date().toISOString()).lastInsertRowid),
      async sessie(gebruikersnaam) {
        const login = await fetch(`${basis}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gebruikersnaam, wachtwoord: WACHTWOORD }) });
        const data = await login.json();
        if (!login.ok) throw new Error(data.fout);
        const cookie = login.headers.get('set-cookie').split(';')[0];
        return async (methode, pad, body) => {
          const antwoord = await fetch(basis + pad, {
            method: methode, headers: { Cookie: cookie, 'X-CSRF': data.csrf, 'Content-Type': 'application/json' },
            body: methode === 'GET' ? undefined : JSON.stringify(body || {}),
          });
          const uit = await antwoord.json();
          if (!antwoord.ok) throw new Error(`${methode} ${pad}: ${uit.fout}`);
          return uit;
        };
      },
    });

    const [eerste, tweede] = uitkomst.medewerkers;
    console.log(`Demo gevuld: ${uitkomst.inwoners} inwoners, ${uitkomst.medewerkers.length} medewerkers, ${uitkomst.teams.length} teams, ${uitkomst.diensten.length} diensten. Alle gegevens zijn fictief.`);
    console.log(`\nInloggen (wachtwoord voor alle demo-accounts: ${WACHTWOORD})`);
    console.log('  demo.coordinator   ziet alles, verantwoording en inrichting');
    console.log(`  ${eerste.gebruikersnaam.padEnd(18)} medewerker in ${eerste.team.naam}`);
    console.log(`  ${tweede.gebruikersnaam.padEnd(18)} collega in hetzelfde team (open hetzelfde dossier op een tweede scherm)`);
    if (s.eerste) console.log(`  ${s.eerste.gebruikersnaam.padEnd(18)} beheerder, tijdelijk wachtwoord: ${s.eerste.wachtwoord}`);
    else console.log('  demo.beheer        beheerder');
    console.log('\nStart de werkplek met: npm start');
  } catch (fout) {
    console.error('Demo vullen mislukt:', fout.message);
    process.exitCode = 1;
  } finally {
    await s.sluit();
  }
})();
