// Écran de calcul : lit les saisies, appelle core.js, affiche le résultat, gère réglages et partage.

import {
  ERREURS, MOYENS, PAYS, SENS,
  calculer, dansLesDeuxDevises, deviseArrivee, deviseDepart, formaterMontant, formaterNombre, formaterPourcent, formaterTaux,
  lireMontantSaisi, lireNombre, tauxSuspect, texteDePartage, trouverMoyen,
} from './core.js';
import { choisirTaux, doitActualiser, recupererTaux } from './taux.js';
import { fraisDuMoyen, load, save, stockageDisponible } from './storage.js';
import { copier, lienWhatsapp, partager } from './partage.js';
import { ajouter, changerNote, lire } from './historique.js';
import { preparerHistorique } from './ecran-historique.js';
import { $, DRAPEAUX, brancherPanneaux, fermer, heureLisible, ligneDetail, navigateurStockage, ouvrir, presser, surIos } from './page.js';

const reglages = load(navigateurStockage);
const stockageOk = stockageDisponible(navigateurStockage);
let chargementTaux = false;
let dernierResultat = null;
let idEnregistre = null; // transaction déjà enregistrée pour le résultat affiché
// Saisie illisible : la valeur mémorisée reste intacte, mais le calcul s'arrête.
const saisieInvalide = { change: false, commission: false };

const enTexte = (nombre) => (typeof nombre === 'number' ? String(nombre).replace('.', ',') : '');
const enregistrer = () => save(reglages, navigateurStockage);
const pays = () => SENS[reglages.sens];

/* ---------- Taux du jour ---------- */

const jour = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' });

function dateLisible(ms) {
  const date = new Date(ms);
  const memeJour = date.toDateString() === new Date().toDateString();
  return `${memeJour ? "aujourd'hui" : `le ${jour.format(date)}`} à ${heureLisible(date)}`;
}

function afficherTauxDuJour(choix) {
  const indisponible = choix.reel === null && !chargementTaux;
  $('taux-reel').classList.toggle('indisponible', indisponible);
  if (choix.reel === null) {
    $('taux-reel-titre').textContent = chargementTaux ? 'Taux du jour, pour information' : 'Taux du jour indisponible';
    $('taux-reel-valeur').textContent = chargementTaux ? 'Chargement…' : 'Votre calcul reste juste.';
    $('taux-reel-date').textContent = '';
    return;
  }
  $('taux-reel-titre').textContent = 'Taux du jour, pour information';
  $('taux-reel-valeur').textContent = `1\u00a0MAD = ${formaterNombre(choix.reel, 2)}\u00a0FCFA`;
  $('taux-reel-date').textContent = `${choix.aJour ? 'Mis à jour' : 'Pas à jour : dernier taux'}\n${dateLisible(choix.date)}`;
}

async function actualiserTaux() {
  if (chargementTaux || !doitActualiser(reglages.cacheTaux)) return;
  chargementTaux = true;
  rendre();
  const taux = await recupererTaux(typeof fetch === 'function' ? fetch.bind(window) : null);
  chargementTaux = false;
  if (taux) {
    reglages.cacheTaux = taux;
    enregistrer();
  }
  rendre();
}

/* ---------- Moyens de paiement et frais ---------- */

function libelleMoyen(codePays, moyen) {
  if (moyen.gratuit) return `${moyen.nom} · sans frais`;
  const frais = fraisDuMoyen(reglages, codePays, moyen.id);
  const parts = [];
  if (frais.pourcent) parts.push(formaterPourcent(frais.pourcent));
  if (frais.fixe) parts.push(formaterMontant(frais.fixe, PAYS[codePays].devise));
  return `${moyen.nom} · ${parts.length ? parts.join(' + ') : 'frais à régler'}`;
}

