'use strict';
// Live meekijken: elke open werkplek houdt één verbinding open (server-sent events).
// Er gaan alleen seintjes over de lijn ("er is iets gewijzigd"), nooit de inhoud van een dossier.
// De werkplek haalt de inhoud daarna zelf op, zodat de toegangscontrole altijd geldt.

function maakLive() {
  const verbindingen = new Map(); // id -> { res, gebruiker, dossierId }
  let teller = 0;

  function schrijf(v, gebeurtenis) {
    v.res.write(`data: ${JSON.stringify(gebeurtenis)}\n\n`);
  }

  function aanwezigheid() {
    const online = new Map();
    for (const v of verbindingen.values()) online.set(v.gebruiker.id, v.gebruiker.naam);
    const lijst = [...online].map(([id, naam]) => ({ id, naam }));
    for (const v of verbindingen.values()) {
      const kijkers = new Set();
      if (v.dossierId) {
        for (const a of verbindingen.values()) {
          if (a !== v && a.dossierId === v.dossierId && a.gebruiker.id !== v.gebruiker.id) kijkers.add(a.gebruiker.naam);
        }
      }
      schrijf(v, { type: 'aanwezig', online: lijst, kijkers: [...kijkers] });
    }
  }

  return {
    verbind(res, gebruiker) {
      const id = ++teller;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 3000\n\n');
      verbindingen.set(id, { res, gebruiker, dossierId: null });
      res.on('close', () => { verbindingen.delete(id); aanwezigheid(); });
      aanwezigheid();
      return id;
    },
    // Welk dossier heeft deze gebruiker open? Collega's in hetzelfde dossier zien elkaar.
    kijktNaar(gebruikerId, dossierId) {
      for (const v of verbindingen.values()) if (v.gebruiker.id === gebruikerId) v.dossierId = dossierId || null;
      aanwezigheid();
    },
    // maak(gebruiker) geeft per ontvanger de gebeurtenis terug, of null als die niets mag weten.
    stuur(maak) {
      for (const v of verbindingen.values()) {
        const gebeurtenis = typeof maak === 'function' ? maak(v.gebruiker) : maak;
        if (gebeurtenis) schrijf(v, gebeurtenis);
      }
    },
    verbreek(gebruikerId) {
      for (const v of verbindingen.values()) if (v.gebruiker.id === gebruikerId) v.res.end();
    },
    hartslag() {
      for (const v of verbindingen.values()) v.res.write(': hartslag\n\n');
    },
    online() {
      return new Set([...verbindingen.values()].map((v) => v.gebruiker.id)).size;
    },
    sluit() {
      for (const v of verbindingen.values()) v.res.end();
      verbindingen.clear();
    },
  };
}

module.exports = { maakLive };
