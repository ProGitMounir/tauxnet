// Écran Historique : total, liste par jour, détail d'une transaction, export et import.

import { PAYS, SENS, deviseArrivee, deviseDepart, formaterDate, formaterMontant, formaterNombre, formaterPourcent, formaterTaux, trouverMoyen } from './core.js';
import {
  KEY, aSauvegarder, changerNote, estimationDe, exporter, filtrer, gainDe, importer, lire, marquerSauvegarde, remettre, supprimer, totaliser,
} from './historique.js';
import { $, DRAPEAUX, fermer, heureLisible, ligneDetail, navigateurStockage, ouvrir, panneauOuvert, presser, surIos } from './page.js';

const PAGE = 100; // lignes affichées d'un coup : au-delà, « Afficher plus »
const DELAI_ANNULER = 8000;
const CACHE_GAIN = '• • • •';
const ADRESSE = '#historique';
const TITRE = document.title;

let reglages;
let auChangement; // prévient l'écran de calcul (réglages modifiés, transaction supprimée)
let periode = 'mois';
let limite = PAGE;
let idOuvert = null;
let supprimee = null;
let minuterie = null;
let venuDuCalcul = false;
let defilementCalcul = 0;

/* ---------- Textes ---------- */

const jourSemaine = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const jourAnnee = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function titreDuJour(date) {
  const aujourdhui = new Date();
  const hier = new Date();
  hier.setDate(hier.getDate() - 1);
  if (date.toDateString() === aujourdhui.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === hier.toDateString()) return 'Hier';
  const texte = (date.getFullYear() === aujourdhui.getFullYear() ? jourSemaine : jourAnnee).format(date);
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

const pluriel = (n, un, plusieurs) => `${formaterNombre(n, 0)} ${n > 1 ? plusieurs : un}`;

/** « 1 000 MAD » dans la liste, « 1 000,50 MAD » s'il y a des centimes. */
function montantCourt(montant, devise) {
  const texte = formaterMontant(montant, devise);
  return devise === 'MAD' ? texte.replace(/,00(?=\u00a0MAD$)/, '') : texte;
}

const signer = (montant, devise) => `${montant < 0 ? '−\u00a0' : ''}${formaterMontant(Math.abs(montant), devise)}`;

function afficherSigne(t, devise) {
  if (reglages.masquerGain) return { texte: CACHE_GAIN, classe: 'inconnu' };
  const gain = gainDe(t);
  if (!gain) return { texte: 'Inconnu', classe: 'inconnu' };
  const montant = gain[devise];
  return { texte: `${montant < 0 ? '−' : '+'}\u00a0${formaterMontant(Math.abs(montant), devise)}`, classe: montant < 0 ? 'negatif' : 'positif' };
}

/* ---------- Affichage ---------- */

function element(balise, classe, texte) {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte !== undefined) e.textContent = texte;
  return e;
}

function drapeau(pays) {
  const e = element('span', 'drapeau');
  e.setAttribute('aria-hidden', 'true');
  e.innerHTML = DRAPEAUX[pays];
  return e;
}

function ligneTransaction(t) {
  const { depart, arrivee } = SENS[t.sens];
  const bouton = element('button', 'transaction');
  bouton.type = 'button';
  bouton.dataset.id = t.id;
  const texte = element('span', 'transaction-texte');
  const sous = element('span', 'transaction-sous');
  sous.append(
    drapeau(depart), element('span', '', '→'), drapeau(arrivee),
    element('span', 'transaction-note', heureLisible(new Date(t.date)) + (t.note ? ` · ${t.note}` : '')),
  );
  texte.append(
    element('strong', '', `${montantCourt(t.remis + t.fraisDepot, deviseDepart(t.sens))} → ${montantCourt(t.recu, deviseArrivee(t.sens))}`),
    sous,
  );
  const gain = afficherSigne(t, reglages.deviseHistorique);
  bouton.append(texte, element('span', `transaction-gain ${gain.classe}`, gain.texte));
  bouton.addEventListener('click', () => ouvrirDetail(t.id));
  return bouton;
}

function afficherListe(choisies) {
  const groupes = [];
  let titre = null;
  let boite = null;
  for (const t of choisies.slice(0, limite)) {
    const jour = titreDuJour(new Date(t.date));
    if (jour !== titre) {
      titre = jour;
      const groupe = element('section', 'jour');
      boite = element('div', 'jour-liste verre');
      groupe.append(element('h2', 'jour-titre', jour), boite);
      groupes.push(groupe);
    }
    boite.append(ligneTransaction(t));
  }
  $('liste-transactions').replaceChildren(...groupes);
  $('periode-vide').hidden = choisies.length > 0;
  $('afficher-plus').hidden = choisies.length <= limite;
}

