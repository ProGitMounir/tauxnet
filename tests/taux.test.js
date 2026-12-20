import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTUALISER_APRES, PERIME_APRES, SOURCES, choisirTaux, doitActualiser, estCacheValide, recupererTaux } from '../js/taux.js';

const proche = (reel, attendu, marge = 0.005) =>
  assert.ok(Math.abs(reel - attendu) <= marge, `${reel} devrait valoir ${attendu}`);

// Réponses réelles des deux sources, relevées le 20 décembre 2026 (abrégées).
const REPONSE_PRINCIPALE = {
  result: 'success',
  time_last_update_unix: 1797724951,
  rates: { EUR: 1, MAD: 11.039755, XAF: 655.957 },
};
const REPONSE_SECOURS = { date: '2026-12-20', eur: { mad: 11.04485654, xaf: 655.957 } };

/** Faux fetch : réponses par adresse ; une adresse absente simule une panne réseau. */
function fauxFetch(reponses) {
  const appels = [];
  const fetchFn = async (url) => {
    appels.push(url);
    if (!(url in reponses)) throw new TypeError('Failed to fetch');
    const { status = 200, corps } = reponses[url];
    return { ok: status >= 200 && status < 300, json: async () => corps };
  };
  return { fetchFn, appels };
}

const [principale, secours] = SOURCES;

test('la source principale suffit quand elle répond', async () => {
  const { fetchFn, appels } = fauxFetch({ [principale.url]: { corps: REPONSE_PRINCIPALE } });
  const taux = await recupererTaux(fetchFn, 1000);
  assert.deepEqual(taux, {
    madParEur: 11.039755, date: 1797724951000, source: 'ExchangeRate-API', recupereLe: 1000,
  });
  assert.deepEqual(appels, [principale.url]);
});

test('la source de secours prend le relais si la principale échoue', async () => {
  for (const panne of [{}, { [principale.url]: { status: 500, corps: null } }, { [principale.url]: { corps: { result: 'error' } } }]) {
    const { fetchFn } = fauxFetch({ ...panne, [secours.url]: { corps: REPONSE_SECOURS } });
    const taux = await recupererTaux(fetchFn, 1000);
    assert.equal(taux.source, 'Currency API');
    assert.equal(taux.madParEur, 11.04485654);
    assert.equal(taux.date, Date.parse('2026-12-20T00:00:00Z'));
  }
});

test('sans réseau ou avec des réponses aberrantes, aucun taux et aucune erreur', async () => {
  assert.equal(await recupererTaux(fauxFetch({}).fetchFn), null);
  const aberrant = fauxFetch({
    [principale.url]: { corps: { ...REPONSE_PRINCIPALE, rates: { MAD: 0 } } },
    [secours.url]: { corps: { date: '2026-12-20', eur: { mad: 'onze' } } },
  });
  assert.equal(await recupererTaux(aberrant.fetchFn), null);
  assert.equal(await recupererTaux(undefined), null);
});

test('actualisation : au premier lancement, puis après 6 heures', () => {
  const cache = { madParEur: 11.04, date: 0, source: 'ExchangeRate-API', recupereLe: 0 };
  assert.equal(doitActualiser(null, 0), true);
  assert.equal(doitActualiser(cache, ACTUALISER_APRES), false);
  assert.equal(doitActualiser(cache, ACTUALISER_APRES + 1), true);
  assert.equal(doitActualiser({ ...cache, madParEur: -1 }, 0), true);
});

test('le taux réel vient du cache, marqué « pas à jour » après 24 heures', () => {
  const cache = { madParEur: 11.0398, date: 500, source: 'ExchangeRate-API', recupereLe: 1000 };
  const frais = choisirTaux({ cache }, 1000 + PERIME_APRES);
  proche(frais.reel, 59.42);
  assert.equal(frais.origine, 'api');
  assert.equal(frais.date, 500);
  assert.equal(frais.aJour, true);
  assert.equal(choisirTaux({ cache }, 1001 + PERIME_APRES).aJour, false);
});

test('le taux saisi à la main passe avant le cache', () => {
  const cache = { madParEur: 11.0398, date: 500, recupereLe: 1000 };
  const choix = choisirTaux({ cache, manuel: 61.799 }, 1000);
  assert.equal(choix.reel, 61.799);
  assert.equal(choix.origine, 'manuel');
});

test('sans cache ni taux manuel, aucun taux réel', () => {
  assert.deepEqual(choisirTaux(), { reel: null, origine: 'aucun', date: null, source: null, aJour: false });
  assert.equal(choisirTaux({ manuel: 0 }).origine, 'aucun');
});

test('cache avec une date illisible : refusé', () => {
  assert.equal(estCacheValide({ madParEur: 10.8, recupereLe: 1_700_000_000_000, date: 'x' }), false);
  assert.equal(estCacheValide({ madParEur: 10.8, recupereLe: 1_700_000_000_000, date: 1_700_000_000_000 }), true);
});

test('horloge qui était en avance : taux à recharger et pas à jour', () => {
  const maintenant = 1_700_000_000_000;
  const cache = { madParEur: 10.8, recupereLe: maintenant + 365 * 24 * 3600 * 1000, date: maintenant };
  assert.equal(doitActualiser(cache, maintenant), true);
  assert.equal(choisirTaux({ cache }, maintenant).aJour, false);
});
