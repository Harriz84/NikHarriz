'use strict';
// Wachtwoorden (scrypt), versleuteling van gevoelige velden (AES-256-GCM) en de netwerkcontrole.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

async function hashWachtwoord(wachtwoord) {
  const zout = crypto.randomBytes(16);
  const hash = await scrypt(wachtwoord, zout, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${zout.toString('base64')}$${hash.toString('base64')}`;
}

async function controleerWachtwoord(wachtwoord, opgeslagen) {
  const [soort, n, zout, hash] = String(opgeslagen).split('$');
  if (soort !== 'scrypt' || !hash) return false;
  const verwacht = Buffer.from(hash, 'base64');
  const gekregen = await scrypt(wachtwoord, Buffer.from(zout, 'base64'), verwacht.length, { ...SCRYPT, N: Number(n) });
  return crypto.timingSafeEqual(verwacht, gekregen);
}

const willekeurig = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha256 = (tekst) => crypto.createHash('sha256').update(tekst).digest('hex');

// Een leesbaar tijdelijk wachtwoord, bv. voor een nieuw account of een reset.
function tijdelijkWachtwoord() {
  const tekens = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const blok = () => Array.from(crypto.randomBytes(5), (b) => tekens[b % tekens.length]).join('');
  return `${blok()}-${blok()}-${blok()}`;
}

// De sleutel staat los van de database. Wie alleen het databasebestand of een back-up
// in handen krijgt, kan namen, verslagen en afspraken niet lezen.
function laadSleutel(dataMap) {
  if (process.env.SOCIOM_SLEUTEL) {
    const sleutel = Buffer.from(process.env.SOCIOM_SLEUTEL, 'hex');
    if (sleutel.length !== 32) throw new Error('SOCIOM_SLEUTEL moet 64 hexadecimale tekens zijn.');
    return sleutel;
  }
  const bestand = path.join(dataMap, 'sleutel.key');
  if (!fs.existsSync(bestand)) {
    fs.writeFileSync(bestand, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  const sleutel = Buffer.from(fs.readFileSync(bestand, 'utf8').trim(), 'hex');
  if (sleutel.length !== 32) throw new Error(`Sleutelbestand ${bestand} is ongeldig.`);
  return sleutel;
}

function maakKluis(sleutel) {
  return {
    versleutel(tekst) {
      if (tekst === null || tekst === undefined || tekst === '') return '';
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', sleutel, iv);
      const data = Buffer.concat([c.update(String(tekst), 'utf8'), c.final()]);
      return 'v1:' + Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
    },
    ontsleutel(waarde) {
      if (!waarde) return '';
      if (!waarde.startsWith('v1:')) throw new Error('Onbekend versleutelingsformaat.');
      const ruw = Buffer.from(waarde.slice(3), 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', sleutel, ruw.subarray(0, 12));
      d.setAuthTag(ruw.subarray(12, 28));
      return Buffer.concat([d.update(ruw.subarray(28)), d.final()]).toString('utf8');
    },
  };
}

// ---- Netwerkcontrole: alleen adressen binnen de toegestane (interne) netwerken ----
function ipNaarGetal(ip) {
  if (net.isIPv4(ip)) {
    return { bits: 32, waarde: ip.split('.').reduce((a, o) => (a << 8n) + BigInt(o), 0n) };
  }
  if (net.isIPv6(ip)) {
    const [kop, staart = ''] = ip.split('%')[0].split('::');
    const k = kop ? kop.split(':') : [];
    const s = ip.includes('::') ? (staart ? staart.split(':') : []) : [];
    const delen = ip.includes('::') ? [...k, ...Array(8 - k.length - s.length).fill('0'), ...s] : k;
    return { bits: 128, waarde: delen.reduce((a, d) => (a << 16n) + BigInt(parseInt(d || '0', 16)), 0n) };
  }
  return null;
}

function maakNetwerkfilter(netwerken) {
  const regels = netwerken.map((regel) => {
    const [adres, lengte] = regel.split('/');
    const ip = ipNaarGetal(adres);
    if (!ip) throw new Error(`Ongeldig netwerk in SOCIOM_NETWERKEN: ${regel}`);
    const prefix = lengte === undefined ? ip.bits : Number(lengte);
    return { bits: ip.bits, waarde: ip.waarde >> BigInt(ip.bits - prefix), schuif: BigInt(ip.bits - prefix) };
  });
  return function toegestaan(adres) {
    let ip = String(adres || '');
    if (ip.startsWith('::ffff:') && net.isIPv4(ip.slice(7))) ip = ip.slice(7);
    const g = ipNaarGetal(ip);
    if (!g) return false;
    return regels.some((r) => r.bits === g.bits && g.waarde >> r.schuif === r.waarde);
  };
}

module.exports = {
  hashWachtwoord, controleerWachtwoord, willekeurig, sha256, tijdelijkWachtwoord,
  laadSleutel, maakKluis, maakNetwerkfilter,
};
