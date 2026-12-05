'use strict';
// Bouwt de proefversie: de hele werkplek in één map die zonder server in een browser draait.
// De echte handelingen (api, rapportage, live) worden ongewijzigd meegenomen; alleen de database
// (sql.js in plaats van node:sqlite) en de beveiliging (zie browser/beveiliging.js) zijn vervangen.
//
// Gebruik: node proef/bouw.js <doelmap> <pad naar sql-asm.js van het pakket sql.js>
// De proefversie is om te laten zien en uit te proberen. Zet er nooit echte gegevens in.
const fs = require('node:fs');
const path = require('node:path');

const wortel = path.join(__dirname, '..');
const doel = path.resolve(process.argv[2] || path.join(__dirname, 'uit'));
const sqljs = path.resolve(process.argv[3] || path.join(wortel, 'node_modules', 'sql.js', 'dist', 'sql-asm.js'));
if (!fs.existsSync(sqljs)) {
  console.error(`sql.js niet gevonden op ${sqljs}.\nHaal het eenmalig op met: npm install --no-save sql.js`);
  process.exit(1);
}

// De onderdelen van de server die in de browser meedraaien.
const ONDERDELEN = {
  api: 'server/api.js', db: 'server/db.js', live: 'server/live.js', rapportage: 'server/rapportage.js',
  afhandeling: 'server/afhandeling.js', config: 'server/config.js', 'demo-vulling': 'scripts/demo-vulling.js',
  beveiliging: 'proef/browser/beveiliging.js', 'node:sqlite': 'proef/browser/sqlite.js',
};

const delen = Object.entries(ONDERDELEN).map(([naam, bestand]) =>
  `${JSON.stringify(naam)}: function (module, exports, require, __dirname, process) {\n${fs.readFileSync(path.join(wortel, bestand), 'utf8')}\n}`);
const server = `// Automatisch gemaakt door proef/bouw.js. Niet met de hand wijzigen.
(function () {
  'use strict';
  const bron = {\n${delen.join(',\n')}\n  };
  const ingebouwd = {
    'node:fs': { mkdirSync() {}, existsSync() { return false; } },
    'node:path': { join: (...d) => d.filter(Boolean).join('/'), resolve: (...d) => d.filter(Boolean).join('/') },
  };
  const geladen = {};
  function laad(naam) {
    if (ingebouwd[naam]) return ingebouwd[naam];
    const sleutel = naam.replace(/^(\\.\\.?\\/)+(server\\/|scripts\\/)?/, '').replace(/\\.js$/, '');
    if (!bron[sleutel]) throw new Error('Onderdeel ontbreekt in de proefversie: ' + naam);
    if (!geladen[sleutel]) {
      geladen[sleutel] = { exports: {} };
      bron[sleutel](geladen[sleutel], geladen[sleutel].exports, laad, '', { env: {} });
    }
    return geladen[sleutel].exports;
  }
  globalThis.SOCIOM_PROEF = true;
  globalThis.SociomServer = { laad: laad, voorbeeld: ${JSON.stringify(JSON.parse(fs.readFileSync(path.join(wortel, 'scripts', 'voorbeeld-opdracht.json'), 'utf8')))} };
})();
`;

fs.rmSync(doel, { recursive: true, force: true });
fs.cpSync(path.join(wortel, 'public'), doel, { recursive: true });
fs.writeFileSync(path.join(doel, 'proef-server.js'), server);
fs.copyFileSync(sqljs, path.join(doel, 'sql-asm.js'));
fs.copyFileSync(path.join(__dirname, 'browser', 'start.js'), path.join(doel, 'proef-start.js'));
fs.copyFileSync(path.join(__dirname, 'browser', 'proef.css'), path.join(doel, 'css', 'proef.css'));

// De startpagina: eerst de database en de handelingen klaarzetten, daarna pas het bureaublad laden.
let pagina = fs.readFileSync(path.join(doel, 'index.html'), 'utf8');
const vervang = (van, naar) => { if (!pagina.includes(van)) throw new Error(`index.html: "${van}" niet gevonden`); pagina = pagina.replace(van, naar); };
vervang('<title>Sociom Werkplek</title>', '<title>Sociom Werkplek (proefversie)</title>');
vervang('<link rel="stylesheet" href="css/werkplek.css">', '<link rel="stylesheet" href="css/werkplek.css">\n  <link rel="stylesheet" href="css/proef.css">');
vervang('<script type="module" src="js/bureaublad.js"></script>',
  '<script src="sql-asm.js"></script>\n  <script src="proef-server.js"></script>\n  <script type="module" src="proef-start.js"></script>');
vervang('<div id="inlog" hidden></div>', '<div id="proef-laden"><div class="inlog-kaart"><p class="proef-merk">sociom <span>werkplek</span></p><p id="proef-laden-tekst">De proefversie wordt klaargezet…</p></div></div>\n  <div id="inlog" hidden></div>');
fs.writeFileSync(path.join(doel, 'index.html'), pagina);

const bestanden = fs.readdirSync(doel, { recursive: true }).filter((b) => fs.statSync(path.join(doel, b)).isFile());
console.log(`Proefversie gebouwd in ${doel} (${bestanden.length} bestanden).`);
