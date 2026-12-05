'use strict';
// Van verzoek naar handeling: zoekt de juiste handeling, controleert de sessie en voert haar uit.
// De webserver gebruikt dit, en de proefversie in de browser ook, zodat beide precies dezelfde regels volgen.

async function handelAf(api, v) {
  // v: { methode, url, ip, token, csrf, leesBody, zetSessie, req, res }
  const { Fout } = api;
  let gevonden = null;
  let padBestaat = false;
  for (const kandidaat of api.routes) {
    const m = kandidaat.patroon.exec(v.url.pathname);
    if (!m) continue;
    padBestaat = true;
    if (kandidaat.methode === v.methode) { gevonden = { ...kandidaat, params: m.groups || {} }; break; }
  }
  if (!gevonden) throw new Fout(padBestaat ? 405 : 404, 'Onbekende handeling.');

  const wijzigt = v.methode !== 'GET';
  const ctx = {
    req: v.req, res: v.res, url: v.url, ip: v.ip, params: gevonden.params,
    gebruiker: null, sessie: null, body: {}, zetSessie: v.zetSessie,
  };
  if (!gevonden.open) {
    const sessie = api.leesSessie(v.token);
    if (!sessie) throw new Fout(401, 'Je bent niet (meer) ingelogd.', 'sessie');
    // Een wijziging moet het sessiekenmerk meesturen; een andere website kent dat niet.
    if (wijzigt && v.csrf !== sessie.csrf) throw new Fout(403, 'Ongeldig sessiekenmerk. Laad de pagina opnieuw.');
    if (sessie.gebruiker.moet_wijzigen && !gevonden.ookBijWijzigen) throw new Fout(403, 'Kies eerst een eigen wachtwoord.', 'wachtwoord');
    ctx.sessie = sessie;
    ctx.gebruiker = sessie.gebruiker;
  }
  if (wijzigt) ctx.body = await v.leesBody();
  const uitkomst = await gevonden.handler(ctx);
  return { uitkomst, stroom: !!gevonden.stroom };
}

module.exports = { handelAf };