function remplirMoyens(select, codePays, choisi) {
  select.replaceChildren(...MOYENS[codePays].map((moyen) => {
    const option = document.createElement('option');
    option.value = moyen.id;
    option.textContent = libelleMoyen(codePays, moyen);
    option.selected = moyen.id === choisi;
    return option;
  }));
}

function construireListeFrais() {
  const liste = $('liste-frais');
  liste.replaceChildren();
  for (const codePays of ['MA', 'CM']) {
    for (const moyen of MOYENS[codePays]) {
      if (moyen.gratuit) continue;
      const frais = reglages.frais[codePays][moyen.id];
      const ligne = document.createElement('div');
      ligne.className = 'ligne-frais';
      const nom = document.createElement('span');
      nom.className = 'nom-frais';
      nom.append(moyen.nom, ' ');
      const nomPays = document.createElement('span');
      nomPays.textContent = `· ${PAYS[codePays].nom}`;
      nom.append(nomPays);
      ligne.append(
        nom,
        champFrais(codePays, moyen, 'pourcent', '%', `${moyen.nom}, pourcentage`, frais.pourcent),
        champFrais(codePays, moyen, 'fixe', PAYS[codePays].devise, `${moyen.nom}, montant fixe`, frais.fixe),
      );
      liste.append(ligne);
    }
  }
}

function champFrais(codePays, moyen, cle, unite, libelle, valeur) {
  const champ = document.createElement('div');
  champ.className = 'champ';
  const input = document.createElement('input');
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.name = `frais-${codePays}-${moyen.id}-${cle}`;
  input.setAttribute('aria-label', libelle);
  input.value = enTexte(valeur);
  input.placeholder = '0';
  const suffixe = document.createElement('span');
  suffixe.className = 'devise';
  suffixe.textContent = unite;
  champ.append(input, suffixe);
  input.addEventListener('input', () => {
    const lire = cle === 'fixe' ? lireMontantSaisi : lireNombre;
    const nombre = input.value.trim() === '' ? 0 : lire(input.value);
    const valide = Number.isFinite(nombre) && nombre >= 0 && (cle !== 'pourcent' || nombre < 100);
    champ.classList.toggle('invalide', !valide);
    input.setAttribute('aria-invalid', String(!valide));
    if (!valide) return;
    reglages.frais[codePays][moyen.id][cle] = nombre;
    enregistrer();
    rendre();
  });
  return champ;
}

/* ---------- Saisies ---------- */

/** Remet dans un champ la valeur mémorisée pour ce sens. */
function remplirChamp(cle) {
  const valeur = reglages[cle][reglages.sens];
  $(cle).value = cle === 'commission' && valeur === 0 ? '' : enTexte(valeur); // le champ vide montre « 0 » en grisé
  marquerChamp(cle, false);
}

function marquerChamp(cle, invalide) {
  saisieInvalide[cle] = invalide;
  $(cle).closest('.champ').classList.toggle('invalide', invalide);
  $(cle).setAttribute('aria-invalid', String(invalide));
}

function remplirChampsDuSens() {
  const { depart, arrivee } = pays();
  $('drapeau-depart').innerHTML = DRAPEAUX[depart];
  $('drapeau-arrivee').innerHTML = DRAPEAUX[arrivee];
  $('nom-depart').textContent = PAYS[depart].nom;
  $('nom-arrivee').textContent = PAYS[arrivee].nom;
  $('libelle-depart').textContent = `Dépôt au ${PAYS[depart].nom}`;
  $('libelle-arrivee').textContent = `Retrait au ${PAYS[arrivee].nom}`;
  remplirChamp('change');
  remplirChamp('commission');
}

function lireMontant() {
  const texte = $('montant').value.trim();
  if (texte === '') return { vide: true };
  const nombre = lireMontantSaisi(texte);
  if (!Number.isFinite(nombre)) return { erreur: ERREURS.montantIllisible };
  return nombre > 0 ? { nombre } : { erreur: ERREURS.montant };
}

/* ---------- Affichage ---------- */

