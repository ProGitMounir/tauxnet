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

/** Taux de change proposé au départ, en FCFA pour 1 MAD. Chaque intermédiaire peut le modifier. */
export const TAUX_DEFAUT = 60;

export const SANS_FRAIS = Object.freeze({ pourcent: 0, fixe: 0 });

export const ERREURS = {
  montant: 'Saisissez un montant supérieur à 0.',
  montantIllisible: 'Montant non reconnu. Séparez les milliers par des espaces : 100 000 ou 1 700,50.',
  taux: 'Saisissez un taux supérieur à 0.',
  commission: 'La commission doit être comprise entre 0 et 100 %.',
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

/** Taux du jour (FCFA pour 1 MAD) à partir du nombre de MAD pour 1 euro. */
export function tauxReel(madParEur) {
  return estPositif(madParEur) ? XAF_PAR_EUR / madParEur : null;
}

/** Le taux saisi s'écarte-t-il de plus de 10 % du taux du jour ? Souvent une faute de frappe : 6 ou 600 au lieu de 60. */
export function tauxSuspect(taux, reel) {
  return estPositif(taux) && estPositif(reel) && Math.abs(taux / reel - 1) > 0.1;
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
 * pourcentage : commission de l'intermédiaire, calculée sur ce montant annoncé, dans la devise de départ.
 * Elle est retirée de ce que le client envoie, ou ajoutée à ce qu'il donne quand il veut un montant net.
 * Les frais des opérateurs sont à part, toujours payés par le client, et ne portent pas de commission.
 * Le taux du jour (reel) sert seulement à l'estimation. Aucun arrondi : seul l'affichage arrondit.
 */
export function calculer({ sens, mode, montant, taux, pourcentage = 0, reel = null, fraisDepart = SANS_FRAIS, fraisArrivee = SANS_FRAIS }) {
  if (!SENS[sens] || !MODES.includes(mode)) throw new Error('Sens ou mode inconnu');
  if (!estPositif(montant)) return { ok: false, erreur: ERREURS.montant };
  if (!estPositif(taux)) return { ok: false, erreur: ERREURS.taux };
  if (!estPositifOuNul(pourcentage) || pourcentage >= 100) return { ok: false, erreur: ERREURS.commission };
  const erreur = erreurFrais(fraisDepart) || erreurFrais(fraisArrivee);
  if (erreur) return { ok: false, erreur };

  let remis;
  let converti;
  let commission;
  if (mode === 'envoi') {
    remis = montant;
    commission = (remis * pourcentage) / 100;
    converti = convertir(remis - commission, sens, taux);
  } else {
    commission = (convertirInverse(montant, sens, taux) * pourcentage) / 100;
    converti = (montant + fraisArrivee.fixe) / (1 - fraisArrivee.pourcent / 100);
    remis = convertirInverse(converti, sens, taux) + commission;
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
    pourcentage,
    commission,
    converti,
    fraisRetrait,
    recu,
    estimation: estimerGain(sens, remis, converti, reel),
  };
}

/**
 * Gain estimé au taux du jour, dans la devise de départ : ce que l'intermédiaire garde, moins ce que
 * lui coûte le montant converti s'il l'achète à ce taux. Négatif : perte. Null sans taux du jour.
 */
export function estimerGain(sens, remis, converti, reel) {
  return estPositif(reel) ? remis - convertirInverse(converti, sens, reel) : null;
}

/** Montant de la devise de départ exprimé dans les deux devises, au taux donné. */
export function dansLesDeuxDevises(sens, montant, taux) {
  return sens === 'ma-cm' ? { MAD: montant, XAF: montant * taux } : { MAD: montant / taux, XAF: montant };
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

/** « 3 % », « 2,5 % ». */
export function formaterPourcent(pourcentage) {
  return `${formaterNombre(pourcentage, 0, 2)}\u00a0%`;
}

const formateurDate = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** « 20/12/2026 ». */
export function formaterDate(date) {
  return formateurDate.format(date);
}

/**
 * Texte envoyé au client par le menu de partage. Il ne contient jamais l'estimation du gain.
 * masquer : retire aussi le taux et la commission.
 * noms : { depart, arrivee } = noms des moyens de paiement, pour libeller les frais.
 */
export function texteDePartage(resultat, noms, date, masquer = false) {
  const { sens } = resultat;
  const depart = deviseDepart(sens);
  const arrivee = deviseArrivee(sens);
  const lignes = [
    `Transfert ${PAYS[SENS[sens].depart].nom} → ${PAYS[SENS[sens].arrivee].nom}`,
    `Vous donnez : ${formaterMontant(resultat.totalPaye, depart)}`,
  ];
  if (!masquer) {
    lignes.push(`Taux : ${formaterTaux(resultat.taux)}`);
    if (resultat.commission > 0) {
      lignes.push(`Commission (${formaterPourcent(resultat.pourcentage)}) : ${formaterMontant(resultat.commission, depart)}`);
    }
  }
  if (resultat.fraisDepot > 0) {
    lignes.push(`Frais de dépôt (${noms.depart}) : ${formaterMontant(resultat.fraisDepot, depart)}`);
  }
  if (resultat.fraisRetrait > 0) {
    lignes.push(`Frais de retrait (${noms.arrivee}) : ${formaterMontant(resultat.fraisRetrait, arrivee)}`);
  }
  lignes.push(`Montant net reçu : ${formaterMontant(resultat.recu, arrivee)}`, `Le ${formaterDate(date)}`);
  return lignes.join('\n');
}
