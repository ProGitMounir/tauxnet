// Règles pures du calcul : aucun accès à la page, au réseau ni au stockage.
// Tous les taux s'écrivent en FCFA pour 1 MAD.

/** Le franc CFA (XAF) est fixé à l'euro. */
export const XAF_PAR_EUR = 655.957;

export const DEVISES = {
  MAD: { code: 'MAD', decimales: 2 },
  XAF: { code: 'FCFA', decimales: 0 },
};

export const PAYS = {
  MA: { nom: 'Maroc', devise: 'MAD' },
  CM: { nom: 'Cameroun', devise: 'XAF' },
};

export const SENS = {
  'ma-cm': { depart: 'MA', arrivee: 'CM' },
  'cm-ma': { depart: 'CM', arrivee: 'MA' },
};

export const MODES = ['envoi', 'reception'];

/** Moyens de paiement par pays. Un moyen « gratuit » n'a jamais de frais. */
export const MOYENS = {
  MA: [
    { id: 'especes', nom: 'Espèces', gratuit: true },
    { id: 'meme-banque', nom: 'Même banque', gratuit: true },
    { id: 'autre-banque', nom: 'Autre banque' },
    { id: 'wafacash', nom: 'Wafacash' },
    { id: 'cash-plus', nom: 'Cash Plus' },
  ],
  CM: [
    { id: 'especes', nom: 'Espèces', gratuit: true },
    { id: 'orange-money', nom: 'Orange Money' },
    { id: 'mtn-momo', nom: 'MTN MoMo' },
    { id: 'banque', nom: 'Banque' },
  ],
};

export const SANS_FRAIS = Object.freeze({ pourcent: 0, fixe: 0 });

export const ERREURS = {
  montant: 'Saisissez un montant supérieur à 0.',
  montantIllisible: 'Montant non reconnu. Séparez les milliers par des espaces : 100 000 ou 1 700,50.',
  taux: 'Saisissez un taux supérieur à 0.',
  pourcent: 'Le pourcentage doit être compris entre 0 et 100.',
  fraisNegatifs: 'Les frais ne peuvent pas être négatifs.',
  fraisTrop: 'Les frais doivent être inférieurs à 100 %.',
  fraisDepassent: 'Les frais dépassent le montant.',
};

const estPositif = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const estPositifOuNul = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

export const deviseDepart = (sens) => PAYS[SENS[sens].depart].devise;
export const deviseArrivee = (sens) => PAYS[SENS[sens].arrivee].devise;

export function trouverMoyen(pays, id) {
  return MOYENS[pays].find((moyen) => moyen.id === id) || null;
}

/**
 * Lit un nombre saisi en français ou en anglais : « 1 000,50 », « 1000.5 », « 60 ».
 * Renvoie NaN si le texte n'est pas un nombre clair.
 */
export function lireNombre(texte) {
  if (typeof texte === 'number') return texte;
  if (typeof texte !== 'string') return NaN;
  const propre = texte.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(propre)) return NaN;
  return Number(propre);
}

/**
 * Lit un montant d'argent : comme lireNombre, mais refuse plus de 2 décimales.
 * « 100.000 » ou « 1,000 » sont souvent des milliers : on les refuse plutôt que de lire 100 ou 1.
 */
export function lireMontantSaisi(texte) {
  const nombre = lireNombre(texte);
  if (typeof texte === 'string' && /[.,]\d{3,}$/.test(texte.replace(/[\s\u00a0\u202f]/g, ''))) return NaN;
  return nombre;
}

/** Taux réel (FCFA pour 1 MAD) à partir du nombre de MAD pour 1 euro. */
export function tauxReel(madParEur) {
  return estPositif(madParEur) ? XAF_PAR_EUR / madParEur : null;
}

/**
 * Taux de l'intermédiaire.
 * reglage : { mode: 'fixe', valeur } ou { mode: 'pourcent', valeur }.
 * En pourcentage, le signe dépend du sens : le client reçoit moins de FCFA (Maroc → Cameroun)
 * ou paie plus de FCFA (Cameroun → Maroc). Renvoie null si le taux ne peut pas être calculé.
 */
export function tauxIntermediaire(reglage, sens, reel) {
  if (!reglage) return null;
  if (reglage.mode === 'fixe') return estPositif(reglage.valeur) ? reglage.valeur : null;
  if (reglage.mode === 'pourcent') {
    const x = reglage.valeur;
    if (!estPositifOuNul(x) || x >= 100 || !estPositif(reel)) return null;
    return sens === 'ma-cm' ? reel * (1 - x / 100) : reel * (1 + x / 100);
  }
  return null;
}

/** Erreur d'un réglage de frais, ou null s'il est valide. */
export function erreurFrais(frais) {
  if (!estPositifOuNul(frais.pourcent) || !estPositifOuNul(frais.fixe)) return ERREURS.fraisNegatifs;
  if (frais.pourcent >= 100) return ERREURS.fraisTrop;
  return null;
}

/** Frais sur un montant : pourcentage et/ou montant fixe. */
export function calculerFrais(montant, frais) {
  return (montant * frais.pourcent) / 100 + frais.fixe;
}

