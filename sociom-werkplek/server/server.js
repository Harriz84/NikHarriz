'use strict';
// De webserver van de werkplek. Geen externe pakketten: alles draait op wat Node.js zelf meelevert,
// zodat de server zonder internetverbinding geïnstalleerd en gecontroleerd kan worden.
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { maakConfig } = require('./config');
const { openDatabase } = require('./db');
const bev = require('./beveiliging');
const { maakLive } = require('./live');
const { maakApi, Fout } = require('./api');

const PUBLIEK = path.join(__dirname, '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};
const MAX_INVOER = 1024 * 1024;

function leesInvoer(req) {
  return new Promise((klaar, mis) => {
    const delen = [];
    let grootte = 0;
    req.on('data', (deel) => {
      grootte += deel.length;
      if (grootte > MAX_INVOER) { mis(new Fout(413, 'De invoer is te groot.')); req.destroy(); return; }
      delen.push(deel);
    });
    req.on('end', () => {
      if (!delen.length) return klaar({});
      try {
        const waarde = JSON.parse(Buffer.concat(delen).toString('utf8'));
        klaar(waarde && typeof waarde === 'object' && !Array.isArray(waarde) ? waarde : {});
      } catch { mis(new Fout(400, 'De invoer is niet leesbaar.')); }
    });
    req.on('error', mis);
  });
}

function leesCookie(req, naam) {
  for (const deel of String(req.headers.cookie || '').split(';')) {
    const [k, ...v] = deel.trim().split('=');
    if (k === naam) return v.join('=');
  }
  return '';
}

async function start(overschrijf = {}) {
  const config = maakConfig(overschrijf);
  const db = openDatabase(config.dataMap);
  const kluis = bev.maakKluis(bev.laadSleutel(config.dataMap));
  const live = maakLive();
  const api = maakApi({ db, kluis, live, config });
  const toegestaan = bev.maakNetwerkfilter(config.netwerken);
  const metTls = !!(config.tlsCert && config.tlsSleutel);

  function koppen(res) {
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (metTls) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }

  function json(res, status, waarde) {
    const tekst = JSON.stringify(waarde);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(tekst);
  }

  function statisch(req, res, pad) {
    const relatief = pad === '/' ? 'index.html' : decodeURIComponent(pad).replace(/^\/+/, '');
    const bestand = path.resolve(PUBLIEK, relatief);
    if (!bestand.startsWith(PUBLIEK + path.sep) || !fs.existsSync(bestand) || !fs.statSync(bestand).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Niet gevonden');
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(bestand)] || 'application/octet-stream',
      'Cache-Control': bestand.includes(`${path.sep}fonts${path.sep}`) ? 'private, max-age=604800' : 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(bestand).pipe(res);
  }

  async function verwerk(req, res) {
    koppen(res);
    const ip = req.socket.remoteAddress || '';
    if (!toegestaan(ip)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Geen toegang: dit apparaat zit niet in het interne netwerk.');
    }
    let url;
    try { url = new URL(req.url, 'http://werkplek'); } catch {
      res.writeHead(400); return res.end();
    }
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      return statisch(req, res, url.pathname);
    }

    try {
      let gevonden = null;
      let padBestaat = false;
      for (const kandidaat of api.routes) {
        const m = kandidaat.patroon.exec(url.pathname);
        if (!m) continue;
        padBestaat = true;
        if (kandidaat.methode === req.method) { gevonden = { ...kandidaat, params: m.groups || {} }; break; }
      }
      if (!gevonden) throw new Fout(padBestaat ? 405 : 404, 'Onbekende handeling.');

      const wijzigt = req.method !== 'GET';
      // Een wijziging moet aantoonbaar van de werkplek zelf komen: zelfde herkomst én het sessiekenmerk.
      if (wijzigt) {
        const herkomst = req.headers.origin;
        if (herkomst && new URL(herkomst).host !== req.headers.host) throw new Fout(403, 'Verzoek van een andere herkomst geweigerd.');
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new Fout(415, 'Alleen JSON wordt geaccepteerd.');
      }
      const ctx = {
        req, res, url, ip, params: gevonden.params, gebruiker: null, sessie: null, body: {},
        zetSessie(token) {
          const delen = [`sw=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict'];
          if (metTls) delen.push('Secure');
          if (!token) delen.push('Max-Age=0');
          res.setHeader('Set-Cookie', delen.join('; '));
        },
      };
      if (!gevonden.open) {
        const sessie = api.leesSessie(leesCookie(req, 'sw'));
        if (!sessie) throw new Fout(401, 'Je bent niet (meer) ingelogd.', 'sessie');
        if (wijzigt && req.headers['x-csrf'] !== sessie.csrf) throw new Fout(403, 'Ongeldig sessiekenmerk. Laad de pagina opnieuw.');
        if (sessie.gebruiker.moet_wijzigen && !gevonden.ookBijWijzigen) throw new Fout(403, 'Kies eerst een eigen wachtwoord.', 'wachtwoord');
        ctx.sessie = sessie;
        ctx.gebruiker = sessie.gebruiker;
      }
      if (wijzigt) ctx.body = await leesInvoer(req);

      const uitkomst = await gevonden.handler(ctx);
      if (gevonden.stroom) return undefined;
      if (uitkomst && uitkomst.inhoud !== undefined && uitkomst.type) {
        res.writeHead(200, {
          'Content-Type': uitkomst.type, 'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="${uitkomst.bestand}"`,
        });
        return res.end(uitkomst.inhoud);
      }
      return json(res, 200, uitkomst ?? { ok: true });
    } catch (fout) {
      if (res.headersSent) return res.end();
      if (fout instanceof Fout) return json(res, fout.status, { fout: fout.message, code: fout.code });
      console.error(new Date().toISOString(), 'Onverwachte fout bij', req.method, url.pathname, fout);
      return json(res, 500, { fout: 'Er ging iets mis op de server. Probeer het opnieuw of meld het bij de beheerder.' });
    }
  }

  const server = metTls
    ? https.createServer({ cert: fs.readFileSync(config.tlsCert), key: fs.readFileSync(config.tlsSleutel), minVersion: 'TLSv1.2' }, verwerk)
    : http.createServer(verwerk);
  server.headersTimeout = 15000;
  server.requestTimeout = 30000;
  const hartslag = setInterval(() => live.hartslag(), 25000);
  hartslag.unref();

  const eerste = await api.eersteStart();
  await new Promise((klaar, mis) => { server.once('error', mis); server.listen(config.poort, config.host, klaar); });
  const poort = server.address().port;

  return {
    config, db, kluis, poort, eerste, metTls,
    url: `${metTls ? 'https' : 'http'}://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${poort}`,
    async sluit() {
      clearInterval(hartslag);
      live.sluit();
      server.closeAllConnections?.();
      await new Promise((klaar) => server.close(klaar));
      db.close();
    },
  };
}

if (require.main === module) {
  start().then((s) => {
    console.log(`Sociom Werkplek draait op ${s.url}`);
    console.log(`Gegevens: ${s.config.dataMap}`);
    console.log(`Toegestane netwerken: ${s.config.netwerken.join(', ')}`);
    if (!s.metTls) console.log('LET OP: geen TLS-certificaat ingesteld. Gebruik dit alleen om te testen; zie README voor versleutelde verbindingen.');
    if (s.eerste) {
      console.log('\nEerste start. Log in met:');
      console.log(`  gebruikersnaam: ${s.eerste.gebruikersnaam}`);
      console.log(`  tijdelijk wachtwoord: ${s.eerste.wachtwoord}`);
      console.log('Dit wachtwoord wordt maar één keer getoond. Je kiest bij het inloggen direct een eigen wachtwoord.\n');
    }
    const stop = () => s.sluit().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }).catch((fout) => { console.error('Starten mislukt:', fout.message); process.exit(1); });
}

module.exports = { start };
