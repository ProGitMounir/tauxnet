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
  reglages.taux['ma-cm'] = { mode: 'fixe', valeur: 60 };
  reglages.taux['cm-ma'] = { mode: 'pourcent', valeur: 3 };
  reglages.moyens['ma-cm'] = { depart: 'autre-banque', arrivee: 'orange-money' };
  reglages.frais.CM['orange-money'] = { pourcent: 2, fixe: 0 };
  reglages.frais.MA['autre-banque'] = { pourcent: 0, fixe: 15 };
  reglages.masquerGain = true;
  reglages.guideVu = true;
  reglages.tauxManuel = 61.799;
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

test('par défaut : taux vides, espèces des deux côtés, gain visible', () => {
  const r = reglagesParDefaut();
  assert.deepEqual(r.taux['ma-cm'], { mode: 'fixe', valeur: null });
  assert.deepEqual(r.moyens['ma-cm'], { depart: 'especes', arrivee: 'especes' });
  assert.equal(r.masquerGain, false);
  assert.deepEqual(Object.keys(r.frais.MA), ['autre-banque', 'wafacash', 'cash-plus']);
  assert.deepEqual(Object.keys(r.frais.CM), ['orange-money', 'mtn-momo', 'banque']);
});

test('une valeur abîmée est remplacée, les autres sont gardées', () => {
  const abime = exemple();
  abime.sens = 'fr-cm';
  abime.taux['cm-ma'] = { mode: 'pourcent', valeur: 150 };
  abime.moyens['ma-cm'].arrivee = 'orange-money-maroc';
  abime.moyens['ma-cm'].depart = 'orange-money'; // moyen camerounais, pas marocain
  abime.frais.CM['mtn-momo'] = { pourcent: -1, fixe: 0 };
  abime.tauxManuel = 'beaucoup';
  abime.cacheTaux = { madParEur: 11.04 };
  const lu = load(fakeStorage(JSON.stringify(abime)));
  const defaut = reglagesParDefaut();
  assert.equal(lu.sens, defaut.sens);
  assert.deepEqual(lu.taux['cm-ma'], defaut.taux['cm-ma']);
  assert.deepEqual(lu.taux['ma-cm'], { mode: 'fixe', valeur: 60 });
  assert.deepEqual(lu.moyens['ma-cm'], defaut.moyens['ma-cm']);
  assert.deepEqual(lu.frais.CM['mtn-momo'], { pourcent: 0, fixe: 0 });
  assert.deepEqual(lu.frais.CM['orange-money'], { pourcent: 2, fixe: 0 });
  assert.equal(lu.tauxManuel, null);
  assert.equal(lu.cacheTaux, null);
  assert.equal(lu.masquerGain, true);
});

test('un pourcentage pas encore saisi est gardé', () => {
  const r = reglagesParDefaut();
  r.taux['cm-ma'] = { mode: 'pourcent', valeur: null };
  const storage = fakeStorage();
  save(r, storage);
  assert.deepEqual(load(storage).taux['cm-ma'], { mode: 'pourcent', valeur: null });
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
