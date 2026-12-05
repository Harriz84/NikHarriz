'use strict';
// Alle instellingen op één plek. Aanpassen kan via omgevingsvariabelen (zie README).
const path = require('node:path');

function maakConfig(overschrijf = {}) {
  const env = process.env;
  return {
    poort: Number(env.SOCIOM_POORT ?? 8443),
    host: env.SOCIOM_HOST || '0.0.0.0',
    dataMap: env.SOCIOM_DATA || path.join(__dirname, '..', 'data'),
    tlsCert: env.SOCIOM_TLS_CERT || '',
    tlsSleutel: env.SOCIOM_TLS_SLEUTEL || '',
    // Alleen apparaten in deze netwerken krijgen antwoord. Standaard: uitsluitend interne (private) adressen.
    netwerken: (env.SOCIOM_NETWERKEN || '127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,::1/128,fc00::/7')
      .split(',').map((s) => s.trim()).filter(Boolean),
    maxGebruikers: 200,
    sessieInactiefMin: Number(env.SOCIOM_SESSIE_MIN ?? 30),
    sessieMaxUur: 12,
    minWachtwoord: 12,
    maxMislukt: 5,
    blokkadeMin: 15,
    // Aantallen kleiner dan dit getal worden in rapportages niet getoond (herleidbaarheid).
    kleinGetal: 5,
    ...overschrijf,
  };
}

module.exports = { maakConfig };
