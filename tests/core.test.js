import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ERREURS,
  lireMontantSaisi,
  calculer,
  dansLesDeuxDevises,
  estimerGain,
  formaterDate,
  formaterMontant,
  formaterPourcent,
  formaterTaux,
  lireNombre,
  tauxReel,
  tauxSuspect,
  texteDePartage,
} from '../js/core.js';

const proche = (reel, attendu, marge = 0.005) =>
  assert.ok(Math.abs(reel - attendu) <= marge, `${reel} devrait valoir ${attendu}`);

// Les navigateurs utilisent l'espace insécable fine ou normale : on compare sans en tenir compte.
const sansEspaces = (texte) => texte.replace(/[\u00a0\u202f]/g, ' ');

const retrait2 = { pourcent: 2, fixe: 0 };

test('exemple 1 : j\'envoie 1 000 MAD au taux de 60, retrait 2 %', () => {
  const r = calculer({ sens: 'ma-cm', mode: 'envoi', montant: 1000, taux: 60, reel: 61.799, fraisArrivee: retrait2 });
  assert.equal(r.ok, true);
  proche(r.converti, 60000);
  proche(r.fraisRetrait, 1200);
  proche(r.recu, 58800);
  proche(r.totalPaye, 1000);
  assert.equal(r.commission, 0);
  proche(r.estimation, 29.11);
});

test('exemple 2 : il doit recevoir 100 000 FCFA net au taux de 60, retrait 2 %', () => {
  const r = calculer({ sens: 'ma-cm', mode: 'reception', montant: 100000, taux: 60, fraisArrivee: retrait2 });
  proche(r.converti, 102040.82);
  proche(r.remis, 1700.68);
  proche(r.recu, 100000);
  proche(r.fraisRetrait, 2040.82);
  assert.equal(r.estimation, null);
});

test('exemple 3 : j\'envoie 63 000 FCFA vers le Maroc au taux de 63', () => {
  const r = calculer({ sens: 'cm-ma', mode: 'envoi', montant: 63000, taux: 63, reel: 61.799 });
  proche(r.recu, 1000);
  proche(r.estimation, 1201, 1);
});

test('commission : les quatre cas donnés par un intermédiaire', () => {
  const cas = [
    ['ma-cm', 'envoi', 500, 3, 'recu', 29100, 15],
    ['ma-cm', 'reception', 30000, 3, 'totalPaye', 515, 15],
    ['cm-ma', 'envoi', 30000, 6, 'recu', 470, 1800],
    ['cm-ma', 'reception', 500, 6, 'totalPaye', 31800, 1800],
  ];
  for (const [sens, mode, montant, pourcentage, cle, attendu, commission] of cas) {
    const r = calculer({ sens, mode, montant, taux: 60, pourcentage });
    proche(r[cle], attendu, 1e-6);
    proche(r.commission, commission, 1e-6);
  }
});

test('commission calculée sur le montant annoncé, sans les frais de retrait', () => {
  const r = calculer({ sens: 'ma-cm', mode: 'reception', montant: 30000, taux: 60, pourcentage: 3, fraisArrivee: retrait2 });
  proche(r.commission, 15);
  proche(r.totalPaye, 525.2);
  proche(r.recu, 30000);
});

test('le taux du jour ne change jamais ce que le client donne ou reçoit', () => {
  for (const mode of ['envoi', 'reception']) {
    const base = { sens: 'ma-cm', mode, montant: 30000, taux: 60, pourcentage: 3, fraisArrivee: retrait2 };
    const { estimation: a, reel: b, ...sans } = calculer(base);
    const { estimation: c, reel: d, ...avec } = calculer({ ...base, reel: 59.27 });
    assert.deepEqual(avec, sans);
  }
});

test('taux loin du taux du jour : signalé au-delà de 10 %', () => {
  assert.equal(tauxSuspect(60, 59.27), false);
  assert.equal(tauxSuspect(65, 59.27), false);
  assert.equal(tauxSuspect(66, 59.27), true);
  assert.equal(tauxSuspect(6, 59.27), true);
  assert.equal(tauxSuspect(600, 59.27), true);
  assert.equal(tauxSuspect(600, null), false);
  assert.equal(tauxSuspect(null, 59.27), false);
});

test('taux réel déduit de l\'euro : 655,957 ÷ 11,0398', () => {
  proche(tauxReel(11.0398), 59.42);
  assert.equal(tauxReel(0), null);
  assert.equal(tauxReel(undefined), null);
});

