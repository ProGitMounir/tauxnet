import test from 'node:test';
import assert from 'node:assert/strict';
import { calculer } from '../js/core.js';
import {
  KEY, KEY_ILLISIBLE, NOTE_MAX, RAPPEL_APRES,
  aSauvegarder, ajouter, changerNote, estimationDe, exporter, filtrer, gainDe, importer, lire, marquerSauvegarde, remettre, supprimer, totaliser,
} from '../js/historique.js';

const MAINTENANT = new Date(2026, 11, 21, 10, 42).getTime();
const JOUR = 24 * 60 * 60 * 1000;
const MOYENS = { depart: 'especes', arrivee: 'orange-money' };

function fauxStockage(contenu) {
  const valeurs = new Map(contenu === undefined ? [] : [[KEY, contenu]]);
  const storage = () => ({ getItem: (k) => (valeurs.has(k) ? valeurs.get(k) : null), setItem: (k, v) => valeurs.set(k, v) });
  storage.valeurs = valeurs;
  return storage;
}

const bloque = () => {
  throw new Error('SecurityError');
};

const envoi = (options = {}) => calculer({
  sens: 'ma-cm', mode: 'envoi', montant: 1000, taux: 58, reel: 59.27, fraisArrivee: { pourcent: 2, fixe: 0 }, ...options,
});
const proche = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≠ ${b}`);

test('une transaction enregistrée garde ses chiffres', () => {
  const s = fauxStockage();
  assert.ok(ajouter(s, envoi(), MOYENS, MAINTENANT));
  const [t] = lire(s).transactions;
  assert.equal(t.date, MAINTENANT);
  assert.equal(t.remis, 1000);
  assert.equal(t.recu, 56840);
  assert.equal(t.fraisRetrait, 1160);
  assert.equal(t.taux, 58);
  assert.equal(t.reel, 59.27);
  assert.equal(t.moyenArrivee, 'orange-money');
  assert.equal(t.sauvegardee, false);
});

test('commission dans les deux devises, et estimation au taux du jour de la transaction', () => {
  const s = fauxStockage();
  const a = ajouter(s, envoi({ montant: 500, taux: 60, pourcentage: 3 }), MOYENS, MAINTENANT);
  assert.deepEqual([a.commission, a.pourcentage], [15, 3]);
  proche(gainDe(a).MAD, 15);
  proche(gainDe(a).XAF, 900);
  proche(estimationDe(a).MAD, 500 - 29100 / 59.27);
  const b = ajouter(s, envoi({ sens: 'cm-ma', montant: 30000, taux: 60, pourcentage: 6, reel: null }), MOYENS, MAINTENANT);
  proche(gainDe(b).XAF, 1800);
  proche(gainDe(b).MAD, 30);
  assert.equal(estimationDe(b), null);
});

/** Contenu écrit par la 0.3.0 : version 1, sans commission. */
const ANCIENNE = { id: 'ancienne', date: MAINTENANT, sens: 'ma-cm', remis: 1000, fraisDepot: 0, fraisRetrait: 1160, recu: 56840, taux: 58, reel: 59.27, moyenDepart: 'especes', moyenArrivee: 'orange-money', note: 'Loyer' };

test('une transaction de la 0.3.0 garde ses chiffres et son gain', () => {
  const s = fauxStockage(JSON.stringify({ version: 1, derniereSauvegarde: MAINTENANT, transactions: [{ ...ANCIENNE, sauvegardee: true }, { ...ANCIENNE, id: 'cm', sens: 'cm-ma', remis: 61000, fraisRetrait: 0, recu: 1000, taux: 61, sauvegardee: true }] }));
  const { transactions, bloque: b, derniereSauvegarde } = lire(s);
  assert.equal(b, false);
  assert.equal(derniereSauvegarde, MAINTENANT);
  const [a, c] = transactions;
  assert.deepEqual([a.commission, a.pourcentage, a.recu, a.note, a.sauvegardee], [null, null, 56840, 'Loyer', true]);
  proche(gainDe(a).XAF, 1270);
  proche(gainDe(c).MAD, 61000 / 59.27 - 1000);
  // Après une écriture, le contenu passe en version 2 sans rien perdre.
  ajouter(s, envoi({ pourcentage: 3 }), MOYENS, MAINTENANT + 1);
  assert.equal(JSON.parse(s.valeurs.get(KEY)).version, 2);
  assert.deepEqual(lire(s).transactions.slice(1), transactions);
});

test('un fichier exporté par la 0.3.0 s\'importe toujours', () => {
  const s = fauxStockage();
  const fichier = JSON.stringify({ application: 'TauxNet', contenu: 'historique', version: 1, transactions: [ANCIENNE] });
  assert.equal(importer(s, fichier).ajoutees, 1);
  assert.equal(lire(s).transactions[0].commission, null);
  const mauvaise = { ...ANCIENNE, id: 'x', commission: 15 }; // commission sans pourcentage
  assert.equal(importer(s, JSON.stringify({ ...JSON.parse(fichier), version: 2, transactions: [mauvaise] })).ignorees, 1);
});

test('totaux : commissions, estimation avec pertes déduites, taux du jour inconnu signalé', () => {
  const s = fauxStockage();
  ajouter(s, envoi({ pourcentage: 3 }), MOYENS, MAINTENANT); // 30 MAD
  ajouter(s, envoi({ taux: 60 }), MOYENS, MAINTENANT); // sans commission, perte sur le taux
  ajouter(s, envoi({ pourcentage: 1, reel: null }), MOYENS, MAINTENANT); // 10 MAD
  const total = totaliser(lire(s).transactions, 'MAD');
  proche(total.somme, 40);
  proche(total.estimation, (1000 - (970 * 58) / 59.27) + (1000 - 60000 / 59.27));
  assert.equal(total.nombre, 3);
  assert.equal(total.sansTaux, 1);
});

test('filtre par jour, par mois, et ordre du plus récent au plus ancien', () => {
  const s = fauxStockage();
  for (const date of [new Date(2026, 10, 30, 23, 59), new Date(2026, 11, 1, 0, 0), new Date(2026, 11, 21, 0, 0), new Date(2025, 11, 21, 10, 0)]) {
    ajouter(s, envoi(), MOYENS, date.getTime());
  }
  const { transactions } = lire(s);
  assert.deepEqual(transactions.map((t) => t.date), transactions.map((t) => t.date).sort((a, b) => b - a));
  assert.equal(filtrer(transactions, 'jour', MAINTENANT).length, 1);
  assert.equal(filtrer(transactions, 'mois', MAINTENANT).length, 2);
  assert.equal(filtrer(transactions, 'tout', MAINTENANT).length, 4);
});

test('note, suppression et annulation', () => {
  const s = fauxStockage();
  const { id } = ajouter(s, envoi(), MOYENS, MAINTENANT);
  assert.ok(changerNote(s, id, `  Loyer \n ${'x'.repeat(200)}`));
  const [t] = lire(s).transactions;
  assert.ok(t.note.startsWith('Loyer x'));
  assert.equal(t.note.length, NOTE_MAX);
  assert.ok(supprimer(s, id));
  assert.equal(lire(s).transactions.length, 0);
  remettre(s, t);
  remettre(s, t);
  assert.deepEqual(lire(s).transactions, [t]);
});

test('export puis import : rien ne se perd, aucun doublon', () => {
  const s = fauxStockage();
  const a = ajouter(s, envoi(), MOYENS, MAINTENANT - JOUR);
  ajouter(s, envoi({ reel: null }), MOYENS, MAINTENANT);
  changerNote(s, a.id, 'Loyer');
  const fichier = exporter(lire(s), MAINTENANT);
  const autre = fauxStockage();
  assert.deepEqual(importer(autre, fichier), { ok: true, ajoutees: 2, presentes: 0, ignorees: 0 });
  assert.deepEqual(importer(autre, `\ufeff${fichier}`), { ok: true, ajoutees: 0, presentes: 2, ignorees: 0 });
  const sans = (h) => h.transactions.map(({ sauvegardee, ...t }) => t);
  assert.deepEqual(sans(lire(autre)), sans(lire(s)));
});

test("l'import garde la note locale", () => {
  const s = fauxStockage();
  const { id } = ajouter(s, envoi(), MOYENS, MAINTENANT);
  const fichier = exporter(lire(s), MAINTENANT);
  changerNote(s, id, 'Nouvelle note');
  importer(s, fichier);
  assert.equal(lire(s).transactions[0].note, 'Nouvelle note');
});

test('import refusé ou partiel si le fichier est abîmé', () => {
  const s = fauxStockage();
  ajouter(s, envoi(), MOYENS, MAINTENANT);
  const avant = s.valeurs.get(KEY);
  for (const texte of ['', 'bonjour', 'null', '[]', '{"transactions":[]}']) assert.equal(importer(s, texte).raison, 'fichier');
  const bon = JSON.parse(exporter(lire(s), MAINTENANT));
  assert.equal(importer(s, JSON.stringify({ ...bon, version: 3 })).raison, 'version');
  assert.equal(s.valeurs.get(KEY), avant);
  const [t] = bon.transactions;
  const mauvaises = [null, { ...t, id: '"><b>' }, { ...t, id: 'a', sens: 'toString' }, { ...t, id: 'b', recu: -1 }, { ...t, id: 'c', date: 1e20 }, { ...t, id: 'd', taux: '58' }];
  assert.deepEqual(importer(s, JSON.stringify({ ...bon, transactions: [...mauvaises, { ...t, id: 'ok' }] })), { ok: true, ajoutees: 1, presentes: 0, ignorees: 6 });
});

test('rappel après 20 nouvelles transactions ou 30 jours sans export', () => {
  const s = fauxStockage();
  assert.equal(aSauvegarder(lire(s), MAINTENANT), 0);
  for (let i = 0; i < 19; i += 1) ajouter(s, envoi(), MOYENS, MAINTENANT);
  assert.equal(aSauvegarder(lire(s), MAINTENANT), 0);
  assert.equal(aSauvegarder(lire(s), MAINTENANT + RAPPEL_APRES), 19);
  ajouter(s, envoi(), MOYENS, MAINTENANT);
  assert.equal(aSauvegarder(lire(s), MAINTENANT), 20);
  marquerSauvegarde(s, lire(s).transactions.map((t) => t.id), MAINTENANT);
  assert.equal(aSauvegarder(lire(s), MAINTENANT + 2 * RAPPEL_APRES), 0);
  ajouter(s, envoi(), MOYENS, MAINTENANT + JOUR);
  assert.equal(aSauvegarder(lire(s), MAINTENANT + JOUR), 0);
  assert.equal(aSauvegarder(lire(s), MAINTENANT + RAPPEL_APRES), 1);
});

test('stockage interdit ou plein : rien ne plante', () => {
  assert.equal(lire(bloque).bloque, true);
  assert.equal(ajouter(bloque, envoi(), MOYENS, MAINTENANT), null);
  const plein = () => ({ getItem: () => null, setItem: bloque });
  assert.equal(ajouter(plein, envoi(), MOYENS, MAINTENANT), null);
  assert.equal(supprimer(plein, 'x'), false);
});

test('des données plus récentes ou illisibles ne sont jamais écrasées', () => {
  const futur = JSON.stringify({ version: 3, transactions: [{ secret: 1 }] });
  const s = fauxStockage(futur);
  assert.equal(lire(s).bloque, true);
  assert.equal(ajouter(s, envoi(), MOYENS, MAINTENANT), null);
  assert.equal(s.valeurs.get(KEY), futur);
  const casse = fauxStockage('{"version":1,"transac');
  assert.ok(ajouter(casse, envoi(), MOYENS, MAINTENANT));
  assert.equal(casse.valeurs.get(KEY_ILLISIBLE), '{"version":1,"transac');
  assert.equal(lire(casse).transactions.length, 1);
});
