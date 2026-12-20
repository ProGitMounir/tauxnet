import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ERREURS,
  lireMontantSaisi,
  calculer,
  calculerGain,
  formaterDate,
  formaterMontant,
  formaterTaux,
  lireNombre,
  tauxIntermediaire,
  tauxReel,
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
  proche(r.gain.montant, 1799);
  proche(r.gain.equivalent, 29.11);
  assert.equal(r.gain.perte, false);
});

test('exemple 2 : il doit recevoir 100 000 FCFA net au taux de 60, retrait 2 %', () => {
  const r = calculer({ sens: 'ma-cm', mode: 'reception', montant: 100000, taux: 60, fraisArrivee: retrait2 });
  proche(r.converti, 102040.82);
  proche(r.remis, 1700.68);
  proche(r.recu, 100000);
  proche(r.fraisRetrait, 2040.82);
  assert.equal(r.gain, null);
});

test('exemple 3 : j\'envoie 63 000 FCFA vers le Maroc au taux de 63', () => {
  const r = calculer({ sens: 'cm-ma', mode: 'envoi', montant: 63000, taux: 63, reel: 61.799 });
  proche(r.recu, 1000);
  proche(r.gain.montant, 19.43);
  proche(r.gain.equivalent, 1201, 1);
});

test('exemple 4 : pourcentage du taux réel, avec le bon signe selon le sens', () => {
  const reglage = { mode: 'pourcent', valeur: 3 };
  proche(tauxIntermediaire(reglage, 'ma-cm', 61.799), 59.945);
  proche(tauxIntermediaire(reglage, 'cm-ma', 61.799), 63.653);
});

test('taux fixe, et taux impossible à calculer', () => {
  assert.equal(tauxIntermediaire({ mode: 'fixe', valeur: 60 }, 'ma-cm', null), 60);
  assert.equal(tauxIntermediaire({ mode: 'fixe', valeur: null }, 'ma-cm', 61), null);
  assert.equal(tauxIntermediaire({ mode: 'pourcent', valeur: 3 }, 'ma-cm', null), null);
  assert.equal(tauxIntermediaire({ mode: 'pourcent', valeur: 100 }, 'ma-cm', 61), null);
  assert.equal(tauxIntermediaire({ mode: 'pourcent', valeur: -1 }, 'ma-cm', 61), null);
  assert.equal(tauxIntermediaire(null, 'ma-cm', 61), null);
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

test('gain négatif : perte quand le taux est plus favorable au client', () => {
  const versCameroun = calculerGain('ma-cm', 1000, 62, 61.799);
  assert.equal(versCameroun.perte, true);
  proche(versCameroun.montant, -201);
  assert.equal(calculerGain('cm-ma', 60000, 61, 61.799).perte, true);
});

test('gain inconnu sans taux réel', () => {
  assert.equal(calculerGain('ma-cm', 1000, 60, null), null);
  assert.equal(calculer({ sens: 'ma-cm', mode: 'envoi', montant: 1000, taux: 60 }).gain, null);
});

test('saisies refusées avec un message clair', () => {
  const base = { sens: 'ma-cm', mode: 'envoi', montant: 1000, taux: 60 };
  assert.deepEqual(calculer({ ...base, montant: 0 }), { ok: false, erreur: ERREURS.montant });
  assert.deepEqual(calculer({ ...base, montant: -5 }), { ok: false, erreur: ERREURS.montant });
  assert.deepEqual(calculer({ ...base, montant: NaN }), { ok: false, erreur: ERREURS.montant });
  assert.deepEqual(calculer({ ...base, taux: 0 }), { ok: false, erreur: ERREURS.taux });
  assert.deepEqual(calculer({ ...base, taux: null }), { ok: false, erreur: ERREURS.taux });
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