function rendre() {
  const sens = reglages.sens;
  const { depart, arrivee } = pays();
  const dDep = deviseDepart(sens);
  const dArr = deviseArrivee(sens);
  const envoi = reglages.mode === 'envoi';
  const choix = choisirTaux(reglages.cacheTaux);
  const reel = choix.reel;
  afficherTauxDuJour(choix);
  $('avis-commission').hidden = !reglages.avisCommission;
  $('avis-stockage').hidden = stockageOk;
  $('masquer-gain').checked = reglages.masquerGain;

  // Mode et montant
  presser('mode-envoi', envoi);
  presser('mode-reception', !envoi);
  $('libelle-montant').textContent = envoi ? 'Le client remet' : 'Il doit recevoir, net';
  $('devise-montant').textContent = DEVISE_AFFICHEE[envoi ? dDep : dArr];
  const montant = lireMontant();
  $('erreur-montant').textContent = montant.erreur || '';
  $('montant').closest('.champ').classList.toggle('invalide', Boolean(montant.erreur));
  $('montant').setAttribute('aria-invalid', String(Boolean(montant.erreur)));

  // Taux de change et commission
  const taux = saisieInvalide.change ? null : reglages.change[sens];
  const pourcentage = saisieInvalide.commission ? null : reglages.commission[sens];
  const saisieOk = taux !== null && pourcentage !== null;
  $('champs-taux').hidden = reglages.masquerGain;
  $('taux-masque').hidden = !reglages.masquerGain;
  $('alerte-taux').textContent = tauxSuspect(taux, reel) ? `Vérifiez votre taux : il est loin du taux du jour (${formaterNombre(reel, 2)}).` : '';
  let aideTaux = `${envoi ? 'La commission est retirée du montant envoyé.' : 'La commission est ajoutée à ce que le client donne.'} Taux et commission mémorisés pour ce sens.`;
  if (saisieInvalide.change) aideTaux = 'Taux non reconnu. Exemple : 60 ou 59,5.';
  else if (saisieInvalide.commission) aideTaux = 'Commission entre 0 et 100 %. Exemple : 3.';
  $('aide-taux').textContent = aideTaux;

  // Frais
  const { depart: idDep, arrivee: idArr } = reglages.moyens[sens];
  remplirMoyens($('moyen-depart'), depart, idDep);
  remplirMoyens($('moyen-arrivee'), arrivee, idArr);

  // Calcul
  let resultat = null;
  let erreurCalcul = '';
  if (montant.nombre && saisieOk) {
    resultat = calculer({
      sens, mode: reglages.mode, montant: montant.nombre, taux, pourcentage, reel,
      fraisDepart: fraisDuMoyen(reglages, depart, idDep),
      fraisArrivee: fraisDuMoyen(reglages, arrivee, idArr),
    });
    if (!resultat.ok) {
      erreurCalcul = resultat.erreur;
      resultat = null;
    }
  }
  if (erreurCalcul) $('erreur-montant').textContent = erreurCalcul;

  $('resultat-plein').hidden = !resultat;
  $('resultat-vide').hidden = Boolean(resultat);
  $('partager').disabled = !resultat;
  if (!sameResult(resultat)) {
    reinitialiserPartage();
    idEnregistre = null;
  }
  dernierResultat = resultat;
  afficherEnregistrement();

  if (!resultat) {
    let aide = "Saisissez le montant : le résultat s'affiche ici.";
    if (montant.erreur || erreurCalcul) aide = 'Corrigez la saisie pour voir le résultat.';
    else if (montant.nombre && !saisieOk) aide = saisieInvalide.change ? 'Saisissez votre taux de change.' : 'Corrigez votre commission.';
    $('aide-resultat').textContent = aide;
    return;
  }

  $('libelle-principal').textContent = envoi ? 'Il reçoit, net' : 'Le client vous donne';
  $('valeur-principale').textContent = envoi ? formaterMontant(resultat.recu, dArr) : formaterMontant(resultat.totalPaye, dDep);
  $('libelle-secondaire').textContent = envoi ? 'Le client vous donne' : 'Il reçoit, net';
  $('valeur-secondaire').textContent = envoi ? formaterMontant(resultat.totalPaye, dDep) : formaterMontant(resultat.recu, dArr);
  $('details').replaceChildren(
    ...(reglages.masquerGain ? [] : [ligneDetail('Taux de change', formaterTaux(taux))]),
    ligneDetail(`Frais de dépôt (${trouverMoyen(depart, idDep).nom})`, formaterMontant(resultat.fraisDepot, dDep)),
    ligneDetail(`Frais de retrait (${trouverMoyen(arrivee, idArr).nom})`, formaterMontant(resultat.fraisRetrait, dArr)),
  );
  afficherCommission(resultat, dArr, dDep);
}

