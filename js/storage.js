// Lecture et écriture des réglages. L'historique est à part, dans historique.js.
// Pour passer un jour à une base en ligne, c'est dans ces deux fichiers qu'il faudra intervenir.

import { MODES, MOYENS, SENS, TAUX_DEFAUT, trouverMoyen } from './core.js';
import { estCacheValide } from './taux.js';

// Le préfixe évite les conflits avec les autres projets hébergés sur le même domaine github.io.
export const KEY = 'tauxnet:reglages';
export const VERSION = 1;

const listeFrais = (pays) => {
  const frais = {};
  for (const moyen of MOYENS[pays]) if (!moyen.gratuit) frais[moyen.id] = { pourcent: 0, fixe: 0 };
  return frais;
};

export const reglagesParDefaut = () => ({
  version: VERSION,
  sens: 'ma-cm',
  mode: 'envoi',
  change: { 'ma-cm': TAUX_DEFAUT, 'cm-ma': TAUX_DEFAUT }, // FCFA pour 1 MAD
  commission: { 'ma-cm': 0, 'cm-ma': 0 }, // en %
  avisCommission: false, // message affiché après le passage à la 0.4.0
  moyens: {
    'ma-cm': { depart: 'especes', arrivee: 'especes' },
    'cm-ma': { depart: 'especes', arrivee: 'especes' },
  },
  frais: { MA: listeFrais('MA'), CM: listeFrais('CM') },
  masquerGain: false,
  deviseHistorique: 'MAD',
  guideVu: false,
  cacheTaux: null,
});

const estNombre = (n, min, max = Infinity) => typeof n === 'number' && Number.isFinite(n) && n >= min && n < max;
const estObjet = (v) => v !== null && typeof v === 'object';
const possede = (objet, cle) => Object.prototype.hasOwnProperty.call(objet, cle);

const lireFrais = (v) =>
  estObjet(v) && estNombre(v.pourcent, 0, 100) && estNombre(v.fixe, 0) ? { pourcent: v.pourcent, fixe: v.fixe } : null;

/**
 * Jusqu'à la 0.3.0, un seul réglage par sens : un taux fixe, ou un pourcentage du taux réel.
 * Le taux fixe est gardé, sans commission ; le pourcentage devient la commission.
 */
function reprendreAncienTaux(ancien, sens, reglages) {
  if (!estObjet(ancien)) return;
  if (ancien.mode === 'fixe' && estNombre(ancien.valeur, 0) && ancien.valeur > 0) reglages.change[sens] = ancien.valeur;
  if (ancien.mode === 'pourcent' && estNombre(ancien.valeur, 0, 100)) reglages.commission[sens] = ancien.valeur;
}

/** Lit les réglages. Chaque valeur abîmée est remplacée par sa valeur par défaut, les autres sont gardées. */
export function load(storage) {
  const reglages = reglagesParDefaut();
  let data;
  try {
    data = JSON.parse(storage().getItem(KEY));
  } catch {
    return reglages;
  }
  if (!estObjet(data) || data.version !== VERSION) return reglages;

  if (possede(SENS, data.sens)) reglages.sens = data.sens;
  if (MODES.includes(data.mode)) reglages.mode = data.mode;

  const avantCommission = !estObjet(data.change);
  reglages.avisCommission = avantCommission || data.avisCommission === true;
  for (const sens of Object.keys(SENS)) {
    if (avantCommission) {
      if (estObjet(data.taux)) reprendreAncienTaux(data.taux[sens], sens, reglages);
    } else {
      const change = data.change[sens];
      const commission = estObjet(data.commission) ? data.commission[sens] : null;
      if (estNombre(change, 0) && change > 0) reglages.change[sens] = change;
      if (estNombre(commission, 0, 100)) reglages.commission[sens] = commission;
    }

    const moyens = estObjet(data.moyens) ? data.moyens[sens] : null;
    if (estObjet(moyens)) {
      if (trouverMoyen(SENS[sens].depart, moyens.depart)) reglages.moyens[sens].depart = moyens.depart;
      if (trouverMoyen(SENS[sens].arrivee, moyens.arrivee)) reglages.moyens[sens].arrivee = moyens.arrivee;
    }
  }

  for (const pays of Object.keys(reglages.frais)) {
    const enregistres = estObjet(data.frais) && estObjet(data.frais[pays]) ? data.frais[pays] : {};
    for (const id of Object.keys(reglages.frais[pays])) {
      const frais = lireFrais(enregistres[id]);
      if (frais) reglages.frais[pays][id] = frais;
    }
  }

  reglages.masquerGain = data.masquerGain === true;
  if (data.deviseHistorique === 'XAF') reglages.deviseHistorique = 'XAF';
  reglages.guideVu = data.guideVu === true;
  if (estCacheValide(data.cacheTaux)) reglages.cacheTaux = data.cacheTaux;
  return reglages;
}

/** Enregistre les réglages. Renvoie false si le navigateur refuse (navigation privée, espace plein). */
export function save(reglages, storage) {
  try {
    storage().setItem(KEY, JSON.stringify(reglages));
    return true;
  } catch {
    return false;
  }
}

/** Le navigateur permet-il d'enregistrer ? Certains navigateurs intégrés et la navigation privée l'interdisent. */
export function stockageDisponible(storage) {
  const essai = `${KEY}:essai`;
  try {
    const s = storage();
    s.setItem(essai, '1');
    s.removeItem(essai);
    return true;
  } catch {
    return false;
  }
}

/** Frais d'un moyen de paiement ; un moyen gratuit ou inconnu n'a pas de frais. */
export function fraisDuMoyen(reglages, pays, id) {
  const moyen = trouverMoyen(pays, id);
  if (!moyen || moyen.gratuit) return { pourcent: 0, fixe: 0 };
  return reglages.frais[pays][id] || { pourcent: 0, fixe: 0 };
}
