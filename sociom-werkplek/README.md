# Sociom Werkplek

Een besloten werkplek voor sociaal werkers: een eigen bureaublad in de browser met daarop de apps die je voor het dagelijks werk nodig hebt. Het systeem draait op een eigen server binnen het interne netwerk, heeft geen internet nodig en is bedoeld voor maximaal 200 medewerkers.

Dit is een werkend prototype. Het is getest met verzonnen gegevens en nog niet vrijgegeven voor echte persoonsgegevens. Onder "Wat nog moet gebeuren" staat wat daarvoor nodig is.

## Uitgangspunt

De opbouw volgt twee vragen, in deze volgorde.

1. **Wat moet de organisatie aan de opdrachtgever opleveren?** De subsidieopdracht (hoofdactiviteiten, doelen, prioriteiten, budgetten, verantwoordingsthema's en levermomenten) wordt als inrichting geladen. De software bevat zelf geen opdracht; een nieuwe of gewijzigde beschikking betekent een nieuw inrichtingsbestand, geen aanpassing van de code.
2. **Hoe kost dat de sociaal werker zo min mogelijk moeite?** De medewerker legt één keer vast wat hij toch al doet: het gesprek, de afspraken, een signaal. De cijfers voor de verantwoording worden daaruit afgeleid. Niemand hoeft apart te turven.

## De apps op het bureaublad

| App | Voor wie | Wat je ermee doet |
|---|---|---|
| Portal | iedereen | Startpunt: mijn week in vier getallen, mijn openstaande afspraken, inwoners die wachten op een eerste contact, dossiers waar lang geen contact is geweest, verder waar ik was, mededelingen, wie er online is. |
| Registratie | medewerkers, coördinatoren | Dossiers van inwoners en van groepen of activiteiten. Gespreksverslagen vastleggen, met de afspraken uit dat gesprek er direct bij. |
| Afspraken | medewerkers, coördinatoren | Alle afspraken op één plek: te laat, vandaag, deze week, later. Afvinken, laten vervallen, losse afspraak toevoegen. |
| Signalen | medewerkers, coördinatoren | Patronen die je in de wijk opvallen en ervaringen van inwoners en partners, zonder koppeling aan een persoon. |
| Teams | iedereen (inrichten: coördinator, beheerder) | De teams met hun medewerkers, diensten en werkvoorraad, en de lijst van diensten. De coördinator draagt hier bij vakantie, ziekte of vertrek alle dossiers van een collega in één keer over. |
| Opdracht | iedereen (inrichten: coördinator) | Wat de opdrachtgever vraagt, de leverkalender, en per onderdeel waar je het vastlegt. |
| Verantwoording | coördinatoren | De rapportage per hoofdactiviteit en periode, afdrukken als pdf en cijfers exporteren (csv). |
| Beheer | beheerder | Accounts (maximaal 200), logboek en back-up. |
| Mijn account | iedereen | Wachtwoord wijzigen. |

### Teams en diensten

De indeling heeft drie lagen. Een **hoofdactiviteit** is waar de opdrachtgever voor betaalt en waarover je verantwoordt. Een **dienst** is wat de organisatie aanbiedt; elke dienst hoort bij precies één hoofdactiviteit. Een **team** bestaat uit medewerkers en levert een of meer diensten.

Een medewerker kiest bij een nieuw dossier alleen de dienst, en ziet daarbij alleen de diensten van het eigen team. De hoofdactiviteit en het team volgen daaruit. Zo hoeft niemand te weten hoe de beschikking is ingedeeld om goed te registreren, en telt elk dossier vanzelf onder de juiste hoofdactiviteit mee. Leveren meerdere teams dezelfde dienst en zit iemand in meer dan één daarvan, dan vraagt het formulier ook om het team.

In de app Teams ziet iedereen de teams, hun diensten en wie er lid is. Van het eigen team (en als coördinator van alle teams) zie je ook de werkvoorraad: lopende dossiers, inwoners die wachten op een eerste contact, open afspraken en afspraken die te laat zijn. Coördinatoren en de beheerder maken teams en diensten aan en wijzigen ze. Een wijziging in de samenstelling van een team werkt direct door in wat iemand mag zien. Verhuist een dienst naar een andere hoofdactiviteit, dan verhuizen de dossiers van die dienst mee.

### Wat je bij een inwoner vastlegt

Verplicht zijn alleen de naam en de dienst. De rest is er om het werk en de verantwoording te helpen, en kost zo min mogelijk schrijfwerk:

- **Waar gaat de vraag over?** Aantikken uit een lijst van onderwerpen (in te richten), met een vinkje als er meer tegelijk speelt. Hiermee worden aard en complexiteit van vragen telbaar.
- **Wat wil de inwoner bereiken?** In eigen woorden. Bij het afsluiten vraagt het systeem of dat is gelukt en hoe de inwoner verdergaat: zelf, met het eigen netwerk of met andere hulp.
- **Wie zijn er betrokken?** Familie, buren, huisarts of andere hulp.
- **Let op.** Een geheugensteun die bovenaan het dossier staat, zoals "bel eerst" of "slechthorend".

Een koppeling, bijvoorbeeld van een vrijwilliger aan een organisatie of van een maatje aan een inwoner, leg je vast als soort contact en telt apart mee. Een organisatie of initiatief dat je ondersteunt, registreer je als "groep, activiteit of organisatie".

### Hulp bij het dagelijks werk

- **Verslag schrijven.** De knop "Opbouw invoegen" zet kopjes neer om onder te schrijven. Tekst die nog niet is opgeslagen blijft staan als je wegklikt, en verdwijnt bij het sluiten van het tabblad; er blijft niets achter op de computer.
- **Snel zoeken.** Met Ctrl + K of het vergrootglas in de taakbalk ga je vanaf elke plek naar een dossier.
- **Niemand uit beeld.** Lopende dossiers waar vier weken geen contact is geweest, komen op het Portal te staan.
- **Overdragen.** Eén dossier draag je over in het dossier zelf; de coördinator draagt alles van een collega in één keer over in de app Teams.

### Afspraken

Afspraken zijn een eigen onderdeel en geen losse regel in een verslag. Bij het vastleggen van een gesprek voeg je ze direct toe: wat, wie (jij, een collega, de inwoner of een partner) en wanneer. Ze komen daarna terug op het Portal van degene die aan zet is, in de app Afspraken en in het dossier. Een afspraak is open, nagekomen of vervallen.

### Van registratie naar verantwoording

De verantwoording is opgebouwd uit vaste bouwstenen. In de inrichting bepaal je onder welk thema elke bouwsteen valt en hoe dat thema heet.

| Bouwsteen | Komt uit |
|---|---|
| `bereik` | Unieke inwoners met een contact in de periode, plus deelnames aan activiteiten; naar kern en doelgroep. |
| `wachttijd` | Dagen tussen "aangemeld op" en het eerste vastgelegde contact. |
| `spreiding` | De kern die bij een activiteit of contact is gekozen. |
| `ervaring_inwoner` | De ervaring bij het afsluiten van een dossier, of los vastgelegd. |
| `ervaring_partner` | Ervaringen van samenwerkingspartners, vastgelegd via Signalen. |
| `verwijzingen` | "Verwezen door" bij de aanmelding en "doorverwezen naar" bij een gesprek. |
| `netwerk` | Contacten van de soort netwerkoverleg of casusoverleg. |
| `signalen` | De app Signalen. |
| `vragen` | Onderwerpen en het vinkje "meer tegelijk" bij nieuwe aanmeldingen. |
| `resultaat` | Bij afsluiten: doel bereikt, hoe verder en de reden van afsluiten. |
| `output` | Aantal en soort activiteiten, en het aantal koppelingen. |

Rapportages bevatten alleen opgetelde gegevens. Aantallen kleiner dan 5 worden als `<5` getoond, ook in de export, zodat niemand herleidbaar is.

## Live samenwerken zonder internet

Voor live samenwerken is geen internet nodig, wel een netwerk. De werkplek draait op één server in het eigen netwerk. Medewerkers openen de werkplek in hun browser:

- op kantoor via het interne netwerk (bekabeld of de interne wifi);
- thuis of op locatie via de VPN van de organisatie, waardoor de laptop zich gedraagt alsof hij op kantoor staat.

De server houdt met elke ingelogde browser een open verbinding aan (server-sent events). Legt een collega iets vast, dan krijgen de anderen direct een seintje en ververst hun scherm. Je ziet wie er online is en wie hetzelfde dossier open heeft. Over die verbinding gaat alleen de melding dát er iets is veranderd, nooit de inhoud van een dossier; de browser haalt de inhoud daarna zelf op en de server controleert dan opnieuw of die medewerker het mag zien.

Werken twee mensen tegelijk aan hetzelfde verslag, dan krijgt de tweede bij het opslaan de melding dat een collega het intussen heeft gewijzigd. Er wordt niets stilzwijgend overschreven.

## Beveiliging

Wat is ingebouwd:

- **Geen internet.** De server antwoordt alleen op verzoeken uit interne netwerken (instelbaar). De pagina's laden niets van buiten: geen externe lettertypen, scripts of meetdiensten.
- **Geen afhankelijkheden.** Het systeem gebruikt uitsluitend wat in Node.js zit. Er worden geen pakketten van derden geïnstalleerd, dus daar kan ook geen kwetsbaarheid in zitten.
- **Versleutelde opslag van gevoelige velden.** Naam, contactgegevens, hulpvraag, doel, betrokkenen, geheugensteun, verslagen en afspraken staan versleuteld in de database (AES-256-GCM). De sleutel staat in een apart bestand, los van de database en de back-ups.
- **Versleutelde verbinding.** Met een eigen certificaat draait de werkplek over https.
- **Inloggen.** Wachtwoorden van minimaal 12 tekens, opgeslagen met scrypt. Een nieuw account krijgt een tijdelijk wachtwoord dat bij de eerste keer inloggen moet worden gewijzigd. Na 5 mislukte pogingen is het account 15 minuten geblokkeerd. Een sessie verloopt na 30 minuten inactiviteit.
- **Rollen en teams.** Een medewerker ziet zijn eigen dossiers en die van de teams waarin hij zit. Een coördinator ziet alles en kan exporteren. De beheerder beheert accounts en ziet geen dossiers.
- **Logboek.** Inloggen, inzien van een dossier, wijzigen, exporteren en accountbeheer worden vastgelegd.
- **Dataminimalisatie.** Geen BSN, geboortejaar in plaats van geboortedatum, signalen en ervaringen zonder koppeling aan een persoon.
- **Technische maatregelen in de browser.** Strikte content security policy, sessiecookie die niet door scripts te lezen is, bescherming tegen verzoeken vanaf andere websites.

Wat het systeem niet zelf kan regelen en dus bij de server en de organisatie ligt: versleuteling van de schijf, toegang tot de serverruimte en het beheeraccount van de server, de VPN, updates van het besturingssysteem en het veilig bewaren van de sleutel en de back-ups.

## Wat nog moet gebeuren voordat er echte gegevens in mogen

Dit prototype is technisch zorgvuldig opgezet, maar dat maakt het nog geen vrijgegeven systeem.

- **DPIA en akkoord van de functionaris gegevensbescherming.** Verplicht bij deze soort gegevens.
- **Onafhankelijke beveiligingstest (pentest).** De ingebouwde tests controleren of de maatregelen werken zoals bedoeld; ze vervangen geen test door een buitenstaander.
- **Bewaartermijnen.** Automatisch verwijderen of anonimiseren na een termijn is nog niet gebouwd. Hetzelfde geldt voor een export van één dossier bij een inzageverzoek.
- **Tweestapsverificatie.** Nog niet aanwezig. Koppeling met het bestaande organisatie-account (single sign-on) is het overwegen waard.
- **Database.** De ingebouwde database van Node.js (`node:sqlite`) is in Node 22 nog als experimenteel gemarkeerd. Voor 200 gebruikers is de capaciteit ruim voldoende, maar leg de Node-versie vast en test een update voordat je die doorvoert.
- **Sleutelbeheer.** Wie het sleutelbestand kwijtraakt, kan de versleutelde velden niet meer lezen. Er is een procedure nodig voor bewaren en vervangen.
- **Overgang.** Gegevens overzetten uit het huidige registratiesysteem is niet gebouwd.
- **Toegankelijkheid en apparaten.** Getest in Chromium op een breed scherm en op telefoonformaat. Andere browsers en schermlezers zijn niet getest.

## Installeren

Nodig: een server (of voor een proef een gewone computer) met Node.js 22.13 of nieuwer. Er hoeft niets te worden gedownload of geïnstalleerd.

```
npm start
```

Bij de eerste start maakt het systeem het account `beheer` aan en toont eenmalig het tijdelijke wachtwoord in het venster waarin je het hebt gestart. Open daarna de werkplek in de browser op het adres dat wordt getoond.

### Uitproberen met verzonnen gegevens

```
npm run demo
npm start
```

De demo vult een lege omgeving met een fictieve opdracht, fictieve diensten en teams, fictieve medewerkers en fictieve inwoners, en toont de accounts waarmee je kunt inloggen. Open de werkplek in twee browservensters met twee verschillende accounts om het live samenwerken te zien. Gebruik de demo nooit op een omgeving met echte gegevens.

### Proefversie in de browser

Voor een eerste indruk zonder server is er een proefversie. Die bevat dezelfde schermen en dezelfde serverlogica, maar draait volledig in de browser: de database is een bestand in het geheugen van de browser, en collega's worden nagespeeld om het live samenwerken te laten zien. Bouwen gaat zo:

```
npm install --no-save sql.js
node proef/bouw.js proef-uit node_modules/sql.js/dist/sql-asm.js
```

De map `proef-uit` is daarna een losse website die je met elke eenvoudige webserver kunt tonen. Op het inlogscherm kies je als wie je wilt kijken. Met de knop Proef in de taakbalk laat je een collega meewerken, wissel je van account, laad je een eigen inrichtingsbestand of begin je opnieuw.

De proefversie is uitsluitend bedoeld om te kijken en te wennen. Zij heeft **geen echte beveiliging**: geen versleuteling, geen netwerkafscherming en geen echte wachtwoordcontrole. Voer er nooit gegevens van echte inwoners in. `sql.js` is alleen nodig om de proefversie te bouwen; de werkplek zelf blijft zonder pakketten van derden.

### De eigen opdracht laden

De opdracht staat in een inrichtingsbestand (json). `scripts/voorbeeld-opdracht.json` laat de opbouw zien met een verzonnen opdracht, inclusief diensten en teams. Staan er geen diensten of teams in het bestand, dan krijgt elke hoofdactiviteit één dienst en één team, die je daarna in de app Teams aanpast. Laden kan op drie manieren:

- in de app Opdracht, tabblad Inrichten, als coördinator;
- bij een proef: `npm run demo -- pad/naar/opdracht.json` (eigen inrichting, verzonnen registraties);
- in de proefversie in de browser, via de knop Proef (het bestand blijft in de browser).

Het inrichtingsbestand van de eigen organisatie hoort niet in deze broncode. Bestanden met de naam `opdracht-*.json` worden daarom door git genegeerd, net als de map met gegevens, sleutels en certificaten.

### Versleutelde verbinding

```
npm run certificaat -- werkplek.intern 192.168.1.10
SOCIOM_TLS_CERT=data/tls-cert.pem SOCIOM_TLS_SLEUTEL=data/tls-sleutel.pem npm start
```

Heeft de organisatie een eigen interne certificaatautoriteit, gebruik dan een certificaat daarvan; dan krijgen medewerkers geen waarschuwing in de browser.

### Instellingen

| Variabele | Standaard | Betekenis |
|---|---|---|
| `SOCIOM_POORT` | `8443` | Poort waarop de werkplek luistert. |
| `SOCIOM_HOST` | `0.0.0.0` | Netwerkadres van de server waarop wordt geluisterd. |
| `SOCIOM_DATA` | `./data` | Map voor database, sleutel en back-ups. Zet deze op een versleutelde schijf. |
| `SOCIOM_NETWERKEN` | alleen interne adresreeksen | Netwerken die toegang krijgen, gescheiden door komma's. Beperk dit tot het eigen kantoor- en VPN-netwerk. |
| `SOCIOM_TLS_CERT`, `SOCIOM_TLS_SLEUTEL` | leeg | Certificaat en sleutel voor https. |
| `SOCIOM_SESSIE_MIN` | `30` | Minuten inactiviteit waarna een sessie verloopt. |
| `SOCIOM_SLEUTEL` | leeg | De versleutelsleutel, als die niet als bestand in de gegevensmap mag staan. |

### Back-up

```
npm run backup -- /pad/naar/backupmap
```

Plan dit elke nacht in. De back-up bevat de versleutelde gegevens; bewaar het sleutelbestand (`sleutel.key`) op een andere plek dan de back-ups. De beheerder kan ook vanuit de app Beheer een back-up maken.

## Testen

```
npm test
```

De tests starten een echte server en controleren onder meer: toegang per rol en per team, registreren per dienst, blokkade na mislukte pogingen, weigering van verzoeken van buiten het interne netwerk, versleuteling in de database, het maximum van 200 accounts, de berekening van de rapportage, het afschermen van kleine aantallen en dat live-meldingen geen inhoud bevatten.

## Opbouw van de code

```
server/     de server: instellingen, beveiliging, database, live-verbinding, rapportage, api
public/     het bureaublad en de apps (html, css, javascript, lettertypen)
scripts/    demo, back-up, certificaat, voorbeeld van een inrichtingsbestand
proef/      bouwscript en browseronderdelen van de proefversie
test/       geautomatiseerde tests
```