const DEVISE_AFFICHEE = { MAD: 'MAD', XAF: 'FCFA' };

function afficherCommission(resultat, dArr, dDep) {
  const masque = reglages.masquerGain;
  const { commission, estimation } = resultat;
  $('gain').classList.toggle('neutre', masque);
  presser('basculer-gain', masque);
  $('basculer-gain').setAttribute('aria-label', masque ? 'Afficher la commission' : 'Masquer la commission');
  $('gain-libelle').textContent = masque ? 'Commission masquée' : `Votre commission (${formaterPourcent(resultat.pourcentage)})`;
  $('gain-valeur').textContent = masque ? '• • • • •' : formaterMontant(commission, dDep);
  $('gain-equivalent').textContent = masque || !commission
    ? '' : `≈ ${formaterMontant(dansLesDeuxDevises(resultat.sens, commission, resultat.taux)[dArr], dArr)}`;
  $('estimation').hidden = masque || estimation === null;
  if (estimation === null) return;
  // Un écart de moins d'un centime (arrondi des calculs) n'est pas une perte.
  const perte = estimation < -0.005;
  $('estimation-libelle').textContent = perte ? 'Perte estimée au taux du jour :' : 'Gain estimé au taux du jour :';
  $('estimation-valeur').textContent = `${perte ? '−\u00a0' : ''}${formaterMontant(Math.abs(estimation), dDep)}`;
  $('estimation-valeur').classList.toggle('negatif', perte);
}

/* ---------- Partage ---------- */

function sameResult(r) {
  const a = dernierResultat;
  if (!a || !r) return false;
  return a.sens === r.sens && a.totalPaye === r.totalPaye && a.recu === r.recu && a.taux === r.taux && a.commission === r.commission;
}

function reinitialiserPartage() {
  $('partager').classList.remove('partage-fait');
  $('texte-partager').textContent = 'Partager';
  $('confirmation').textContent = '';
  $('copier').textContent = 'Copier le texte';
}

function texteRecap() {
  const { depart, arrivee } = pays();
  const { depart: idDep, arrivee: idArr } = reglages.moyens[reglages.sens];
  return texteDePartage(dernierResultat, { depart: trouverMoyen(depart, idDep).nom, arrivee: trouverMoyen(arrivee, idArr).nom }, new Date(), reglages.masquerGain);
}

function marquerPartage(message) {
  $('partager').classList.add('partage-fait');
  $('texte-partager').textContent = 'Partagé';
  $('confirmation').textContent = message;
}

const precision = () => (reglages.masquerGain ? ', sans taux ni commission.' : '.');

async function lancerPartage() {
  if (!dernierResultat) return;
  const texte = texteRecap();
  const issue = await partager(texte);
  if (issue === 'partage') marquerPartage(`Récapitulatif partagé${precision()}`);
  if (issue === 'secours') {
    $('recap').value = texte;
    $('lien-whatsapp').href = lienWhatsapp(texte);
    ouvrir($('secours'));
  }
}

/* ---------- Enregistrement dans l'historique ---------- */