const convertir = (montant, sens, taux) => (sens === 'ma-cm' ? montant * taux : montant / taux);
const convertirInverse = (montant, sens, taux) => (sens === 'ma-cm' ? montant / taux : montant * taux);

/**
 * Calcule un transfert.
 * - mode 'envoi' : montant = ce que le client remet à l'intermédiaire (devise de départ) ;
 * - mode 'reception' : montant = ce que le destinataire doit recevoir net (devise d'arrivée).
 * Les frais sont toujours payés par le client. Aucun arrondi : seul l'affichage arrondit.
 */
export function calculer({ sens, mode, montant, taux, reel = null, fraisDepart = SANS_FRAIS, fraisArrivee = SANS_FRAIS }) {
  if (!SENS[sens] || !MODES.includes(mode)) throw new Error('Sens ou mode inconnu');
  if (!estPositif(montant)) return { ok: false, erreur: ERREURS.montant };
  if (!estPositif(taux)) return { ok: false, erreur: ERREURS.taux };
  const erreur = erreurFrais(fraisDepart) || erreurFrais(fraisArrivee);
  if (erreur) return { ok: false, erreur };

  let remis;
  let converti;
  if (mode === 'envoi') {
    remis = montant;
    converti = convertir(remis, sens, taux);
  } else {
    converti = (montant + fraisArrivee.fixe) / (1 - fraisArrivee.pourcent / 100);
    remis = convertirInverse(converti, sens, taux);
  }

  const fraisRetrait = calculerFrais(converti, fraisArrivee);
  const recu = converti - fraisRetrait;
  if (recu <= 0) return { ok: false, erreur: ERREURS.fraisDepassent };
  const fraisDepot = calculerFrais(remis, fraisDepart);

  return {
    ok: true,
    sens,
    mode,
    taux,
    reel: estPositif(reel) ? reel : null,
    remis,
    fraisDepot,
    totalPaye: remis + fraisDepot,
    converti,
    fraisRetrait,
    recu,
    gain: calculerGain(sens, remis, taux, reel),
  };
}

/**
 * Gain de l'intermédiaire : seulement l'écart de taux, les frais vont aux opérateurs.
 * montant : dans la devise d'arrivée ; equivalent : dans la devise de départ.
 * Renvoie null sans taux réel. Un montant négatif est une perte.
 */
export function calculerGain(sens, remis, taux, reel) {
  if (!estPositif(reel)) return null;
  if (sens === 'ma-cm') {
    const montant = remis * (reel - taux);
    return { montant, equivalent: montant / reel, perte: montant < 0 };
  }
  const montant = remis * (1 / reel - 1 / taux);
  return { montant, equivalent: montant * reel, perte: montant < 0 };
}

const formateurs = {};
function formateur(minimum, maximum) {
  const cle = `${minimum}-${maximum}`;
  if (!formateurs[cle]) {
    formateurs[cle] = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: minimum, maximumFractionDigits: maximum });
  }
  return formateurs[cle];
}

/** Nombre au format français, avec espaces insécables entre les milliers. */
export function formaterNombre(nombre, minimum, maximum = minimum) {
  const texte = formateur(minimum, maximum).format(nombre === 0 ? 0 : nombre);
  // Évite « -0 » quand un petit nombre négatif s'arrondit à zéro.
  return /^-0([,.]0*)?$/.test(texte) ? texte.slice(1) : texte;
}

/** « 1 700,68 MAD », « 100 000 FCFA ». */
export function formaterMontant(montant, devise) {
  const { code, decimales } = DEVISES[devise];
  return `${formaterNombre(montant, decimales)}\u00a0${code}`;
}

/** « 1 MAD = 60 FCFA », jusqu'à 3 décimales. */
export function formaterTaux(taux) {
  return `1\u00a0MAD = ${formaterNombre(taux, 0, 3)}\u00a0FCFA`;
}

const formateurDate = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** « 20/12/2026 ». */
export function formaterDate(date) {
  return formateurDate.format(date);
}

/**
 * Texte envoyé au client par le menu de partage. Il ne contient jamais le gain.
 * noms : { depart, arrivee } = noms des moyens de paiement, pour libeller les frais.
 */
export function texteDePartage(resultat, noms, date) {
  const { sens } = resultat;
  const depart = deviseDepart(sens);
  const arrivee = deviseArrivee(sens);
  const lignes = [
    `Transfert ${PAYS[SENS[sens].depart].nom} → ${PAYS[SENS[sens].arrivee].nom}`,
    `Vous donnez : ${formaterMontant(resultat.totalPaye, depart)}`,
    `Taux : ${formaterTaux(resultat.taux)}`,
  ];
  if (resultat.fraisDepot > 0) {
    lignes.push(`Frais de dépôt (${noms.depart}) : ${formaterMontant(resultat.fraisDepot, depart)}`);
  }
  if (resultat.fraisRetrait > 0) {
    lignes.push(`Frais de retrait (${noms.arrivee}) : ${formaterMontant(resultat.fraisRetrait, arrivee)}`);
  }
  lignes.push(`Montant net reçu : ${formaterMontant(resultat.recu, arrivee)}`, `Le ${formaterDate(date)}`);
  return lignes.join('\n');
}
