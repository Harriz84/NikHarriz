'use strict';
// De verzonnen gegevens van de demo. Dit onderdeel weet niets van de server: het krijgt een manier om
// accounts te maken en een manier om als medewerker handelingen te doen. Daardoor vult hetzelfde script
// de demo op een server (npm run demo) en de proefversie in de browser.
// Alle namen, verslagen en cijfers zijn fictief.

const WACHTWOORD = 'Demo-wachtwoord-2027';
const VOORNAMEN = ['Sanne', 'Daan', 'Fatima', 'Bram', 'Lotte', 'Youssef', 'Marieke', 'Koen', 'Aylin', 'Thijs', 'Noor', 'Ruben', 'Emma', 'Jesse', 'Hanna', 'Milan'];
const ACHTERNAMEN = ['Jansen', 'de Boer', 'Peters', 'El Amrani', 'Willems', 'Yilmaz'];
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
const DOELEN = ['Weer overzicht over de post en de rekeningen.', 'Vaker onder de mensen komen.', 'Weten bij wie ik terechtkan als het niet gaat.', 'Zelf de afspraken kunnen regelen.', 'Iets omhanden hebben in de week.'];
const BETROKKENEN = ['Dochter helpt met de post. Huisarts is op de hoogte.', 'Buurvrouw kijkt af en toe binnen.', 'Begeleider van de woningcorporatie denkt mee.', 'Broer woont in de buurt, contact is wisselend.'];
const LETOP = ['Bel eerst, doet niet open voor onbekenden.', 'Slechthorend: rustig en duidelijk praten.', 'Hond in huis.', 'Liever afspreken in de ochtend.'];
const CITATEN = ['Fijn dat er iemand echt even de tijd nam.', 'Ik weet nu waar ik terechtkan.', 'Het duurde even voor ik iemand sprak, daarna ging het snel.', 'Ik sta er minder alleen voor.'];

