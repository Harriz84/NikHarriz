'use strict';
// Back-up vanaf de opdrachtregel, bijvoorbeeld elke nacht via de taakplanner van de server.
// Gebruik: npm run backup [doelmap]
const fs = require('node:fs');
const path = require('node:path');
const { maakConfig } = require('../server/config');
const { openDatabase } = require('../server/db');

const config = maakConfig();
const doelmap = path.resolve(process.argv[2] || path.join(config.dataMap, 'backups'));
fs.mkdirSync(doelmap, { recursive: true, mode: 0o700 });
const bestand = path.join(doelmap, `werkplek-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.db`);
const db = openDatabase(config.dataMap);
db.exec(`VACUUM INTO '${bestand.replace(/'/g, "''")}'`);
db.close();
console.log(`Back-up gemaakt: ${bestand}`);
console.log('Bewaar het sleutelbestand (sleutel.key) apart van deze back-up.');
