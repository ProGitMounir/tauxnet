import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, fraisDuMoyen, load, reglagesParDefaut, save, stockageDisponible } from '../js/storage.js';

/** Remplace le stockage du navigateur pendant les tests. */
function fakeStorage(content) {
  const values = new Map(content === undefined ? [] : [[KEY, content]]);
  const storage = {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  return () => storage;
}

/** Navigateur qui interdit le stockage (navigation privée, certains navigateurs intégrés). */
const stockageBloque = () => {
  throw new Error('SecurityError');
};

function exemple() {
  const reglages = reglagesParDefaut();
  reglages.sens = 'cm-ma';
  reglages.mode = 'reception';
  reglages.change['ma-cm'] = 58.5;
  reglages.commission['cm-ma'] = 6;
  reglages.moyens['ma-cm'] = { depart: 'autre-banque', arrivee: 'orange-money' };
  reglages.frais.CM['orange-money'] = { pourcent: 2, fixe: 0 };
  reglages.frais.MA['autre-banque'] = { pourcent: 0, fixe: 15 };
  reglages.masquerGain = true;
  reglages.guideVu = true;
  reglages.cacheTaux = { madParEur: 11.04, date: 1, source: 'ExchangeRate-API', recupereLe: 2 };
  return reglages;
}

test('les réglages enregistrés sont relus à l\'identique', () => {
  const storage = fakeStorage();
  assert.equal(save(exemple(), storage), true);
  assert.deepEqual(load(storage), exemple());
});

test('sans données, ou avec des données illisibles, on part des réglages par défaut', () => {
  assert.deepEqual(load(fakeStorage()), reglagesParDefaut());
  assert.deepEqual(load(fakeStorage('{abîmé')), reglagesParDefaut());
  assert.deepEqual(load(fakeStorage(JSON.stringify({ version: 99, sens: 'cm-ma' }))), reglagesParDefaut());
});

test('par défaut : taux de 60 sans commission, espèces des deux côtés, gain visible', () => {
  const r = reglagesParDefaut();
  assert.deepEqual(r.change, { 'ma-cm': 60, 'cm-ma': 60 });
  assert.deepEqual(r.commission, { 'ma-cm': 0, 'cm-ma': 0 });
  assert.equal(r.avisCommission, false);
  assert.deepEqual(r.moyens['ma-cm'], { depart: 'especes', arrivee: 'especes' });
  assert.equal(r.masquerGain, false);
  assert.deepEqual(Object.keys(r.frais.MA), ['autre-banque', 'wafacash', 'cash-plus']);
  assert.deepEqual(Object.keys(r.frais.CM), ['orange-money', 'mtn-momo', 'banque']);
});

test('une valeur abîmée est remplacée, les autres sont gardées', () => {
  const abime = exemple();
  abime.sens = 'fr-cm';
  abime.change['cm-ma'] = 0;
  abime.commission['cm-ma'] = 150;
  abime.moyens['ma-cm'].arrivee = 'orange-money-maroc';
  abime.moyens['ma-cm'].depart = 'orange-money'; // moyen camerounais, pas marocain
  abime.frais.CM['mtn-momo'] = { pourcent: -1, fixe: 0 };
  abime.cacheTaux = { madParEur: 11.04 };
  const lu = load(fakeStorage(JSON.stringify(abime)));
  const defaut = reglagesParDefaut();
  assert.equal(lu.sens, defaut.sens);
  assert.deepEqual(lu.change, { 'ma-cm': 58.5, 'cm-ma': 60 });
  assert.deepEqual(lu.commission, defaut.commission);
  assert.deepEqual(lu.moyens['ma-cm'], defaut.moyens['ma-cm']);
  assert.deepEqual(lu.frais.CM['mtn-momo'], { pourcent: 0, fixe: 0 });
  assert.deepEqual(lu.frais.CM['orange-money'], { pourcent: 2, fixe: 0 });
  assert.equal(lu.cacheTaux, null);
  assert.equal(lu.masquerGain, true);
});

test('réglages de la 0.3.0 : taux fixe gardé, pourcentage devenu commission, message à afficher', () => {
  const { change, commission, avisCommission, ...ancien } = exemple();
  const lu = (taux) => load(fakeStorage(JSON.stringify({ ...ancien, tauxManuel: 61, taux })));
  const a = lu({ 'ma-cm': { mode: 'fixe', valeur: 58 }, 'cm-ma': { mode: 'pourcent', valeur: 3 } });
  assert.deepEqual(a.change, { 'ma-cm': 58, 'cm-ma': 60 });
  assert.deepEqual(a.commission, { 'ma-cm': 0, 'cm-ma': 3 });
  assert.equal(a.avisCommission, true);
  assert.equal(a.sens, 'cm-ma');
  assert.equal('tauxManuel' in a, false);
  const b = lu({ 'ma-cm': { mode: 'fixe', valeur: null }, 'cm-ma': { mode: 'pourcent', valeur: 150 } });
  assert.deepEqual([b.change, b.commission], [reglagesParDefaut().change, reglagesParDefaut().commission]);
  // Le message reste jusqu'à « Compris », puis ne revient pas.
  const storage = fakeStorage();
  save(a, storage);
  assert.equal(load(storage).avisCommission, true);
  save({ ...a, avisCommission: false }, storage);
  assert.equal(load(storage).avisCommission, false);
});

test('stockage bloqué : l\'outil continue avec les réglages par défaut', () => {
  assert.deepEqual(load(stockageBloque), reglagesParDefaut());
  assert.equal(save(exemple(), stockageBloque), false);
  assert.equal(stockageDisponible(stockageBloque), false);
  assert.equal(stockageDisponible(fakeStorage()), true);
});

test('frais d\'un moyen : zéro pour un moyen gratuit ou inconnu', () => {
  const r = exemple();
  assert.deepEqual(fraisDuMoyen(r, 'CM', 'orange-money'), { pourcent: 2, fixe: 0 });
  assert.deepEqual(fraisDuMoyen(r, 'MA', 'meme-banque'), { pourcent: 0, fixe: 0 });
  assert.deepEqual(fraisDuMoyen(r, 'MA', 'especes'), { pourcent: 0, fixe: 0 });
  assert.deepEqual(fraisDuMoyen(r, 'MA', 'inconnu'), { pourcent: 0, fixe: 0 });
});