function afficherTotal(choisies) {
  const devise = reglages.deviseHistorique;
  const masque = reglages.masquerGain;
  const { nombre, somme, estimation, sansTaux } = totaliser(choisies, devise);
  $('total-titre').textContent = masque ? 'Commissions masquées' : 'Vos commissions';
  $('total-valeur').textContent = masque ? '• • • • •' : signer(somme, devise);
  $('total-estimation').hidden = masque || sansTaux === nombre;
  $('total-estimation-valeur').textContent = signer(estimation, devise);
  $('total-estimation-valeur').className = estimation < 0 ? 'negatif' : '';
  const classe = masque ? 'inconnu' : somme < 0 ? 'negatif' : 'positif';
  $('total-valeur').className = `total-valeur ${classe}`;
  $('total-compte').textContent = pluriel(nombre, 'transaction', 'transactions') + (sansTaux ? `, dont ${formaterNombre(sansTaux, 0)} sans taux du jour` : '');
  presser('total-oeil', masque);
  $('total-oeil').setAttribute('aria-label', masque ? 'Afficher les commissions' : 'Masquer les commissions');
  for (const p of ['jour', 'mois', 'tout']) presser(`periode-${p}`, p === periode);
  presser('total-mad', devise === 'MAD');
  presser('total-fcfa', devise === 'XAF');
}

export function rendreHistorique() {
  if ($('vue-historique').hidden) return;
  const historique = lire(navigateurStockage);
  const { transactions } = historique;
  $('avis-historique').hidden = !historique.bloque;
  $('historique-vide').hidden = transactions.length > 0 || historique.bloque;
  $('historique-plein').hidden = transactions.length === 0;
  const rappel = aSauvegarder(historique);
  $('rappel-sauvegarde').hidden = !rappel;
  $('rappel-texte').textContent = rappel > 1
    ? `${formaterNombre(rappel, 0)} transactions ne sont pas encore sauvegardées.`
    : "1 transaction n'est pas encore sauvegardée.";
  if (!transactions.length) return;
  const choisies = filtrer(transactions, periode);
  afficherTotal(choisies);
  afficherListe(choisies);
}

/* ---------- Détail, note et suppression ---------- */

function nomMoyen(pays, id) {
  const moyen = trouverMoyen(pays, id);
  return moyen ? moyen.nom : 'autre moyen';
}

function ouvrirDetail(id) {
  const t = lire(navigateurStockage).transactions.find((x) => x.id === id);
  if (!t) {
    rendreHistorique(); // supprimée dans un autre onglet
    return;
  }
  idOuvert = id;
  const { depart, arrivee } = SENS[t.sens];
  const dDep = deviseDepart(t.sens);
  const dArr = deviseArrivee(t.sens);
  const date = new Date(t.date);
  const masque = reglages.masquerGain;
  const lignesGain = [];
  if (masque) {
    lignesGain.push(ligneDetail('Taux et commission', CACHE_GAIN, 'inconnu'));
  } else {
    const gain = gainDe(t);
    const estimation = estimationDe(t);
    const valeur = gain ? signer(gain[dDep], dDep) : 'Inconnu';
    const classe = !gain ? 'inconnu' : gain[dDep] < 0 ? 'negatif' : 'positif';
    if (t.commission === null) {
      lignesGain.push(ligneDetail(classe === 'negatif' ? 'Perte' : 'Votre gain', valeur, classe));
    } else {
      lignesGain.push(
        ligneDetail(`Votre commission (${formaterPourcent(t.pourcentage)})`, valeur, classe),
        ligneDetail('Gain estimé au taux du jour', estimation ? signer(estimation[dDep], dDep) : 'Inconnu', estimation && estimation[dDep] < 0 ? 'negatif' : ''),
      );
    }
  }
  $('titre-detail').textContent = `${PAYS[depart].nom} → ${PAYS[arrivee].nom}`;
  $('detail-date').textContent = `Le ${formaterDate(date)} à ${heureLisible(date)}`;
  $('detail-recu').textContent = formaterMontant(t.recu, dArr);
  $('detail-lignes').replaceChildren(
    ligneDetail('Donné par le client', formaterMontant(t.remis + t.fraisDepot, dDep)),
    ...(masque ? [] : [ligneDetail('Taux de change', formaterTaux(t.taux))]),
    ligneDetail('Taux du jour', t.reel ? `1\u00a0MAD = ${formaterNombre(t.reel, 2)}\u00a0FCFA` : 'Inconnu'),
    ligneDetail(`Frais de dépôt (${nomMoyen(depart, t.moyenDepart)})`, formaterMontant(t.fraisDepot, dDep)),
    ligneDetail(`Frais de retrait (${nomMoyen(arrivee, t.moyenArrivee)})`, formaterMontant(t.fraisRetrait, dArr)),
    ...lignesGain,
  );
  $('detail-note').value = t.note;
  $('detail-erreur').textContent = '';
  ouvrir($('detail'));
}