function afficherEnregistrement() {
  const fait = Boolean(idEnregistre);
  $('enregistrer').disabled = !dernierResultat || fait;
  $('enregistrer').classList.toggle('partage-fait', fait);
  $('texte-enregistrer').textContent = fait ? 'Enregistré' : 'Enregistrer';
  $('confirmation-historique').hidden = !fait;
  $('erreur-enregistrer').textContent = '';
}

function enregistrerTransaction() {
  if (!dernierResultat || idEnregistre) return;
  const transaction = ajouter(navigateurStockage, dernierResultat, reglages.moyens[reglages.sens]);
  if (!transaction) {
    $('erreur-enregistrer').textContent = "Enregistrement impossible : ce navigateur bloque le stockage, ou l'espace est plein.";
    return;
  }
  idEnregistre = transaction.id;
  $('confirmation').textContent = '';
  afficherEnregistrement();
  $('ajouter-note').focus(); // le bouton « Enregistrer » vient d'être désactivé
}

function ouvrirNote() {
  const transaction = lire(navigateurStockage).transactions.find((t) => t.id === idEnregistre);
  $('note').value = transaction ? transaction.note : '';
  $('erreur-note').textContent = '';
  ouvrir($('feuille-note'));
  $('note').focus();
}

function validerNote(event) {
  event.preventDefault();
  if (!changerNote(navigateurStockage, idEnregistre, $('note').value)) {
    $('erreur-note').textContent = "La note n'a pas pu être enregistrée.";
    return;
  }
  fermer($('feuille-note'));
}

/** L'écran Historique a changé un réglage ou supprimé une transaction. */
function apresHistorique() {
  if (idEnregistre && !lire(navigateurStockage).transactions.some((t) => t.id === idEnregistre)) idEnregistre = null;
  enregistrer();
  rendre();
}

/* ---------- Événements ---------- */

function brancher() {
  $('montant').addEventListener('input', rendre);

  $('inverser').addEventListener('click', () => {
    reglages.sens = reglages.sens === 'ma-cm' ? 'cm-ma' : 'ma-cm';
    $('inverser').classList.toggle('tourne');
    $('montant').value = '';
    remplirChampsDuSens();
    enregistrer();
    rendre();
  });

  for (const [id, mode] of [['mode-envoi', 'envoi'], ['mode-reception', 'reception']]) {
    $(id).addEventListener('click', () => {
      if (reglages.mode === mode) return;
      reglages.mode = mode;
      $('montant').value = '';
      enregistrer();
      rendre();
      $('montant').focus();
    });
  }

  for (const cle of ['change', 'commission']) {
    $(cle).addEventListener('input', () => {
      const texte = $(cle).value.trim();
      const nombre = cle === 'commission' && texte === '' ? 0 : lireNombre(texte);
      const valide = cle === 'change' ? nombre > 0 : nombre >= 0 && nombre < 100;
      marquerChamp(cle, !valide);
      if (valide) {
        reglages[cle][reglages.sens] = nombre;
        enregistrer();
      }
      rendre();
    });
  }

  $('avis-commission-compris').addEventListener('click', () => {
    reglages.avisCommission = false;
    enregistrer();
    rendre();
    $('montant').focus();
  });

  for (const [id, cle] of [['moyen-depart', 'depart'], ['moyen-arrivee', 'arrivee']]) {
    $(id).addEventListener('change', (event) => {
      reglages.moyens[reglages.sens][cle] = event.target.value;
      idEnregistre = null;
      enregistrer();
      rendre();
    });
  }

  const masquerGain = (masque) => {
    reglages.masquerGain = masque;
    enregistrer();
    rendre();
  };
  $('basculer-gain').addEventListener('click', () => masquerGain(!reglages.masquerGain));
  $('afficher-taux').addEventListener('click', () => {
    masquerGain(false);
    $('change').focus();
  });
  $('masquer-gain').addEventListener('change', (event) => masquerGain(event.target.checked));

  $('enregistrer').addEventListener('click', enregistrerTransaction);
  $('ajouter-note').addEventListener('click', ouvrirNote);
  $('formulaire-note').addEventListener('submit', validerNote);
  $('partager').addEventListener('click', lancerPartage);
  $('copier').addEventListener('click', async () => {
    const ok = await copier($('recap').value, navigator, $('recap'));
    $('copier').textContent = ok ? 'Texte copié' : 'Sélectionnez le texte pour le copier';
    if (ok) marquerPartage(`Texte copié${precision()}`);
  });
  $('lien-whatsapp').addEventListener('click', () => marquerPartage(`Récapitulatif envoyé vers WhatsApp${precision()}`));

  const ouvrirReglages = () => {
    construireListeFrais();
    ouvrir($('reglages'));
  };
  $('ouvrir-reglages').addEventListener('click', ouvrirReglages);

  brancherPanneaux();
}

