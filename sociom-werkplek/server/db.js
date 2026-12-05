'use strict';
// Eén lokaal databasebestand (SQLite, ingebouwd in Node.js). Geen externe databaseserver nodig.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS gebruikers(
  id INTEGER PRIMARY KEY,
  gebruikersnaam TEXT NOT NULL UNIQUE COLLATE NOCASE,
  naam TEXT NOT NULL,
  rol TEXT NOT NULL CHECK(rol IN ('medewerker','coordinator','beheerder')),
  teams TEXT NOT NULL DEFAULT '[]',
  wachtwoord TEXT NOT NULL,
  actief INTEGER NOT NULL DEFAULT 1,
  moet_wijzigen INTEGER NOT NULL DEFAULT 1,
  mislukt INTEGER NOT NULL DEFAULT 0,
  geblokkeerd_tot INTEGER NOT NULL DEFAULT 0,
  aangemaakt TEXT NOT NULL,
  laatst_ingelogd TEXT
);
CREATE TABLE IF NOT EXISTS sessies(
  token TEXT PRIMARY KEY,
  gebruiker_id INTEGER NOT NULL REFERENCES gebruikers(id),
  csrf TEXT NOT NULL,
  gestart INTEGER NOT NULL,
  actief INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS instellingen(sleutel TEXT PRIMARY KEY, waarde TEXT NOT NULL);

-- De opdracht van de opdrachtgever: waar moet de organisatie over verantwoorden?
CREATE TABLE IF NOT EXISTS hoofdactiviteiten(
  id INTEGER PRIMARY KEY,
  naam TEXT NOT NULL UNIQUE,
  doel TEXT NOT NULL DEFAULT '',
  prioriteit TEXT NOT NULL DEFAULT '',
  budget REAL NOT NULL DEFAULT 0,
  volgorde INTEGER NOT NULL DEFAULT 0,
  actief INTEGER NOT NULL DEFAULT 1
);
-- De eigen organisatie: diensten (wat bieden we aan) en teams (wie doet het).
-- Elke dienst valt onder één hoofdactiviteit, zodat de verantwoording vanzelf klopt.
CREATE TABLE IF NOT EXISTS diensten(
  id INTEGER PRIMARY KEY,
  naam TEXT NOT NULL UNIQUE,
  hoofdactiviteit_id INTEGER NOT NULL REFERENCES hoofdactiviteiten(id),
  omschrijving TEXT NOT NULL DEFAULT '',
  volgorde INTEGER NOT NULL DEFAULT 0,
  actief INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS teams(
  id INTEGER PRIMARY KEY,
  naam TEXT NOT NULL UNIQUE,
  omschrijving TEXT NOT NULL DEFAULT '',
  diensten TEXT NOT NULL DEFAULT '[]',
  actief INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS themas(
  id INTEGER PRIMARY KEY,
  naam TEXT NOT NULL,
  toelichting TEXT NOT NULL DEFAULT '',
  indicatoren TEXT NOT NULL DEFAULT '[]',
  volgorde INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS leveringen(
  id INTEGER PRIMARY KEY,
  datum TEXT,
  moment TEXT NOT NULL DEFAULT '',
  omschrijving TEXT NOT NULL,
  overleg TEXT NOT NULL DEFAULT '',
  geleverd_op TEXT,
  notitie TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS voortgang(
  hoofdactiviteit_id INTEGER NOT NULL REFERENCES hoofdactiviteiten(id),
  periode TEXT NOT NULL,
  prioriteit TEXT NOT NULL DEFAULT '',
  ontwikkelingen TEXT NOT NULL DEFAULT '',
  besteding REAL,
  verschuiving TEXT NOT NULL DEFAULT '',
  door INTEGER,
  bijgewerkt TEXT,
  PRIMARY KEY(hoofdactiviteit_id, periode)
);

-- Registratie. Velden met _v zijn versleuteld opgeslagen.
CREATE TABLE IF NOT EXISTS dossiers(
  id INTEGER PRIMARY KEY,
  soort TEXT NOT NULL CHECK(soort IN ('individueel','collectief')),
  hoofdactiviteit_id INTEGER NOT NULL REFERENCES hoofdactiviteiten(id),
  dienst_id INTEGER REFERENCES diensten(id),
  team_id INTEGER REFERENCES teams(id),
  naam_v TEXT NOT NULL,
  geboortejaar INTEGER,
  contact_v TEXT NOT NULL DEFAULT '',
  vraag_v TEXT NOT NULL DEFAULT '',
  doel_v TEXT NOT NULL DEFAULT '',        -- wat wil de inwoner bereiken?
  netwerk_v TEXT NOT NULL DEFAULT '',     -- wie zijn er betrokken (familie, huisarts, andere hulp)?
  letop_v TEXT NOT NULL DEFAULT '',       -- geheugensteun bovenaan het dossier
  onderwerpen TEXT NOT NULL DEFAULT '[]', -- waar gaat de vraag over (leefgebieden)
  meervoudig INTEGER NOT NULL DEFAULT 0,  -- spelen er meerdere dingen tegelijk?
  kern TEXT NOT NULL DEFAULT '',
  doelgroep TEXT NOT NULL DEFAULT '',
  verwezen_door TEXT NOT NULL DEFAULT '',
  eigenaar_id INTEGER NOT NULL REFERENCES gebruikers(id),
  status TEXT NOT NULL DEFAULT 'aangemeld' CHECK(status IN ('aangemeld','actief','afgesloten')),
  aangemeld_op TEXT NOT NULL,
  afgesloten_op TEXT,
  afsluitreden TEXT NOT NULL DEFAULT '',
  resultaat TEXT NOT NULL DEFAULT '',     -- bij afsluiten: is het doel bereikt?
  vervolg TEXT NOT NULL DEFAULT '',       -- bij afsluiten: hoe gaat de inwoner verder?
  versie INTEGER NOT NULL DEFAULT 1,
  aangemaakt TEXT NOT NULL,
  gewijzigd TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS dossiers_activiteit ON dossiers(hoofdactiviteit_id, status);
CREATE INDEX IF NOT EXISTS dossiers_team ON dossiers(team_id, status);

CREATE TABLE IF NOT EXISTS contacten(
  id INTEGER PRIMARY KEY,
  dossier_id INTEGER NOT NULL REFERENCES dossiers(id),
  datum TEXT NOT NULL,
  soort TEXT NOT NULL,
  duur_min INTEGER,
  deelnemers INTEGER NOT NULL DEFAULT 1,
  kern TEXT NOT NULL DEFAULT '',
  verslag_v TEXT NOT NULL DEFAULT '',
  doorverwezen_naar TEXT NOT NULL DEFAULT '',
  auteur_id INTEGER NOT NULL REFERENCES gebruikers(id),
  versie INTEGER NOT NULL DEFAULT 1,
  aangemaakt TEXT NOT NULL,
  gewijzigd TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contacten_dossier ON contacten(dossier_id, datum);
CREATE INDEX IF NOT EXISTS contacten_datum ON contacten(datum);

CREATE TABLE IF NOT EXISTS afspraken(
  id INTEGER PRIMARY KEY,
  dossier_id INTEGER REFERENCES dossiers(id),
  contact_id INTEGER REFERENCES contacten(id),
  tekst_v TEXT NOT NULL,
  eigenaar_id INTEGER REFERENCES gebruikers(id),
  wie_extern TEXT NOT NULL DEFAULT '',
  deadline TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','nagekomen','vervallen')),
  aangemaakt_door INTEGER NOT NULL REFERENCES gebruikers(id),
  aangemaakt TEXT NOT NULL,
  afgerond_op TEXT
);
CREATE INDEX IF NOT EXISTS afspraken_eigenaar ON afspraken(eigenaar_id, status);
CREATE INDEX IF NOT EXISTS afspraken_dossier ON afspraken(dossier_id);

-- Signalen en ervaringen bevatten bewust geen koppeling met een persoon.
CREATE TABLE IF NOT EXISTS signalen(
  id INTEGER PRIMARY KEY,
  datum TEXT NOT NULL,
  hoofdactiviteit_id INTEGER NOT NULL REFERENCES hoofdactiviteiten(id),
  kern TEXT NOT NULL DEFAULT '',
  aard TEXT NOT NULL DEFAULT '',
  wat TEXT NOT NULL,
  actie TEXT NOT NULL DEFAULT '',
  vraag TEXT NOT NULL DEFAULT '',
  auteur_id INTEGER NOT NULL REFERENCES gebruikers(id),
  aangemaakt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ervaringen(
  id INTEGER PRIMARY KEY,
  datum TEXT NOT NULL,
  soort TEXT NOT NULL CHECK(soort IN ('inwoner','partner')),
  hoofdactiviteit_id INTEGER NOT NULL REFERENCES hoofdactiviteiten(id),
  score INTEGER CHECK(score BETWEEN 1 AND 5),
  tekst TEXT NOT NULL DEFAULT '',
  partner TEXT NOT NULL DEFAULT '',
  aangemaakt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS berichten(
  id INTEGER PRIMARY KEY,
  titel TEXT NOT NULL,
  tekst TEXT NOT NULL,
  auteur_id INTEGER NOT NULL REFERENCES gebruikers(id),
  aangemaakt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activiteit(
  id INTEGER PRIMARY KEY,
  tijd TEXT NOT NULL,
  gebruiker_id INTEGER NOT NULL,
  tekst TEXT NOT NULL
);
-- Wie deed wat en wie keek waar? Nodig voor verantwoording onder de AVG.
CREATE TABLE IF NOT EXISTS audit(
  id INTEGER PRIMARY KEY,
  tijd TEXT NOT NULL,
  gebruiker_id INTEGER,
  gebruiker TEXT NOT NULL DEFAULT '',
  actie TEXT NOT NULL,
  object TEXT NOT NULL DEFAULT '',
  object_id INTEGER,
  detail TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_tijd ON audit(tijd);
`;

function openDatabase(dataMap) {
  fs.mkdirSync(dataMap, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataMap, 'werkplek.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  werkBij(db);
  return db;
}

// Een database van een eerdere versie krijgt de kolommen die er later bij zijn gekomen.
const LATER_TOEGEVOEGD = {
  dossiers: {
    doel_v: "TEXT NOT NULL DEFAULT ''", netwerk_v: "TEXT NOT NULL DEFAULT ''", letop_v: "TEXT NOT NULL DEFAULT ''",
    onderwerpen: "TEXT NOT NULL DEFAULT '[]'", meervoudig: 'INTEGER NOT NULL DEFAULT 0',
    resultaat: "TEXT NOT NULL DEFAULT ''", vervolg: "TEXT NOT NULL DEFAULT ''",
  },
};
function werkBij(db) {
  for (const [tabel, kolommen] of Object.entries(LATER_TOEGEVOEGD)) {
    const aanwezig = new Set(db.prepare(`PRAGMA table_info(${tabel})`).all().map((k) => k.name));
    for (const [kolom, soort] of Object.entries(kolommen)) {
      if (!aanwezig.has(kolom)) db.exec(`ALTER TABLE ${tabel} ADD COLUMN ${kolom} ${soort}`);
    }
  }
}

// Voert een reeks wijzigingen uit als één geheel: alles of niets.
function transactie(db, werk) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const uitkomst = werk();
    db.exec('COMMIT');
    return uitkomst;
  } catch (fout) {
    db.exec('ROLLBACK');
    throw fout;
  }
}

module.exports = { openDatabase, transactie, werkBij, SCHEMA };
