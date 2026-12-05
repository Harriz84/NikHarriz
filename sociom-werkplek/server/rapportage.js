'use strict';
// Verantwoording: van registratie naar geaggregeerde cijfers per hoofdactiviteit.
// Uitgangspunt: tellen en vertellen, en nooit gegevens die naar een persoon wijzen.

const OVERLEG = ['netwerkoverleg', 'casusoverleg'];

// De bouwstenen waaruit een verantwoordingsthema kan bestaan. Welke bouwstenen bij welk
// thema horen, staat in de inrichting van de opdracht (tabel themas).
const INDICATOREN = {
  bereik: 'Unieke inwoners en deelnames, naar kern en doelgroep',
  wachttijd: 'Wachttijd van aanmelding tot eerste contact',
  spreiding: 'Spreiding van aanwezigheid over de kernen',
  ervaring_inwoner: 'Ervaring van inwoners',
  ervaring_partner: 'Ervaring van samenwerkingspartners',
  verwijzingen: 'Verwijzingen van en naar partners',
  netwerk: 'Deelname aan netwerken en casusoverleg',
  signalen: 'Signalen: trends en knelpunten',
  vragen: 'Vragen van inwoners: onderwerp en complexiteit',
  resultaat: 'Resultaat bij afsluiten: doel bereikt en hoe verder',
  output: 'Activiteiten: aantal en aard',
};
const RESULTAAT_LABEL = { bereikt: 'Doel bereikt', deels: 'Doel deels bereikt', niet: 'Doel niet bereikt' };
const VERVOLG_LABEL = { zelf: 'Kan zelf verder', netwerk: 'Verder met eigen netwerk', hulp: 'Verder met andere hulp', onbekend: 'Onbekend' };

// Kleine aantallen (1 t/m kleinGetal-1) worden niet getoond. Blijft er dan precies één cel
// verborgen, dan is die terug te rekenen uit het totaal; daarom verbergen we in dat geval
// ook de kleinste overige cel.
function onderdruk(rijen, kleinGetal) {
  const uit = rijen.map((r) => ({ ...r, klein: r.n > 0 && r.n < kleinGetal }));
  const verborgen = uit.filter((r) => r.klein);
  if (verborgen.length === 1) {
    const rest = uit.filter((r) => !r.klein && r.n > 0).sort((a, b) => a.n - b.n);
    if (rest.length) rest[0].klein = true;
  }
  return uit.map((r) => (r.klein ? { naam: r.naam, n: null, klein: true } : { naam: r.naam, n: r.n, klein: false }));
}

const getal = (n, kleinGetal) => (n > 0 && n < kleinGetal ? { n: null, klein: true } : { n, klein: false });

