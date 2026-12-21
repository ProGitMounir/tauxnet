// Historique des transactions : lecture, écriture, totaux, export et import. Aucun accès à la page.
// Il est rangé à part des réglages : une version plus ancienne de TauxNet ne peut pas l'effacer.

import { SENS, dansLesDeuxDevises, estimerGain } from './core.js';

export const KEY = 'tauxnet:historique';
/** Copie d'un contenu devenu illisible, gardée au lieu d'être écrasée. */
export const KEY_ILLISIBLE = `${KEY}:illisible`;
/** Version 2 (0.4.0) : commission ajoutée. La version 1 se lit toujours ; l'ancienne application, elle, refuse d'écrire sur la 2. */
export const VERSION = 2;
const VERSIONS_LUES = [1, 2];
export const NOTE_MAX = 80;
export const PERIODES = ['jour', 'mois', 'tout'];

const JOUR = 24 * 60 * 60 * 1000;
export const RAPPEL_NOMBRE = 20;
export const RAPPEL_APRES = 30 * JOUR;

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const positif = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const positifOuNul = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const estDate = (n) => positif(n) && !Number.isNaN(new Date(n).getTime());
const estId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

const vide = () => ({ version: VERSION, derniereSauvegarde: null, transactions: [] });
export const nettoyerNote = (note) => (typeof note === 'string' ? note.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) : '');

/** Transaction vérifiée, limitée aux champs connus. Renvoie null si elle est inutilisable. */
function lireTransaction(t) {
  if (!estObjet(t) || !estId(t.id) || !estDate(t.date)) return null;
  if (typeof t.sens !== 'string' || !Object.prototype.hasOwnProperty.call(SENS, t.sens)) return null;
  if (!positif(t.remis) || !positif(t.recu) || !positif(t.taux)) return null;
  if (!positifOuNul(t.fraisDepot) || !positifOuNul(t.fraisRetrait)) return null;
  if (t.reel !== null && !positif(t.reel)) return null;
  // Sans commission : transaction enregistrée avec la 0.3.0.
  const ancienne = t.commission === undefined || t.commission === null;
  if (!ancienne && (!positifOuNul(t.commission) || !positifOuNul(t.pourcentage) || t.pourcentage >= 100)) return null;
  return {
    id: t.id,
    date: t.date,
    sens: t.sens,
    remis: t.remis,
    fraisDepot: t.fraisDepot,
    fraisRetrait: t.fraisRetrait,
    recu: t.recu,
    taux: t.taux,
    reel: t.reel,
    pourcentage: ancienne ? null : t.pourcentage,
    commission: ancienne ? null : t.commission,
    moyenDepart: typeof t.moyenDepart === 'string' ? t.moyenDepart : '',
    moyenArrivee: typeof t.moyenArrivee === 'string' ? t.moyenArrivee : '',
    note: nettoyerNote(t.note),
  };
}

const plusRecentesDabord = (a, b) => b.date - a.date;

/**
 * Lit l'historique. « bloque » vaut true quand il ne faut pas écrire :
 * stockage interdit, ou données créées par une version plus récente de TauxNet.
 */
export function lire(storage) {
  let texte;
  try {
    texte = storage().getItem(KEY);
  } catch {
    return { ...vide(), bloque: true };
  }
  if (texte === null) return { ...vide(), bloque: false };
  let data = null;
  try {
    data = JSON.parse(texte);
  } catch {
    // traité juste après, comme un contenu illisible
  }
  if (estObjet(data) && data.version > VERSION) return { ...vide(), bloque: true };
  if (!estObjet(data) || !VERSIONS_LUES.includes(data.version) || !Array.isArray(data.transactions)) {
    try {
      storage().setItem(KEY_ILLISIBLE, texte);
    } catch {
      return { ...vide(), bloque: true };
    }
    return { ...vide(), bloque: false };
  }
  const transactions = [];
  const vus = new Set();
  for (const brute of data.transactions) {
    const t = lireTransaction(brute);
    if (!t || vus.has(t.id)) continue;
    vus.add(t.id);
    transactions.push({ ...t, sauvegardee: brute.sauvegardee === true });
  }
  return {
    version: VERSION,
    derniereSauvegarde: estDate(data.derniereSauvegarde) ? data.derniereSauvegarde : null,
    transactions: transactions.sort(plusRecentesDabord),
    bloque: false,
  };
}

/**
 * Relit l'historique, applique le changement, puis écrit. La relecture évite d'effacer
 * ce qu'un autre onglet vient d'enregistrer. Renvoie true si l'écriture a réussi.
 */
function modifier(storage, changer) {
  const { bloque, ...historique } = lire(storage);
  if (bloque) return false;
  changer(historique);
  historique.transactions.sort(plusRecentesDabord);
  try {
    storage().setItem(KEY, JSON.stringify(historique));
    return true;
  } catch {
    return false;
  }
}