/* ---------- Installation sur l'écran d'accueil ---------- */

// Navigateurs d'iPhone où le guide (écrit pour Safari) ne s'applique pas : autres navigateurs et navigateurs intégrés aux applis.
const autreNavigateurIos = () => /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|WhatsApp|Line\//.test(navigator.userAgent);
const installee = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
let invitation = null; // proposée par Chrome et Edge (Android, ordinateur)

function montrerGuide() {
  reglages.guideVu = true;
  enregistrer();
  ouvrir($('guide'));
}

function preparerInstallation() {
  if (installee()) return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    invitation = event;
    $('installer').hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    invitation = null;
    $('installer').hidden = true;
  });
  $('installer').addEventListener('click', async () => {
    if (!invitation) {
      montrerGuide();
      return;
    }
    try {
      invitation.prompt();
      await invitation.userChoice;
    } catch (erreur) {
      montrerGuide(); // invitation déjà utilisée ou refusée par le navigateur
    }
    invitation = null;
    $('installer').hidden = true;
  });
  // Safari sur iPhone ne propose pas l'installation de lui-même : le guide s'ouvre seul une fois, puis reste accessible.
  if (surIos() && !autreNavigateurIos()) {
    $('installer').hidden = false;
    if (!reglages.guideVu) montrerGuide();
  }
}

function preparerMiseAJour() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}); // sans lui, le site marche quand même en ligne
  // Le cache porte le numéro de version : s'il diffère de celui de la page, la page affichée est ancienne.
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    const actif = navigator.serviceWorker.controller;
    if (!actif) return;
    // L'ancien cache n'est supprimé qu'à la fin de l'activation : comparer avant donnerait un faux résultat.
    if (actif.state !== 'activated') {
      await new Promise((suite) => actif.addEventListener('statechange', suite, { once: true }));
    }
    const noms = (await caches.keys()).filter((nom) => nom.startsWith('tauxnet-'));
    $('avis-version').hidden = !noms.length || noms.includes(`tauxnet-${$('version').textContent}`);
  });
  $('recharger').addEventListener('click', () => location.reload());
}

async function chercherNouvelleVersion() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const inscription = await navigator.serviceWorker.getRegistration();
    if (inscription) await inscription.update();
  } catch (erreur) {
    // hors ligne : nouvel essai au prochain retour à l'écran
  }
}

remplirChampsDuSens();
brancher();
rendre();
document.documentElement.setAttribute('data-pret', 'oui'); // lu par demarrage.js
actualiserTaux();
// Historique, installation et mises à jour sont un plus : une erreur ici ne doit jamais bloquer le calcul.
for (const preparer of [() => preparerHistorique({ reglages, auChangement: apresHistorique }), preparerInstallation, preparerMiseAJour]) {
  try {
    preparer();
  } catch (erreur) {
    console.warn(erreur);
  }
}
// Une app installée peut rester ouverte des jours : le taux se recharge quand elle revient au premier plan.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  actualiserTaux();
  chercherNouvelleVersion();
});