function cacherAnnuler() {
  clearTimeout(minuterie);
  supprimee = null;
  $('annonce-suppression').hidden = true;
}

function supprimerOuverte() {
  const t = lire(navigateurStockage).transactions.find((x) => x.id === idOuvert);
  if (t && !supprimer(navigateurStockage, t.id)) {
    $('detail-erreur').textContent = 'Suppression impossible : ce navigateur bloque le stockage.';
    return;
  }
  fermer($('detail'));
  if (!t) return;
  cacherAnnuler();
  supprimee = t;
  $('annonce-suppression').hidden = false;
  $('annuler-suppression').focus();
  minuterie = setTimeout(() => {
    const avaitLeFocus = document.activeElement === $('annuler-suppression');
    cacherAnnuler();
    if (avaitLeFocus) $('titre-historique').focus();
  }, DELAI_ANNULER);
  auChangement();
}

/* ---------- Export et import ---------- */

function messageSauvegarde(texte, erreur = false) {
  $('message-sauvegarde').textContent = texte;
  $('message-sauvegarde').classList.toggle('negatif', erreur);
}

function ouvrirSauvegarde() {
  const { derniereSauvegarde, transactions } = lire(navigateurStockage);
  $('derniere-sauvegarde').textContent = derniereSauvegarde ? formaterDate(new Date(derniereSauvegarde)) : 'Jamais';
  $('exporter').disabled = !transactions.length;
  messageSauvegarde('');
  ouvrir($('sauvegarde'));
}

function nomFichier() {
  const d = new Date();
  const deux = (n) => String(n).padStart(2, '0');
  return `tauxnet-historique-${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}.json`;
}

