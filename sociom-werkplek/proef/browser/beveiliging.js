'use strict';
// PROEFVERSIE: dit vervangt server/beveiliging.js en biedt GEEN echte beveiliging.
// In de proefversie draait alles in de browser van één persoon, met verzonnen gegevens. Wachtwoorden
// worden hier niet veilig bewaard en velden worden niet echt versleuteld. Gebruik dit nooit op een server.

function kenmerk(tekst) {
  // Eenvoudige vingerafdruk (geen cryptografie), genoeg om in de proefversie sessies en wachtwoorden te vergelijken.
  let a = 0x811c9dc5; let b = 0x1b873593;
  const s = String(tekst);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b + c, 0x85ebca6b) >>> 0;
    b = ((b << 13) | (b >>> 19)) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0') + s.length.toString(16);
}

function willekeurigeBytes(aantal) {
  const bytes = new Uint8Array(aantal);
  crypto.getRandomValues(bytes);
  return bytes;
}

const willekeurig = (bytes = 32) => Array.from(willekeurigeBytes(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = (tekst) => kenmerk(tekst);
const hashWachtwoord = async (wachtwoord) => `proef$${kenmerk(wachtwoord)}`;
const controleerWachtwoord = async (wachtwoord, opgeslagen) => opgeslagen === `proef$${kenmerk(wachtwoord)}`;

function tijdelijkWachtwoord() {
  const tekens = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const blok = () => Array.from(willekeurigeBytes(5), (b) => tekens[b % tekens.length]).join('');
  return `${blok()}-${blok()}-${blok()}`;
}

// Op de server staat hier AES-256-GCM. In de proefversie alleen een markering, zodat zichtbaar blijft welke velden het zijn.
function maakKluis() {
  return {
    versleutel(tekst) { return tekst === null || tekst === undefined || tekst === '' ? '' : `proef:${tekst}`; },
    ontsleutel(waarde) { return waarde ? String(waarde).replace(/^proef:/, '') : ''; },
  };
}

module.exports = { hashWachtwoord, controleerWachtwoord, willekeurig, sha256, tijdelijkWachtwoord, maakKluis };