// opties:
//   inrichting      de opdracht, diensten en teams (zelfde opbouw als voorbeeld-opdracht.json)
//   maakAccount     (gebruikersnaam, naam, rol) => id; maakt een account dat direct kan inloggen
//   sessie          (gebruikersnaam) => roep(methode, pad, body); roep geeft de gegevens terug of gooit een fout
//   metBeheerder    ook een demo-beheerder aanmaken
//   perMedewerker   aantal inwoners per medewerker (standaard 9)
//   voortgang       (tekst) => void; om te laten zien hoe ver het vullen is
async function vulDemo({ inrichting, maakAccount, sessie, metBeheerder = true, perMedewerker = 9, voortgang = () => {} }) {
  // Vaste reeks willekeurige getallen, zodat de demo elke keer hetzelfde is.
  let zaad = 20270101;
  const kans = () => { zaad |= 0; zaad = (zaad + 0x6D2B79F5) | 0; let t = Math.imul(zaad ^ (zaad >>> 15), 1 | zaad); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const kies = (lijst) => lijst[Math.floor(kans() * lijst.length)];
  const tussen = (a, b) => a + Math.floor(kans() * (b - a + 1));
  const dag = (dagenTerug) => { const d = new Date(); d.setDate(d.getDate() - dagenTerug); return d.toLocaleDateString('sv-SE'); };

  await maakAccount('demo.coordinator', 'Carla de Coördinator', 'coordinator');
  if (metBeheerder) await maakAccount('demo.beheer', 'Demo Beheerder', 'beheerder');
  const coordinator = await sessie('demo.coordinator');
  const { opdracht } = await coordinator('POST', '/api/opdracht/import', inrichting);
  const organisatie = await coordinator('GET', '/api/teams');
  const kernen = opdracht.kernen.length ? opdracht.kernen : [''];
  const doelgroepen = opdracht.doelgroepen.length ? opdracht.doelgroepen : [''];
  const partners = opdracht.partners.length ? opdracht.partners : ['Partner'];
  const signaalsoorten = opdracht.signaalsoorten.length ? opdracht.signaalsoorten : [''];
  const onderwerpen = opdracht.onderwerpen || [];
  const enkele = (lijst, aantal) => [...new Set(Array.from({ length: aantal }, () => kies(lijst)))];

  // Twee medewerkers per team.
  const medewerkers = [];
  const teams = organisatie.teams.filter((t) => t.actief && t.diensten.length);
  for (const team of teams) {
    const leden = [];
    for (let j = 0; j < 2; j++) {
      const n = medewerkers.length;
      const voornaam = VOORNAMEN[n % VOORNAMEN.length];
      const gebruikersnaam = `demo.${voornaam.toLowerCase()}${n >= VOORNAMEN.length ? Math.floor(n / VOORNAMEN.length) + 1 : ''}`;
      const naam = `${voornaam} ${kies(ACHTERNAMEN)}`;
      const id = await maakAccount(gebruikersnaam, naam, 'medewerker');
      leden.push(id);
      medewerkers.push({ id, gebruikersnaam, naam, team });
    }
    await coordinator('PUT', `/api/teams/${team.id}`, { naam: team.naam, omschrijving: team.omschrijving, diensten: team.diensten, leden });
  }

  let teller = 0;
  for (const m of medewerkers) {
    await voortgang(`${m.team.naam}: ${m.naam}`);
    const roep = await sessie(m.gebruikersnaam);
    const diensten = organisatie.diensten.filter((d) => m.team.diensten.includes(d.id));
    // Inwoners: aanmelding, gesprekken, afspraken, soms afgesloten.
    for (let n = 0; n < perMedewerker; n++) {
      const aangemeld = tussen(3, 150);
      const { dossier } = await roep('POST', '/api/dossiers', {
        soort: 'individueel', dienst_id: kies(diensten).id, naam: `${kies(INWONERS_VOOR)} ${kies(INWONERS_ACHTER)}`, kern: kies(kernen),
        doelgroep: kies(doelgroepen), verwezen_door: kans() < 0.6 ? kies(partners) : kies(['Zelf gemeld', 'Familie of bekenden']), aangemeld_op: dag(aangemeld), vraag: kies(VRAGEN),
        geboortejaar: tussen(1940, 2008),
        ...(() => {
          const gekozen = onderwerpen.length && kans() < 0.9 ? enkele(onderwerpen, tussen(1, 3)) : [];
          return { onderwerpen: gekozen, meervoudig: gekozen.length > 1 && kans() < 0.8 };
        })(),
        doel: kans() < 0.7 ? kies(DOELEN) : '', netwerk: kans() < 0.4 ? kies(BETROKKENEN) : '', letop: kans() < 0.2 ? kies(LETOP) : '',
      });
      teller++;
      if (aangemeld < 12 && kans() < 0.4) continue; // wacht nog op eerste contact
      let moment = aangemeld - tussen(0, Math.min(18, aangemeld));
      const aantal = tussen(1, 5);
      for (let c = 0; c < aantal && moment >= 0; c++) {
        await roep('POST', `/api/dossiers/${dossier.id}/contacten`, {
          datum: dag(moment), soort: kies(['gesprek', 'gesprek', 'huisbezoek', 'telefonisch', c > 1 ? 'casusoverleg' : 'gesprek', c > 0 ? 'koppeling' : 'gesprek']), duur_min: kies([15, 30, 45, 60]),
          verslag: kies(VERSLAGEN), doorverwezen_naar: kans() < 0.15 ? kies(partners) : '',
          afspraken: kans() < 0.7 ? [{ tekst: kies(AFSPRAKEN), deadline: dag(moment - tussen(3, 21)), ...(kans() < 0.4 ? { wie_extern: 'Inwoner' } : {}) }] : [],
        });
        moment -= tussen(5, 25);
      }
      if (aantal >= 3 && kans() < 0.55) {
        await roep('POST', `/api/dossiers/${dossier.id}/afsluiten`, {
          reden: kies(['Ondersteuning afgerond', 'Ondersteuning afgerond', 'Overgedragen aan partner', 'Inwoner is gestopt']), score: tussen(3, 5), ervaring: kans() < 0.5 ? kies(CITATEN) : '',
          resultaat: kies(['bereikt', 'bereikt', 'bereikt', 'deels', 'deels', 'niet']), vervolg: kies(['zelf', 'zelf', 'netwerk', 'hulp', 'onbekend']),
        });
      }
    }
    // Groepen en activiteiten.
    for (let n = 0; n < 2; n++) {
      const { dossier } = await roep('POST', '/api/dossiers', { soort: 'collectief', dienst_id: kies(diensten).id, naam: `${kies(GROEPEN)} ${kies(kernen)}`.trim(), kern: kies(kernen), doelgroep: kies(doelgroepen), vraag: 'Terugkerende activiteit (fictief).' });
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
    const activiteit = kies(diensten).hoofdactiviteit_id;
    const signaal = SIGNALEN[medewerkers.indexOf(m) % SIGNALEN.length];
    await roep('POST', '/api/signalen', { hoofdactiviteit_id: activiteit, kern: kies(kernen), aard: kies(signaalsoorten), wat: signaal[0], actie: signaal[1], vraag: signaal[2], datum: dag(tussen(1, 80)) });
    for (let n = 0; n < 4; n++) await roep('POST', '/api/ervaringen', { soort: 'inwoner', hoofdactiviteit_id: activiteit, score: tussen(3, 5), tekst: kans() < 0.4 ? kies(CITATEN) : '', datum: dag(tussen(1, 100)) });
    await roep('POST', '/api/ervaringen', { soort: 'partner', hoofdactiviteit_id: activiteit, score: tussen(3, 5), partner: kies(partners), tekst: 'Korte lijnen, we weten elkaar te vinden.', datum: dag(tussen(1, 100)) });
  }
  await coordinator('POST', '/api/berichten', { titel: 'Welkom op de werkplek', tekst: 'Dit is een demonstratie met verzonnen gegevens. Kijk gerust rond en probeer alles uit.' });
  return { inwoners: teller, medewerkers, teams, diensten: organisatie.diensten };
}

module.exports = { vulDemo, WACHTWOORD };