function mediaan(waarden) {
  if (!waarden.length) return null;
  const s = [...waarden].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function bereken(db, { van, tot, periode = '', kleinGetal = 5 }) {
  const alle = (sql, ...p) => db.prepare(sql).all(...p);
  const een = (sql, ...p) => db.prepare(sql).get(...p);
  const overleg = OVERLEG.map((s) => `'${s}'`).join(',');
  const leeg = (naam) => naam || 'Onbekend';

  const activiteiten = alle('SELECT * FROM hoofdactiviteiten WHERE actief = 1 ORDER BY volgorde, id');
  return activiteiten.map((h) => {
    const id = h.id;

    // Bereik
    const uniek = een(
      `SELECT COUNT(DISTINCT d.id) n FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       WHERE d.soort = 'individueel' AND d.hoofdactiviteit_id = ? AND c.datum BETWEEN ? AND ?`, id, van, tot).n;
    const uniekPer = (veld) => onderdruk(alle(
      `SELECT d.${veld} naam, COUNT(DISTINCT d.id) n FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       WHERE d.soort = 'individueel' AND d.hoofdactiviteit_id = ? AND c.datum BETWEEN ? AND ?
       GROUP BY d.${veld} ORDER BY n DESC, naam`, id, van, tot).map((r) => ({ naam: leeg(r.naam), n: r.n })), kleinGetal);
    const perDienst = onderdruk(alle(
      `SELECT COALESCE(s.naam, 'Onbekend') naam, COUNT(DISTINCT d.id) n FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       LEFT JOIN diensten s ON s.id = d.dienst_id
       WHERE d.soort = 'individueel' AND d.hoofdactiviteit_id = ? AND c.datum BETWEEN ? AND ?
       GROUP BY 1 ORDER BY n DESC, naam`, id, van, tot), kleinGetal);
    const collectief = een(
      `SELECT COUNT(*) momenten, COALESCE(SUM(c.deelnemers), 0) deelnames FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       WHERE d.soort = 'collectief' AND c.soort NOT IN (${overleg}) AND d.hoofdactiviteit_id = ? AND c.datum BETWEEN ? AND ?`, id, van, tot);

    // Toegankelijkheid
    const wachtdagen = alle(
      `SELECT CAST(julianday(e.eerste) - julianday(d.aangemeld_op) AS INTEGER) dagen
       FROM dossiers d JOIN (SELECT dossier_id, MIN(datum) eerste FROM contacten GROUP BY dossier_id) e ON e.dossier_id = d.id
       WHERE d.soort = 'individueel' AND d.hoofdactiviteit_id = ? AND e.eerste BETWEEN ? AND ?`, id, van, tot)
      .map((r) => Math.max(0, r.dagen));
    const wachtend = een(
      `SELECT COUNT(*) n FROM dossiers d WHERE d.soort = 'individueel' AND d.hoofdactiviteit_id = ? AND d.status = 'aangemeld'
       AND d.aangemeld_op <= ? AND NOT EXISTS (SELECT 1 FROM contacten c WHERE c.dossier_id = d.id)`, id, tot).n;
    const spreiding = alle(
      `SELECT COALESCE(NULLIF(c.kern, ''), d.kern) naam, COUNT(*) momenten, COALESCE(SUM(c.deelnemers), 0) deelnames
       FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       WHERE d.soort = 'collectief' AND c.soort NOT IN (${overleg}) AND d.hoofdactiviteit_id = ? AND c.datum BETWEEN ? AND ?
       GROUP BY 1 ORDER BY momenten DESC, naam`, id, van, tot).map((r) => ({ ...r, naam: leeg(r.naam) }));

    // Kwaliteit
    const ervaring = (soort) => {
      const r = een(
        `SELECT COUNT(*) n, COUNT(score) metScore, AVG(score) gem FROM ervaringen
         WHERE soort = ? AND hoofdactiviteit_id = ? AND datum BETWEEN ? AND ?`, soort, id, van, tot);
      const citaten = alle(
        `SELECT tekst FROM ervaringen WHERE soort = ? AND hoofdactiviteit_id = ? AND datum BETWEEN ? AND ? AND tekst <> ''
         ORDER BY datum DESC LIMIT 5`, soort, id, van, tot).map((c) => c.tekst);
      const genoeg = r.metScore >= kleinGetal;
      return { n: r.n, gemiddelde: genoeg ? Math.round(r.gem * 10) / 10 : null, teWeinig: r.metScore > 0 && !genoeg, citaten };
    };

    // Samenwerking
    const verwijzingenIn = alle(
      `SELECT verwezen_door naam, COUNT(*) n FROM dossiers WHERE hoofdactiviteit_id = ? AND verwezen_door <> ''
       AND aangemeld_op BETWEEN ? AND ? GROUP BY verwezen_door ORDER BY n DESC, naam`, id, van, tot);
    const verwijzingenUit = alle(
      `SELECT c.doorverwezen_naar naam, COUNT(*) n FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       WHERE d.hoofdactiviteit_id = ? AND c.doorverwezen_naar <> '' AND c.datum BETWEEN ? AND ?
       GROUP BY c.doorverwezen_naar ORDER BY n DESC, naam`, id, van, tot);
    const overlegAantal = (soort) => een(
      `SELECT COUNT(*) n FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       WHERE d.hoofdactiviteit_id = ? AND c.soort = ? AND c.datum BETWEEN ? AND ?`, id, soort, van, tot).n;
    const som = (rijen) => rijen.reduce((a, r) => a + r.n, 0);

    // Signalering
    const signalen = alle(
      `SELECT datum, kern, aard, wat, actie, vraag FROM signalen WHERE hoofdactiviteit_id = ? AND datum BETWEEN ? AND ?
       ORDER BY datum DESC`, id, van, tot);
    const perAard = alle(
      `SELECT aard naam, COUNT(*) n FROM signalen WHERE hoofdactiviteit_id = ? AND datum BETWEEN ? AND ?
       GROUP BY aard ORDER BY n DESC, naam`, id, van, tot).map((r) => ({ naam: leeg(r.naam), n: r.n }));

    // Vragen: waar gaan nieuwe aanmeldingen over, en hoe vaak speelt er meer tegelijk?
    const nieuweVragen = alle(
      `SELECT onderwerpen, meervoudig FROM dossiers WHERE soort = 'individueel' AND hoofdactiviteit_id = ? AND aangemeld_op BETWEEN ? AND ?`, id, van, tot);
    const perOnderwerp = new Map();
    for (const v of nieuweVragen) for (const o of JSON.parse(v.onderwerpen || '[]')) perOnderwerp.set(o, (perOnderwerp.get(o) || 0) + 1);
    const metOnderwerp = nieuweVragen.filter((v) => v.onderwerpen && v.onderwerpen !== '[]').length;
    const meervoudig = nieuweVragen.filter((v) => v.meervoudig).length;

    // Resultaat: wat leverde de ondersteuning op bij de dossiers die in deze periode zijn afgesloten?
    const afgeslotenRijen = alle(
      `SELECT resultaat, vervolg, afsluitreden FROM dossiers WHERE soort = 'individueel' AND hoofdactiviteit_id = ? AND afgesloten_op BETWEEN ? AND ?`, id, van, tot);
    const verdeel = (veld, labels) => {
      const telling = new Map();
      for (const r of afgeslotenRijen) if (r[veld]) telling.set(r[veld], (telling.get(r[veld]) || 0) + 1);
      const volgorde = labels ? Object.keys(labels) : [...telling.keys()].sort((a, b) => telling.get(b) - telling.get(a) || a.localeCompare(b));
      return onderdruk(volgorde.filter((k) => telling.has(k)).map((k) => ({ naam: labels ? labels[k] : k, n: telling.get(k) })), kleinGetal);
    };
    const metResultaat = afgeslotenRijen.filter((r) => r.resultaat).length;
    const bereikt = afgeslotenRijen.filter((r) => r.resultaat === 'bereikt' || r.resultaat === 'deels').length;

    // Output
    const perSoort = alle(
      `SELECT c.soort naam, COUNT(*) n FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       WHERE d.hoofdactiviteit_id = ? AND c.datum BETWEEN ? AND ? GROUP BY c.soort ORDER BY n DESC`, id, van, tot);
    const contactenPerDienst = alle(
      `SELECT COALESCE(s.naam, 'Onbekend') naam, COUNT(*) n FROM contacten c JOIN dossiers d ON d.id = c.dossier_id
       LEFT JOIN diensten s ON s.id = d.dienst_id
       WHERE d.hoofdactiviteit_id = ? AND c.datum BETWEEN ? AND ? GROUP BY 1 ORDER BY n DESC, naam`, id, van, tot);
    const tel = (sql) => een(sql, id, van, tot).n;
    const afspraken = een(
      `SELECT COUNT(*) gemaakt, COALESCE(SUM(a.status = 'nagekomen'), 0) nagekomen FROM afspraken a JOIN dossiers d ON d.id = a.dossier_id
       WHERE d.hoofdactiviteit_id = ? AND substr(a.aangemaakt, 1, 10) BETWEEN ? AND ?`, id, van, tot);

    const voortgang = periode
      ? een('SELECT prioriteit, ontwikkelingen, besteding, verschuiving, bijgewerkt FROM voortgang WHERE hoofdactiviteit_id = ? AND periode = ?', id, periode)
      : null;

    return {
      id, naam: h.naam, doel: h.doel, prioriteit: h.prioriteit, budget: h.budget,
      voortgang: voortgang || { prioriteit: '', ontwikkelingen: '', besteding: null, verschuiving: '' },
      bereik: {
        uniek: getal(uniek, kleinGetal),
        perKern: uniekPer('kern'),
        perDoelgroep: uniekPer('doelgroep'),
        perDienst,
        deelnames: collectief.deelnames,
      },
      wachttijd: {
        gestart: wachtdagen.length,
        gemiddelde: wachtdagen.length >= kleinGetal ? Math.round(wachtdagen.reduce((a, b) => a + b, 0) / wachtdagen.length * 10) / 10 : null,
        mediaan: wachtdagen.length >= kleinGetal ? mediaan(wachtdagen) : null,
        teWeinig: wachtdagen.length > 0 && wachtdagen.length < kleinGetal,
        wachtend,
      },
      spreiding: { momenten: collectief.momenten, perKern: spreiding },
      ervaring_inwoner: ervaring('inwoner'),
      ervaring_partner: ervaring('partner'),
      verwijzingen: {
        inTotaal: getal(som(verwijzingenIn), kleinGetal), in: onderdruk(verwijzingenIn, kleinGetal),
        uitTotaal: getal(som(verwijzingenUit), kleinGetal), uit: onderdruk(verwijzingenUit, kleinGetal),
      },
      netwerk: { netwerkoverleg: overlegAantal('netwerkoverleg'), casusoverleg: overlegAantal('casusoverleg') },
      signalen: { aantal: signalen.length, perAard, items: signalen },
      vragen: {
        nieuw: getal(nieuweVragen.length, kleinGetal),
        metOnderwerp,
        perOnderwerp: onderdruk([...perOnderwerp].map(([naam, n]) => ({ naam, n })).sort((a, b) => b.n - a.n || a.naam.localeCompare(b.naam)), kleinGetal),
        meervoudig: getal(meervoudig, kleinGetal),
        meervoudigPct: nieuweVragen.length >= kleinGetal && !(meervoudig > 0 && meervoudig < kleinGetal) ? Math.round(meervoudig / nieuweVragen.length * 100) : null,
      },
      resultaat: {
        afgesloten: getal(afgeslotenRijen.length, kleinGetal),
        metResultaat,
        perResultaat: verdeel('resultaat', RESULTAAT_LABEL),
        perVervolg: verdeel('vervolg', VERVOLG_LABEL),
        perReden: verdeel('afsluitreden', null),
        bereiktPct: metResultaat >= kleinGetal && !(bereikt > 0 && bereikt < kleinGetal) && !(metResultaat - bereikt > 0 && metResultaat - bereikt < kleinGetal)
          ? Math.round(bereikt / metResultaat * 100) : null,
      },
      output: {
        perSoort,
        perDienst: contactenPerDienst,
        contacten: som(perSoort),
        koppelingen: (perSoort.find((r) => r.naam === 'koppeling') || { n: 0 }).n,
        nieuw: getal(tel(`SELECT COUNT(*) n FROM dossiers WHERE soort = 'individueel' AND hoofdactiviteit_id = ? AND aangemeld_op BETWEEN ? AND ?`), kleinGetal),
        afgesloten: getal(tel(`SELECT COUNT(*) n FROM dossiers WHERE soort = 'individueel' AND hoofdactiviteit_id = ? AND afgesloten_op BETWEEN ? AND ?`), kleinGetal),
        afsprakenGemaakt: afspraken.gemaakt,
        afsprakenNagekomen: afspraken.nagekomen,
      },
    };
  });
}

// Zelfde cijfers als platte tabel, voor Excel.
function naarCsv(rapport, { van, tot, kleinGetal = 5 }) {
  const regels = [['Hoofdactiviteit', 'Onderdeel', 'Indicator', 'Uitsplitsing', 'Waarde']];
  const w = (g) => (g.klein ? `<${kleinGetal}` : g.n);
  for (const h of rapport) {
    const rij = (onderdeel, indicator, uitsplitsing, waarde) =>
      regels.push([h.naam, onderdeel, indicator, uitsplitsing, waarde === null || waarde === undefined ? '' : waarde]);
    rij('Bereik', 'Unieke inwoners', 'Totaal', w(h.bereik.uniek));
    h.bereik.perKern.forEach((r) => rij('Bereik', 'Unieke inwoners', `Kern: ${r.naam}`, w(r)));
    h.bereik.perDoelgroep.forEach((r) => rij('Bereik', 'Unieke inwoners', `Doelgroep: ${r.naam}`, w(r)));
    h.bereik.perDienst.forEach((r) => rij('Bereik', 'Unieke inwoners', `Dienst: ${r.naam}`, w(r)));
    rij('Bereik', 'Deelnames collectief', 'Totaal', h.bereik.deelnames);
    rij('Wachttijd', 'Gestart na aanmelding', 'Aantal', h.wachttijd.gestart);
    rij('Wachttijd', 'Gemiddelde wachttijd (dagen)', '', h.wachttijd.gemiddelde);
    rij('Wachttijd', 'Mediane wachttijd (dagen)', '', h.wachttijd.mediaan);
    rij('Wachttijd', 'Wacht nog op eerste contact', 'Aantal', h.wachttijd.wachtend);
    h.spreiding.perKern.forEach((r) => {
      rij('Spreiding', 'Momenten aanwezig', `Kern: ${r.naam}`, r.momenten);
      rij('Spreiding', 'Deelnames', `Kern: ${r.naam}`, r.deelnames);
    });
    rij('Ervaring', 'Inwoners: gemiddelde score (1-5)', `n=${h.ervaring_inwoner.n}`, h.ervaring_inwoner.gemiddelde);
    rij('Ervaring', 'Partners: gemiddelde score (1-5)', `n=${h.ervaring_partner.n}`, h.ervaring_partner.gemiddelde);
    rij('Samenwerking', 'Verwijzingen van partners', 'Totaal', w(h.verwijzingen.inTotaal));
    h.verwijzingen.in.forEach((r) => rij('Samenwerking', 'Verwijzingen van partners', r.naam, w(r)));
    rij('Samenwerking', 'Verwijzingen naar partners', 'Totaal', w(h.verwijzingen.uitTotaal));
    h.verwijzingen.uit.forEach((r) => rij('Samenwerking', 'Verwijzingen naar partners', r.naam, w(r)));
    rij('Samenwerking', 'Netwerkoverleg', 'Aantal', h.netwerk.netwerkoverleg);
    rij('Samenwerking', 'Casusoverleg', 'Aantal', h.netwerk.casusoverleg);
    rij('Signalering', 'Signalen', 'Totaal', h.signalen.aantal);
    h.signalen.perAard.forEach((r) => rij('Signalering', 'Signalen', `Aard: ${r.naam}`, r.n));
    rij('Vragen', 'Nieuwe aanmeldingen', 'Totaal', w(h.vragen.nieuw));
    h.vragen.perOnderwerp.forEach((r) => rij('Vragen', 'Onderwerp van de vraag', r.naam, w(r)));
    rij('Vragen', 'Meervoudige vragen', 'Aantal', w(h.vragen.meervoudig));
    rij('Vragen', 'Meervoudige vragen', 'Percentage', h.vragen.meervoudigPct);
    rij('Resultaat', 'Afgesloten', 'Totaal', w(h.resultaat.afgesloten));
    h.resultaat.perResultaat.forEach((r) => rij('Resultaat', 'Doel van de inwoner', r.naam, w(r)));
    rij('Resultaat', 'Doel geheel of deels bereikt', 'Percentage', h.resultaat.bereiktPct);
    h.resultaat.perVervolg.forEach((r) => rij('Resultaat', 'Hoe verder', r.naam, w(r)));
    h.resultaat.perReden.forEach((r) => rij('Resultaat', 'Reden van afsluiten', r.naam, w(r)));
    h.output.perSoort.forEach((r) => rij('Output', 'Contactmomenten en activiteiten', r.naam, r.n));
    h.output.perDienst.forEach((r) => rij('Output', 'Contactmomenten en activiteiten', `Dienst: ${r.naam}`, r.n));
    rij('Output', 'Koppelingen gemaakt', '', h.output.koppelingen);
    rij('Output', 'Nieuwe aanmeldingen', '', w(h.output.nieuw));
    rij('Output', 'Afgesloten', '', w(h.output.afgesloten));
    if (h.voortgang.besteding !== null && h.voortgang.besteding !== undefined) {
      rij('Besteding', 'Besteed (euro)', '', h.voortgang.besteding);
      rij('Besteding', 'Indicatief budget (euro)', '', h.budget);
    }
  }
  const cel = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`; // geen formules laten uitvoeren in Excel
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const kop = `Verantwoording ${van} t/m ${tot};Alleen geaggregeerde gegevens, geen persoonsgegevens`;
  return '﻿' + [kop, ...regels.map((r) => r.map(cel).join(';'))].join('\r\n') + '\r\n';
}

module.exports = { bereken, naarCsv, onderdruk, INDICATOREN, OVERLEG };
