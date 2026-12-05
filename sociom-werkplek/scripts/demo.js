'use strict';
// Vult een lege werkplek met verzonnen gegevens om het systeem te kunnen laten zien.
// Alle namen, verslagen en cijfers zijn fictief. Niet gebruiken op een omgeving met echte gegevens.
//
// Gebruik: npm run demo                       (fictieve voorbeeldopdracht)
//          npm run demo -- pad/naar/opdracht.json   (eigen inrichting, fictieve registraties)
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('../server/server');
const bev = require('../server/beveiliging');

const WACHTWOORD = 'Demo-wachtwoord-2027';
const VOORNAMEN = ['Sanne', 'Daan', 'Fatima', 'Bram', 'Lotte', 'Youssef', 'Marieke', 'Koen', 'Aylin', 'Thijs', 'Noor', 'Ruben'];
const INWONERS_VOOR = ['Anna', 'Piet', 'Mo', 'Els', 'Jan', 'Samira', 'Henk', 'Lisa', 'Karim', 'Truus', 'Tom', 'Ineke', 'Rachid', 'Wil', 'Eva', 'Gerrit', 'Naima', 'Joop', 'Sofie', 'Ali'];
const INWONERS_ACHTER = ['Voorbeeld', 'Proef', 'Test', 'Demo', 'Fictief', 'Oefen', 'Model', 'Schets'];
const VRAGEN = ['Wil meer contacten in de buurt.', 'Komt er met de post en administratie niet meer uit.', 'Zoekt een zinvolle invulling van de week.',
  'Maakt zich zorgen over een familielid.', 'Zoekt hulp bij het vinden van vrijwilligerswerk.', 'Voelt zich overbelast door de zorg thuis.'];
const VERSLAGEN = ['Kennisgemaakt en de vraag verkend. Besproken wat al goed gaat en wat de eerste stap kan zijn.',
  'Voortgang besproken. De eerste stap is gezet; het geeft zichtbaar meer rust.',
  'Samen een overzicht gemaakt van wat er speelt. Afgesproken wie wat oppakt.',
  'Kort telefonisch contact. Het gaat de goede kant op, volgende week verder.',
  'Samen gekeken naar mogelijkheden in de buurt. Belangstelling voor de wekelijkse inloop.'];
const AFSPRAKEN = ['Belt om een afspraak te maken', 'Zoekt de papieren bij elkaar', 'Vraagt na of er plek is bij de inloop', 'Stuurt het overzicht toe',
  'Neemt contact op met de partner', 'Plant een vervolggesprek', 'Gaat een keer mee naar de activiteit'];
const GROEPEN = ['Inloop', 'Buurtmaaltijd', 'Ambulante ronde', 'Koffieochtend', 'Themabijeenkomst', 'Huiswerkplek'];
const SIGNALEN = [
  ['Steeds vaker vragen over oplopende vaste lasten, ook van mensen met werk.', 'Verwijzen naar het spreekuur en samen een overzicht maken.', 'Meer bekendheid geven aan regelingen voor mensen net boven de grens.'],
  ['In deze kern is geen ontmoetingsplek meer sinds de sluiting van het buurthuis.', 'Met bewoners verkennen of een tijdelijke plek mogelijk is.', 'Meedenken over een ruimte.'],
  ['Meer jongeren op straat in de avond, ze geven aan dat er weinig te doen is.', 'Vaker aanwezig zijn op vrijdagavond en activiteiten met hen bedenken.', ''],
  ['Mantelzorgers melden zich laat, vaak pas als het echt niet meer gaat.', 'Huisartsen vragen eerder te verwijzen.', 'Aandacht voor vroege verwijzing in het overleg met de zorg.'],
];
const CITATEN = ['Fijn dat er iemand echt even de tijd nam.', 'Ik weet nu waar ik terechtkan.', 'Het duurde even voor ik iemand sprak, daarna ging het snel.', 'Ik sta er minder alleen voor.'];

