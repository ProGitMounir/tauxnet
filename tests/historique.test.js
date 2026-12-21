import test from 'node:test';
import assert from 'node:assert/strict';
import { calculer } from '../js/core.js';
import {
  KEY, KEY_ILLISIBLE, NOTE_MAX, RAPPEL_APRES,
  aSauvegarder, ajouter, changerNote, exporter, filtrer, gainDe, importer, lire, marquerSauvegarde, remettre, supprimer, totaliser,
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

test('gain dans les deux devises, au taux réel de la transaction', () => {
  const s = fauxStockage();
  const a = gainDe(ajouter(s, envoi(), MOYENS, MAINTENANT));
  proche(a.XAF, 1270);
  proche(a.MAD, 1270 / 59.27);
  const b = gainDe(ajouter(s, envoi({ sens: 'cm-ma', montant: 61000, taux: 61 }), MOYENS, MAINTENANT));
  proche(b.MAD, 61000 / 59.27 - 1000);
  proche(b.XAF, 61000 - 59270);
  assert.equal(gainDe(ajouter(s, envoi({ reel: null }), MOYENS, MAINTENANT)), null);
});

test('le total déduit les pertes et signale les gains inconnus', () => {
  const s = fauxStockage();
  ajouter(s, envoi(), MOYENS, MAINTENANT);
  ajouter(s, envoi({ taux: 60 }), MOYENS, MAINTENANT); // perte de 730 FCFA
  ajouter(s, envoi({ reel: null }), MOYENS, MAINTENANT);
  const total = totaliser(lire(s).transactions, 'XAF');
  proche(total.somme, 1270 - 730);
  assert.equal(total.nombre, 3);
  assert.equal(total.inconnus, 1);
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
  assert.equal(importer(s, JSON.stringify({ ...bon, version: 2 })).raison, 'version');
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
  const futur = JSON.stringify({ version: 2, transactions: [{ secret: 1 }] });
  const s = fauxStockage(futur);
  assert.equal(lire(s).bloque, true);
  assert.equal(ajouter(s, envoi(), MOYENS, MAINTENANT), null);
  assert.equal(s.valeurs.get(KEY), futur);
  const casse = fauxStockage('{"version":1,"transac');
  assert.ok(ajouter(casse, envoi(), MOYENS, MAINTENANT));
  assert.equal(casse.valeurs.get(KEY_ILLISIBLE), '{"version":1,"transac');
  assert.equal(lire(casse).transactions.length, 1);
});