test('frais en pourcentage seul, fixe seul, et les deux', () => {
  const base = { sens: 'ma-cm', mode: 'envoi', montant: 1000, taux: 60 };
  proche(calculer({ ...base, fraisArrivee: { pourcent: 1, fixe: 0 } }).fraisRetrait, 600);
  proche(calculer({ ...base, fraisArrivee: { pourcent: 0, fixe: 500 } }).fraisRetrait, 500);
  proche(calculer({ ...base, fraisArrivee: { pourcent: 1, fixe: 100 } }).fraisRetrait, 700);
});

test('frais au départ et à l\'arrivée en même temps', () => {
  const r = calculer({
    sens: 'ma-cm', mode: 'envoi', montant: 1000, taux: 60,
    fraisDepart: { pourcent: 0.5, fixe: 10 }, fraisArrivee: { pourcent: 1, fixe: 100 },
  });
  proche(r.fraisDepot, 15);
  proche(r.totalPaye, 1015);
  proche(r.recu, 59300);
});

test('aller-retour : « Il doit recevoir » redonné à « J\'envoie » retrouve le même net', () => {
  const frais = { fraisDepart: { pourcent: 0.5, fixe: 10 }, fraisArrivee: { pourcent: 1.5, fixe: 150 } };
  for (const [sens, taux, net] of [['ma-cm', 60, 100000], ['cm-ma', 63, 1000]]) {
    const reception = calculer({ sens, mode: 'reception', montant: net, taux, ...frais });
    const envoi = calculer({ sens, mode: 'envoi', montant: reception.remis, taux, ...frais });
    proche(envoi.recu, net, 1e-6);
    proche(envoi.totalPaye, reception.totalPaye, 1e-6);
  }
});

test('estimation au taux du jour : commission et écart de change réunis', () => {
  proche(calculer({ sens: 'ma-cm', mode: 'envoi', montant: 500, taux: 60, pourcentage: 3, reel: 59.27 }).estimation, 500 - 29100 / 59.27);
  proche(calculer({ sens: 'cm-ma', mode: 'envoi', montant: 30000, taux: 60, pourcentage: 6, reel: 59.27 }).estimation, 30000 - 470 * 59.27);
  assert.ok(estimerGain('ma-cm', 1000, 62000, 61.799) < 0); // perte
  assert.ok(estimerGain('cm-ma', 60000, 60000 / 61, 61.799) < 0);
});

test('estimation inconnue sans taux du jour', () => {
  assert.equal(estimerGain('ma-cm', 1000, 60000, null), null);
});

test('commission dans les deux devises', () => {
  assert.deepEqual(dansLesDeuxDevises('ma-cm', 15, 60), { MAD: 15, XAF: 900 });
  assert.deepEqual(dansLesDeuxDevises('cm-ma', 1800, 60), { MAD: 30, XAF: 1800 });
});

test('saisies refusées avec un message clair', () => {
  const base = { sens: 'ma-cm', mode: 'envoi', montant: 1000, taux: 60 };
  assert.deepEqual(calculer({ ...base, montant: 0 }), { ok: false, erreur: ERREURS.montant });
  assert.deepEqual(calculer({ ...base, montant: -5 }), { ok: false, erreur: ERREURS.montant });
  assert.deepEqual(calculer({ ...base, montant: NaN }), { ok: false, erreur: ERREURS.montant });
  assert.deepEqual(calculer({ ...base, taux: 0 }), { ok: false, erreur: ERREURS.taux });
  assert.deepEqual(calculer({ ...base, taux: null }), { ok: false, erreur: ERREURS.taux });
  for (const pourcentage of [-1, 100, NaN, null]) {
    assert.deepEqual(calculer({ ...base, pourcentage }), { ok: false, erreur: ERREURS.commission });
  }
  assert.deepEqual(calculer({ ...base, fraisArrivee: { pourcent: 100, fixe: 0 } }), { ok: false, erreur: ERREURS.fraisTrop });
  assert.deepEqual(calculer({ ...base, fraisDepart: { pourcent: 0, fixe: -1 } }), { ok: false, erreur: ERREURS.fraisNegatifs });
  assert.deepEqual(calculer({ ...base, fraisArrivee: { pourcent: 0, fixe: 60000 } }), { ok: false, erreur: ERREURS.fraisDepassent });
  assert.throws(() => calculer({ ...base, sens: 'fr-cm' }));
});

test('lecture des nombres saisis : virgule, point et espaces acceptés', () => {
  assert.equal(lireNombre('60'), 60);
  assert.equal(lireNombre('61,799'), 61.799);
  assert.equal(lireNombre('61.799'), 61.799);
  assert.equal(lireNombre('1 000'), 1000);
  assert.equal(lireNombre('100\u00a0000,50'), 100000.5);
  assert.equal(lireNombre(',5'), 0.5);
  for (const texte of ['', 'abc', '1,2,3', '1.000.000', '-5', '12a', '1e3']) {
    assert.ok(Number.isNaN(lireNombre(texte)), `« ${texte} » devrait être refusé`);
  }
});