// Vaste reeks willekeurige getallen, zodat de demo elke keer hetzelfde is.
let zaad = 20270101;
const kans = () => { zaad |= 0; zaad = (zaad + 0x6D2B79F5) | 0; let t = Math.imul(zaad ^ (zaad >>> 15), 1 | zaad); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const kies = (lijst) => lijst[Math.floor(kans() * lijst.length)];
const tussen = (a, b) => a + Math.floor(kans() * (b - a + 1));
const dag = (dagenTerug) => { const d = new Date(); d.setDate(d.getDate() - dagenTerug); return d.toLocaleDateString('sv-SE'); };

(async () => {
  const bestand = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'voorbeeld-opdracht.json');
  const inrichting = JSON.parse(fs.readFileSync(bestand, 'utf8'));
  const s = await start({ poort: 0, host: '127.0.0.1' });
  const basis = `http://127.0.0.1:${s.poort}`;
  try {
    if (s.db.prepare('SELECT COUNT(*) n FROM dossiers').get().n > 0) throw new Error('Deze werkplek bevat al dossiers. De demo vult alleen een lege omgeving.');

    const hash = await bev.hashWachtwoord(WACHTWOORD);
    const maak = (gebruikersnaam, naam, rol) => Number(s.db.prepare(
      'INSERT INTO gebruikers(gebruikersnaam, naam, rol, wachtwoord, moet_wijzigen, aangemaakt) VALUES (?,?,?,?,0,?)')
      .run(gebruikersnaam, naam, rol, hash, new Date().toISOString()).lastInsertRowid);
    maak('demo.coordinator', 'Carla de Coördinator', 'coordinator');
    if (!s.eerste) maak('demo.beheer', 'Demo Beheerder', 'beheerder');

    async function sessie(gebruikersnaam) {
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
    }

    const coordinator = await sessie('demo.coordinator');
    const { hoofdactiviteiten, opdracht } = await coordinator('POST', '/api/opdracht/import', inrichting);
    const actief = hoofdactiviteiten.filter((h) => h.actief);
    const kernen = opdracht.kernen.length ? opdracht.kernen : [''];
    const doelgroepen = opdracht.doelgroepen.length ? opdracht.doelgroepen : [''];
    const partners = opdracht.partners.length ? opdracht.partners : ['Partner'];

    // Twee medewerkers per hoofdactiviteit.
    const medewerkers = [];
    actief.forEach((h, i) => {
      for (let j = 0; j < 2; j++) {
        const voornaam = VOORNAMEN[(i * 2 + j) % VOORNAMEN.length];
        const gebruikersnaam = `demo.${voornaam.toLowerCase()}`;
        const id = maak(gebruikersnaam, `${voornaam} ${kies(['Jansen', 'de Boer', 'Peters', 'El Amrani', 'Willems', 'Yilmaz'])}`, 'medewerker');
        s.db.prepare('UPDATE gebruikers SET activiteiten = ? WHERE id = ?').run(JSON.stringify([h.id]), id);
        medewerkers.push({ id, gebruikersnaam, activiteit: h });
      }
    });

    let teller = 0;
    for (const m of medewerkers) {
      const roep = await sessie(m.gebruikersnaam);
      const h = m.activiteit;
      // Inwoners: aanmelding, gesprekken, afspraken, soms afgesloten.
      for (let n = 0; n < 9; n++) {
        const aangemeld = tussen(3, 150);
        const { dossier } = await roep('POST', '/api/dossiers', {
          soort: 'individueel', hoofdactiviteit_id: h.id, naam: `${kies(INWONERS_VOOR)} ${kies(INWONERS_ACHTER)}`, kern: kies(kernen),
          doelgroep: kies(doelgroepen), verwezen_door: kans() < 0.6 ? kies(partners) : kies(['Zelf gemeld', 'Familie of bekenden']), aangemeld_op: dag(aangemeld), vraag: kies(VRAGEN),
          geboortejaar: tussen(1940, 2008),
        });
        teller++;
        if (aangemeld < 12 && kans() < 0.4) continue; // wacht nog op eerste contact
        let moment = aangemeld - tussen(0, Math.min(18, aangemeld));
        const aantal = tussen(1, 5);
        for (let c = 0; c < aantal && moment >= 0; c++) {
          await roep('POST', `/api/dossiers/${dossier.id}/contacten`, {
            datum: dag(moment), soort: kies(['gesprek', 'gesprek', 'huisbezoek', 'telefonisch', c > 1 ? 'casusoverleg' : 'gesprek']), duur_min: kies([15, 30, 45, 60]),
            verslag: kies(VERSLAGEN), doorverwezen_naar: kans() < 0.15 ? kies(partners) : '',
            afspraken: kans() < 0.7 ? [{ tekst: kies(AFSPRAKEN), deadline: dag(moment - tussen(3, 21)), ...(kans() < 0.4 ? { wie_extern: 'Inwoner' } : {}) }] : [],
          });
          moment -= tussen(5, 25);
        }
        if (aantal >= 3 && kans() < 0.45) {
          await roep('POST', `/api/dossiers/${dossier.id}/afsluiten`, { reden: kies(['Vraag beantwoord', 'Doel bereikt', 'Overgedragen aan partner']), score: tussen(3, 5), ervaring: kans() < 0.5 ? kies(CITATEN) : '' });
        }
      }
      // Groepen en activiteiten.
      for (let n = 0; n < 2; n++) {
        const { dossier } = await roep('POST', '/api/dossiers', { soort: 'collectief', hoofdactiviteit_id: h.id, naam: `${kies(GROEPEN)} ${kies(kernen)}`.trim(), kern: kies(kernen), doelgroep: kies(doelgroepen), vraag: 'Terugkerende activiteit (fictief).' });
        for (let c = 0; c < 6; c++) {
          await roep('POST', `/api/dossiers/${dossier.id}/contacten`, {
            datum: dag(tussen(0, 140)), soort: kans() < 0.15 ? 'netwerkoverleg' : kies(['groepsactiviteit', 'ambulant', 'bijeenkomst']), duur_min: kies([60, 90, 120]),
            deelnemers: tussen(4, 28), kern: kies(kernen), verslag: 'Goede opkomst, prettige sfeer. Twee nieuwe gezichten.',
          });
        }
      }
      // Oude afspraken afronden, zodat niet alles te laat staat.
      const { afspraken } = await roep('GET', '/api/afspraken?mijn=1&status=open');
      for (const a of afspraken) if (a.deadline && (a.deadline < dag(10) || (a.deadline < dag(2) && kans() < 0.6))) await roep('PUT', `/api/afspraken/${a.id}`, { status: 'nagekomen' });
      // Signalen en ervaringen.
      const signaal = SIGNALEN[medewerkers.indexOf(m) % SIGNALEN.length];
      await roep('POST', '/api/signalen', { hoofdactiviteit_id: h.id, kern: kies(kernen), aard: kies(opdracht.signaalsoorten.length ? opdracht.signaalsoorten : ['']), wat: signaal[0], actie: signaal[1], vraag: signaal[2], datum: dag(tussen(1, 80)) });
      for (let n = 0; n < 4; n++) await roep('POST', '/api/ervaringen', { soort: 'inwoner', hoofdactiviteit_id: h.id, score: tussen(3, 5), tekst: kans() < 0.4 ? kies(CITATEN) : '', datum: dag(tussen(1, 100)) });
      await roep('POST', '/api/ervaringen', { soort: 'partner', hoofdactiviteit_id: h.id, score: tussen(3, 5), partner: kies(partners), tekst: 'Korte lijnen, we weten elkaar te vinden.', datum: dag(tussen(1, 100)) });
    }
    await coordinator('POST', '/api/berichten', { titel: 'Welkom op de werkplek', tekst: 'Dit is een demonstratie met verzonnen gegevens. Kijk gerust rond en probeer alles uit.' });

    console.log(`Demo gevuld: ${teller} inwoners, ${medewerkers.length} medewerkers, ${actief.length} hoofdactiviteiten. Alle gegevens zijn fictief.`);
    console.log(`\nInloggen (wachtwoord voor alle demo-accounts: ${WACHTWOORD})`);
    console.log('  demo.coordinator   ziet alles, verantwoording en inrichting');
    console.log(`  ${medewerkers[0].gebruikersnaam.padEnd(18)} medewerker ${medewerkers[0].activiteit.naam}`);
    console.log(`  ${medewerkers[1].gebruikersnaam.padEnd(18)} collega in hetzelfde team (open hetzelfde dossier op een tweede scherm)`);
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
