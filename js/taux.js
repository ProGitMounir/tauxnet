// Récupération du taux EUR → MAD. Le taux FCFA pour 1 MAD s'en déduit (core.js, tauxReel).
// Les deux sources sont gratuites, sans clé, et autorisent les appels depuis n'importe quel site.

import { tauxReel } from './core.js';

const HEURE = 60 * 60 * 1000;

/** Au-delà, on retente la récupération à l'ouverture. */
export const ACTUALISER_APRES = 6 * HEURE;
/** Au-delà, le taux est affiché comme « pas à jour ». */
export const PERIME_APRES = 24 * HEURE;
export const DELAI_MAX = 5000;

// Garde-fou contre une réponse aberrante : le dirham vaut environ 11 pour 1 euro.
const plausible = (n) => typeof n === 'number' && Number.isFinite(n) && n > 5 && n < 30;

export const SOURCES = [
  {
    nom: 'ExchangeRate-API',
    lien: 'https://www.exchangerate-api.com',
    url: 'https://open.er-api.com/v6/latest/EUR',
    lire: (d) =>
      d && d.result === 'success' && d.rates
        ? { madParEur: d.rates.MAD, date: d.time_last_update_unix * 1000 }
        : null,
  },
  {
    nom: 'Currency API',
    lien: 'https://github.com/fawazahmed0/exchange-api',
    url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.json',
    lire: (d) => (d && d.eur ? { madParEur: d.eur.mad, date: Date.parse(`${d.date}T00:00:00Z`) } : null),
  },
];

async function interroger(source, fetchFn) {
  const arret = typeof AbortController === 'function' ? new AbortController() : null;
  const minuterie = arret ? setTimeout(() => arret.abort(), DELAI_MAX) : null;
  try {
    const reponse = await fetchFn(source.url, arret ? { signal: arret.signal } : undefined);
    if (!reponse.ok) return null;
    const lu = source.lire(await reponse.json());
    if (!lu || !plausible(lu.madParEur)) return null;
    return { madParEur: lu.madParEur, date: Number.isFinite(lu.date) ? lu.date : null, source: source.nom };
  } catch {
    return null;
  } finally {
    if (minuterie) clearTimeout(minuterie);
  }
}

/**
 * Essaie les sources dans l'ordre. Renvoie { madParEur, date, source, recupereLe } ou null.
 * Ne lève jamais d'erreur : sans réseau, l'application garde le dernier taux connu.
 */
export async function recupererTaux(fetchFn, maintenant = Date.now()) {
  if (typeof fetchFn !== 'function') return null;
  for (const source of SOURCES) {
    const resultat = await interroger(source, fetchFn);
    if (resultat) return { ...resultat, recupereLe: maintenant };
  }
  return null;
}

/** Faut-il retenter la récupération ? */
// Une date de récupération dans le futur (horloge qui était en avance) compte comme périmée.
const AVANCE_TOLEREE = 5 * 60 * 1000;
const dansLeFutur = (cache, maintenant) => cache.recupereLe - maintenant > AVANCE_TOLEREE;

export function doitActualiser(cache, maintenant = Date.now()) {
  return !estCacheValide(cache) || dansLeFutur(cache, maintenant) || maintenant - cache.recupereLe > ACTUALISER_APRES;
}

export function estCacheValide(cache) {
  return Boolean(cache) && plausible(cache.madParEur) && Number.isFinite(cache.recupereLe)
    && (cache.date === undefined || cache.date === null || Number.isFinite(cache.date));
}

/**
 * Taux réel à utiliser.
 * manuel : taux saisi à la main (FCFA pour 1 MAD), prioritaire tant qu'il est défini.
 * Renvoie { reel, origine: 'manuel' | 'api' | 'aucun', date, source, aJour }.
 */
export function choisirTaux({ cache = null, manuel = null } = {}, maintenant = Date.now()) {
  if (typeof manuel === 'number' && Number.isFinite(manuel) && manuel > 0) {
    return { reel: manuel, origine: 'manuel', date: null, source: null, aJour: true };
  }
  if (estCacheValide(cache)) {
    return {
      reel: tauxReel(cache.madParEur),
      origine: 'api',
      date: cache.date || cache.recupereLe,
      source: cache.source || null,
      aJour: !dansLeFutur(cache, maintenant) && maintenant - cache.recupereLe <= PERIME_APRES,
    };
  }
  return { reel: null, origine: 'aucun', date: null, source: null, aJour: false };
}