test('formatage des montants et des taux à la française', () => {
  assert.equal(sansEspaces(formaterMontant(1700.6803, 'MAD')), '1 700,68 MAD');
  assert.equal(sansEspaces(formaterMontant(100000, 'XAF')), '100 000 FCFA');
  assert.equal(sansEspaces(formaterMontant(2040.82, 'XAF')), '2 041 FCFA');
  assert.equal(sansEspaces(formaterMontant(-0.001, 'MAD')), '0,00 MAD');
  assert.equal(sansEspaces(formaterTaux(60)), '1 MAD = 60 FCFA');
  assert.equal(sansEspaces(formaterTaux(59.9453)), '1 MAD = 59,945 FCFA');
  assert.equal(sansEspaces(formaterPourcent(2.5)), '2,5 %');
  assert.equal(formaterDate(new Date(2026, 11, 20)), '20/12/2026');
  assert.equal(formaterDate(new Date(2027, 0, 5)), '05/01/2027');
});

test('texte partagé : complet et sans le gain', () => {
  const r = calculer({ sens: 'ma-cm', mode: 'reception', montant: 100000, taux: 60, reel: 61.799, fraisArrivee: retrait2 });
  const texte = sansEspaces(texteDePartage(r, { depart: 'Espèces', arrivee: 'Orange Money' }, new Date(2026, 11, 20)));
  assert.equal(
    texte,
    [
      'Transfert Maroc → Cameroun',
      'Vous donnez : 1 700,68 MAD',
      'Taux : 1 MAD = 60 FCFA',
      'Frais de retrait (Orange Money) : 2 041 FCFA',
      'Montant net reçu : 100 000 FCFA',
      'Le 20/12/2026',
    ].join('\n'),
  );
  assert.ok(!/gain/i.test(texte));
});

test('texte partagé : commission affichée, ou masquée avec le taux', () => {
  const r = calculer({ sens: 'ma-cm', mode: 'envoi', montant: 500, taux: 60, pourcentage: 3, reel: 59.27 });
  const noms = { depart: 'Espèces', arrivee: 'Espèces' };
  const date = new Date(2026, 11, 21);
  assert.equal(sansEspaces(texteDePartage(r, noms, date)), [
    'Transfert Maroc → Cameroun', 'Vous donnez : 500,00 MAD', 'Taux : 1 MAD = 60 FCFA', 'Commission (3 %) : 15,00 MAD', 'Montant net reçu : 29 100 FCFA', 'Le 21/12/2026',
  ].join('\n'));
  assert.equal(sansEspaces(texteDePartage(r, noms, date, true)), [
    'Transfert Maroc → Cameroun', 'Vous donnez : 500,00 MAD', 'Montant net reçu : 29 100 FCFA', 'Le 21/12/2026',
  ].join('\n'));
});

test('texte partagé dans l\'autre sens, avec frais de dépôt', () => {
  const r = calculer({
    sens: 'cm-ma', mode: 'envoi', montant: 63000, taux: 63, fraisDepart: { pourcent: 1, fixe: 0 },
  });
  const texte = sansEspaces(texteDePartage(r, { depart: 'MTN MoMo', arrivee: 'Espèces' }, new Date(2026, 11, 20)));
  assert.match(texte, /^Transfert Cameroun → Maroc\n/);
  assert.match(texte, /Vous donnez : 63 630 FCFA/);
  assert.match(texte, /Frais de dépôt \(MTN MoMo\) : 630 FCFA/);
  assert.match(texte, /Montant net reçu : 1 000,00 MAD/);
  assert.ok(!/retrait/.test(texte));
});

test('message distinct pour un montant illisible', () => {
  assert.ok(ERREURS.montantIllisible.includes('non reconnu'));
  assert.notEqual(ERREURS.montantIllisible, ERREURS.montant);
});

test('montant : « 100.000 » et « 1,000 » refusés plutôt que lus 100 et 1', () => {
  assert.ok(Number.isNaN(lireMontantSaisi('100.000')));
  assert.ok(Number.isNaN(lireMontantSaisi('1,000')));
  assert.ok(Number.isNaN(lireMontantSaisi('12,505')));
  assert.equal(lireMontantSaisi('100 000'), 100000);
  assert.equal(lireMontantSaisi('1 700,68'), 1700.68);
  assert.equal(lireMontantSaisi('1000.5'), 1000.5);
});