const nouvelId = (date) => `${date.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Fige un résultat de calculer(). Renvoie la transaction, ou null si elle n'a pas pu être enregistrée. */
export function ajouter(storage, resultat, moyens, maintenant = Date.now()) {
  const transaction = lireTransaction({
    ...resultat, id: nouvelId(maintenant), date: maintenant, moyenDepart: moyens.depart, moyenArrivee: moyens.arrivee, note: '',
  });
  if (!transaction) return null;
  const ok = modifier(storage, (h) => h.transactions.push({ ...transaction, sauvegardee: false }));
  return ok ? transaction : null;
}

/** Remet une transaction supprimée. */
export function remettre(storage, transaction) {
  return modifier(storage, (h) => {
    if (!h.transactions.some((t) => t.id === transaction.id)) h.transactions.push(transaction);
  });
}

export function supprimer(storage, id) {
  return modifier(storage, (h) => {
    h.transactions = h.transactions.filter((t) => t.id !== id);
  });
}

export function changerNote(storage, id, note) {
  return modifier(storage, (h) => {
    const transaction = h.transactions.find((t) => t.id === id);
    if (transaction) transaction.note = nettoyerNote(note);
  });
}

/** Gain estimé au taux du jour de la transaction, dans les deux devises. Null si ce taux est inconnu. */
export function estimationDe(t) {
  const estimation = estimerGain(t.sens, t.remis, t.recu + t.fraisRetrait, t.reel);
  return estimation === null ? null : dansLesDeuxDevises(t.sens, estimation, t.reel);
}

/**
 * Commission d'une transaction dans les deux devises, au taux appliqué ce jour-là.
 * Une transaction de la 0.3.0 n'en a pas : son gain sur le taux la remplace, ou null s'il est inconnu.
 */
export function gainDe(t) {
  return t.commission === null ? estimationDe(t) : dansLesDeuxDevises(t.sens, t.commission, t.taux);
}

/** Transactions du jour, du mois en cours, ou toutes. */
export function filtrer(transactions, periode, maintenant = Date.now()) {
  if (periode === 'tout') return transactions;
  const ref = new Date(maintenant);
  return transactions.filter((t) => {
    const d = new Date(t.date);
    const memeMois = d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
    return memeMois && (periode === 'mois' || d.getDate() === ref.getDate());
  });
}

/**
 * Totaux dans une devise. somme : commissions ; estimation : gains estimés au taux du jour, pertes déduites.
 * sansTaux compte les transactions absentes de l'estimation.
 */
export function totaliser(transactions, devise) {
  const total = { nombre: transactions.length, somme: 0, estimation: 0, sansTaux: 0 };
  for (const t of transactions) {
    const gain = gainDe(t);
    const estimation = estimationDe(t);
    if (gain) total.somme += gain[devise];
    if (estimation) total.estimation += estimation[devise];
    else total.sansTaux += 1;
  }
  return total;
}

/** Nombre de transactions à signaler dans le rappel de sauvegarde, 0 s'il n'y a rien à rappeler. */
export function aSauvegarder(historique, maintenant = Date.now()) {
  const nouvelles = historique.transactions.filter((t) => !t.sauvegardee);
  if (!nouvelles.length) return 0;
  const depuis = historique.derniereSauvegarde || Math.min(...nouvelles.map((t) => t.date));
  return nouvelles.length >= RAPPEL_NOMBRE || maintenant - depuis >= RAPPEL_APRES ? nouvelles.length : 0;
}

/** Contenu du fichier d'export. */
export function exporter(historique, maintenant = Date.now()) {
  return JSON.stringify({
    application: 'TauxNet',
    contenu: 'historique',
    version: VERSION,
    exporteLe: new Date(maintenant).toISOString(),
    transactions: historique.transactions.map(({ sauvegardee, ...t }) => t),
  }, null, 2);
}

/** Note que les transactions exportées (ids) sont dans un fichier. */
export function marquerSauvegarde(storage, ids, maintenant = Date.now()) {
  const exportees = new Set(ids);
  return modifier(storage, (h) => {
    h.derniereSauvegarde = maintenant;
    for (const t of h.transactions) if (exportees.has(t.id)) t.sauvegardee = true;
  });
}

/**
 * Ajoute les transactions d'un fichier exporté. Celles déjà présentes ne changent pas.
 * Renvoie { ok: true, ajoutees, presentes, ignorees } ou { ok: false, raison: 'fichier' | 'version' | 'stockage' }.
 */
export function importer(storage, texte) {
  let data;
  try {
    data = JSON.parse(texte.replace(/^\ufeff/, ''));
  } catch {
    return { ok: false, raison: 'fichier' };
  }
  if (!estObjet(data) || data.application !== 'TauxNet' || data.contenu !== 'historique' || !Array.isArray(data.transactions)) {
    return { ok: false, raison: 'fichier' };
  }
  if (!VERSIONS_LUES.includes(data.version)) return { ok: false, raison: data.version > VERSION ? 'version' : 'fichier' };
  const bilan = { ok: true, ajoutees: 0, presentes: 0, ignorees: 0 };
  const ecrit = modifier(storage, (h) => {
    const connus = new Map(h.transactions.map((t) => [t.id, t]));
    for (const brute of data.transactions) {
      const t = lireTransaction(brute);
      if (!t) {
        bilan.ignorees += 1;
      } else if (connus.has(t.id)) {
        connus.get(t.id).sauvegardee = true;
        bilan.presentes += 1;
      } else {
        const ajoutee = { ...t, sauvegardee: true };
        connus.set(t.id, ajoutee);
        h.transactions.push(ajoutee);
        bilan.ajoutees += 1;
      }
    }
  });
  return ecrit ? bilan : { ok: false, raison: 'stockage' };
}