/** Télécharge le fichier. Sur iPhone, ouvre le menu de partage, d'où l'on choisit « Enregistrer dans Fichiers ». */
async function donnerFichier(texte, nom) {
  if (surIos() && typeof navigator.canShare === 'function') {
    const fichier = new File([texte], nom, { type: 'application/json' });
    if (navigator.canShare({ files: [fichier] })) {
      try {
        await navigator.share({ files: [fichier] });
        return true;
      } catch (erreur) {
        if (erreur && erreur.name === 'AbortError') return false;
      }
    }
  }
  const url = URL.createObjectURL(new Blob([texte], { type: 'application/json' }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

async function lancerExport() {
  const historique = lire(navigateurStockage);
  if (!historique.transactions.length) return;
  const nom = nomFichier();
  if (!(await donnerFichier(exporter(historique), nom))) return;
  marquerSauvegarde(navigateurStockage, historique.transactions.map((t) => t.id));
  $('derniere-sauvegarde').textContent = formaterDate(new Date());
  messageSauvegarde(`Fichier créé : ${nom}`);
  rendreHistorique();
}

const ERREURS_IMPORT = {
  fichier: "Ce fichier n'est pas un historique TauxNet.",
  version: 'Ce fichier vient d\'une version plus récente. Rechargez TauxNet, puis réessayez.',
  stockage: "Import impossible : ce navigateur bloque le stockage, ou l'espace est plein.",
};

async function lancerImport(event) {
  const champ = event.target;
  const fichier = champ.files && champ.files[0];
  if (!fichier) return;
  let bilan;
  try {
    bilan = importer(navigateurStockage, await fichier.text());
  } catch (erreur) {
    bilan = { ok: false, raison: 'fichier' };
  }
  champ.value = ''; // permet de choisir deux fois le même fichier
  if (!bilan.ok) {
    messageSauvegarde(ERREURS_IMPORT[bilan.raison], true);
    return;
  }
  const parties = [bilan.ajoutees ? pluriel(bilan.ajoutees, 'transaction ajoutée', 'transactions ajoutées') : 'Aucune nouvelle transaction'];
  if (bilan.presentes) parties.push(pluriel(bilan.presentes, 'déjà présente', 'déjà présentes'));
  if (bilan.ignorees) parties.push(pluriel(bilan.ignorees, 'illisible', 'illisibles'));
  messageSauvegarde(`${parties.join(', ')}.`);
  $('exporter').disabled = !lire(navigateurStockage).transactions.length;
  if (bilan.ajoutees) periode = 'tout'; // sinon d'anciennes transactions importées resteraient invisibles
  rendreHistorique();
}

/* ---------- Navigation : l'adresse #historique fait marcher le bouton Retour du téléphone ---------- */

function suivreAdresse() {
  const historique = location.hash === ADRESSE;
  if (historique !== $('vue-historique').hidden) return; // déjà le bon écran
  const voile = panneauOuvert();
  if (voile) fermer(voile);
  if (historique) defilementCalcul = window.scrollY;
  $('vue-calcul').hidden = historique;
  $('vue-historique').hidden = !historique;
  document.title = historique ? 'Historique · TauxNet' : TITRE;
  if (historique) {
    limite = PAGE;
    rendreHistorique();
    window.scrollTo(0, 0);
    $('titre-historique').focus({ preventScroll: true });
  } else {
    cacherAnnuler();
    auChangement();
    window.scrollTo(0, defilementCalcul);
    $('ouvrir-historique').focus({ preventScroll: true });
  }
}

function revenirAuCalcul(event) {
  event.preventDefault();
  if (venuDuCalcul) {
    venuDuCalcul = false;
    window.history.back();
  } else {
    window.history.replaceState(null, '', location.pathname + location.search);
    suivreAdresse();
  }
}

/** options : { reglages, auChangement }. auChangement est appelé quand l'écran de calcul doit se mettre à jour. */
export function preparerHistorique(options) {
  ({ reglages, auChangement } = options);

  $('ouvrir-historique').addEventListener('click', () => {
    venuDuCalcul = true;
  });
  $('retour-calcul').addEventListener('click', revenirAuCalcul);
  $('faire-calcul').addEventListener('click', revenirAuCalcul);
  window.addEventListener('hashchange', suivreAdresse);

  for (const p of ['jour', 'mois', 'tout']) {
    $(`periode-${p}`).addEventListener('click', () => {
      periode = p;
      limite = PAGE;
      rendreHistorique();
    });
  }
  for (const [id, devise] of [['total-mad', 'MAD'], ['total-fcfa', 'XAF']]) {
    $(id).addEventListener('click', () => {
      reglages.deviseHistorique = devise;
      auChangement();
      rendreHistorique();
    });
  }
  $('total-oeil').addEventListener('click', () => {
    reglages.masquerGain = !reglages.masquerGain;
    auChangement();
    rendreHistorique();
  });
  $('afficher-plus').addEventListener('click', () => {
    limite += PAGE;
    rendreHistorique();
  });

  $('detail-note').addEventListener('input', () => {
    const ok = changerNote(navigateurStockage, idOuvert, $('detail-note').value);
    $('detail-erreur').textContent = ok ? '' : "La note n'a pas pu être enregistrée.";
  });
  $('supprimer').addEventListener('click', supprimerOuverte);
  $('detail').addEventListener('ferme', () => {
    rendreHistorique();
    const ligne = document.querySelector(`.transaction[data-id="${idOuvert}"]`);
    if (ligne) ligne.focus();
    idOuvert = null;
  });
  $('annuler-suppression').addEventListener('click', () => {
    if (supprimee) remettre(navigateurStockage, supprimee);
    cacherAnnuler();
    rendreHistorique();
    $('titre-historique').focus();
  });

  $('ouvrir-sauvegarde').addEventListener('click', ouvrirSauvegarde);
  $('rappel-sauvegarder').addEventListener('click', ouvrirSauvegarde);
  $('exporter').addEventListener('click', lancerExport);
  $('importer').addEventListener('click', () => $('fichier-import').click());
  $('fichier-import').addEventListener('change', lancerImport);

  // Un autre onglet a modifié l'historique.
  window.addEventListener('storage', (event) => {
    if (event.key === KEY || event.key === null) rendreHistorique();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') rendreHistorique(); // le jour a pu changer
  });
  suivreAdresse();
}
