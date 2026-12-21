// Écran de calcul : lit les saisies, appelle core.js, affiche le résultat, gère réglages et partage.

import {
  ERREURS, MOYENS, PAYS, SENS,
  calculer, deviseArrivee, deviseDepart, formaterMontant, formaterNombre, formaterTaux,
  lireMontantSaisi, lireNombre, tauxIntermediaire, texteDePartage, trouverMoyen,
} from './core.js';
import { choisirTaux, doitActualiser, recupererTaux } from './taux.js';
import { fraisDuMoyen, load, save, stockageDisponible } from './storage.js';
import { copier, lienWhatsapp, partager } from './partage.js';

const $ = (id) => document.getElementById(id);
const navigateurStockage = () => window.localStorage;

const reglages = load(navigateurStockage);
const stockageOk = stockageDisponible(navigateurStockage);
let chargementTaux = false;
let dernierResultat = null;
let tauxSaisiInvalide = false; // saisie du taux illisible : le taux mémorisé reste intact

const DRAPEAUX = {
  MA: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#C1272D"/><polygon points="15,5 17.94,14.05 10.24,8.45 19.76,8.45 12.06,14.05" fill="none" stroke="#006233" stroke-width="0.9"/></svg>',
  CM: '<svg viewBox="0 0 30 20"><rect width="10" height="20" fill="#007A5E"/><rect x="10" width="10" height="20" fill="#CE1126"/><rect x="20" width="10" height="20" fill="#FCD116"/><polygon points="15,7 15.68,9.07 17.85,9.07 16.09,10.36 16.76,12.43 15,11.15 13.24,12.43 13.91,10.36 12.15,9.07 14.32,9.07" fill="#FCD116"/></svg>',
};

const enTexte = (nombre) => (typeof nombre === 'number' ? String(nombre).replace('.', ',') : '');
const enregistrer = () => save(reglages, navigateurStockage);
const pays = () => SENS[reglages.sens];

/* ---------- Taux réel ---------- */

const heure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const jour = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' });

function dateLisible(ms) {
  const date = new Date(ms);
  const memeJour = date.toDateString() === new Date().toDateString();
  return `${memeJour ? "aujourd'hui" : `le ${jour.format(date)}`} à ${heure.format(date).replace(':', 'h')}`;
}

function tauxReelActuel() {
  return choisirTaux({ cache: reglages.cacheTaux, manuel: reglages.tauxManuel });
}

function afficherTauxReel(choix) {
  const bloc = $('taux-reel');
  const indisponible = choix.origine === 'aucun' && !chargementTaux;
  bloc.classList.toggle('indisponible', indisponible);
  $('taux-reel-saisir').hidden = !indisponible;
  if (choix.origine === 'aucun') {
    $('taux-reel-titre').textContent = chargementTaux ? 'Taux réel du jour' : 'Taux réel indisponible';
    $('taux-reel-valeur').textContent = chargementTaux ? 'Chargement…' : 'Le calcul marche avec votre taux fixe.';
    $('taux-reel-date').textContent = '';
    return;
  }
  $('taux-reel-titre').textContent = choix.origine === 'manuel' ? 'Taux réel saisi à la main' : 'Taux réel du jour';
  $('taux-reel-valeur').textContent = `1\u00a0MAD = ${formaterNombre(choix.reel, 2)}\u00a0FCFA`;
  $('taux-reel-date').textContent = choix.origine === 'manuel'
    ? 'dans les réglages'
    : `${choix.aJour ? 'Mis à jour' : 'Pas à jour : dernier taux'}\n${dateLisible(choix.date)}`;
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
  if (frais.pourcent) parts.push(`${formaterNombre(frais.pourcent, 0, 2)}\u00a0%`);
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

function reglageTaux() {
  return reglages.taux[reglages.sens];
}

function remplirChampsDuSens() {
  const { depart, arrivee } = pays();
  $('drapeau-depart').innerHTML = DRAPEAUX[depart];
  $('drapeau-arrivee').innerHTML = DRAPEAUX[arrivee];
  $('nom-depart').textContent = PAYS[depart].nom;
  $('nom-arrivee').textContent = PAYS[arrivee].nom;
  $('libelle-depart').textContent = `Dépôt au ${PAYS[depart].nom}`;
  $('libelle-arrivee').textContent = `Retrait au ${PAYS[arrivee].nom}`;
  $('taux').value = enTexte(reglageTaux().valeur);
  $('champ-taux').classList.remove('invalide');
  $('taux').setAttribute('aria-invalid', 'false');
  tauxSaisiInvalide = false;
}

function lireMontant() {
  const texte = $('montant').value.trim();
  if (texte === '') return { vide: true };
  const nombre = lireMontantSaisi(texte);
  if (!Number.isFinite(nombre)) return { erreur: ERREURS.montantIllisible };
  return nombre > 0 ? { nombre } : { erreur: ERREURS.montant };
}

/* ---------- Affichage ---------- */

function presser(id, actif) {
  $(id).setAttribute('aria-pressed', String(actif));
}

function ligneDetail(terme, valeur) {
  const div = document.createElement('div');
  const dt = document.createElement('dt');
  const dd = document.createElement('dd');
  dt.textContent = terme;
  dd.textContent = valeur;
  div.append(dt, dd);
  return div;
}

function rendre() {
  const sens = reglages.sens;
  const { depart, arrivee } = pays();
  const dDep = deviseDepart(sens);
  const dArr = deviseArrivee(sens);
  const envoi = reglages.mode === 'envoi';
  const choix = tauxReelActuel();
  const reel = choix.reel;
  afficherTauxReel(choix);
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

  // Taux de l'intermédiaire
  const rt = reglageTaux();
  const fixe = rt.mode === 'fixe';
  presser('type-fixe', fixe);
  presser('type-pourcent', !fixe);
  $('prefixe-taux').textContent = fixe ? '1 MAD =' : sens === 'ma-cm' ? 'Réel −' : 'Réel +';
  $('suffixe-taux').textContent = fixe ? 'FCFA' : '%';
  $('taux').placeholder = fixe ? (reel ? formaterNombre(reel, 2) : '60') : '3';
  const taux = tauxSaisiInvalide ? null : tauxIntermediaire(rt, sens, reel);
  const tauxVide = rt.valeur === null && $('taux').value.trim() === '';
  $('champ-taux').classList.toggle('a-remplir', tauxVide);
  let aideTaux = "Le taux que vous annoncez au client. Il sera mémorisé pour ce sens.";
  if ($('champ-taux').classList.contains('invalide')) aideTaux = fixe ? 'Taux non reconnu. Exemple : 60 ou 59,5.' : 'Pourcentage entre 0 et 100. Exemple : 3.';
  else if (!tauxVide && fixe) aideTaux = `Mémorisé pour le sens ${PAYS[depart].nom} → ${PAYS[arrivee].nom}.`;
  else if (!tauxVide) aideTaux = taux ? `Soit ${formaterTaux(taux)}.` : 'Taux réel indisponible : passez en taux fixe.';
  $('aide-taux').textContent = aideTaux;

  // Frais
  const { depart: idDep, arrivee: idArr } = reglages.moyens[sens];
  remplirMoyens($('moyen-depart'), depart, idDep);
  remplirMoyens($('moyen-arrivee'), arrivee, idArr);

  // Calcul
  let resultat = null;
  let erreurCalcul = '';
  if (montant.nombre && taux) {
    resultat = calculer({
      sens, mode: reglages.mode, montant: montant.nombre, taux, reel,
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
  if (!sameResult(resultat)) reinitialiserPartage();
  dernierResultat = resultat;

  if (!resultat) {
    let aide = "Saisissez le montant et votre taux : le résultat s'affiche ici.";
    if (montant.erreur || erreurCalcul) aide = 'Corrigez la saisie pour voir le résultat.';
    else if (montant.nombre && !taux) aide = fixe ? 'Saisissez votre taux pour lancer le calcul.' : 'Sans taux réel, impossible d\'appliquer un pourcentage. Passez en taux fixe.';
    $('aide-resultat').textContent = aide;
    return;
  }

  $('libelle-principal').textContent = envoi ? 'Il reçoit, net' : 'Le client vous donne';
  $('valeur-principale').textContent = envoi ? formaterMontant(resultat.recu, dArr) : formaterMontant(resultat.totalPaye, dDep);
  $('libelle-secondaire').textContent = envoi ? 'Le client vous donne' : 'Il reçoit, net';
  $('valeur-secondaire').textContent = envoi ? formaterMontant(resultat.totalPaye, dDep) : formaterMontant(resultat.recu, dArr);
  $('details').replaceChildren(
    ligneDetail('Taux appliqué', formaterTaux(taux)),
    ligneDetail(`Frais de dépôt (${trouverMoyen(depart, idDep).nom})`, formaterMontant(resultat.fraisDepot, dDep)),
    ligneDetail(`Frais de retrait (${trouverMoyen(arrivee, idArr).nom})`, formaterMontant(resultat.fraisRetrait, dArr)),
  );
  afficherGain(resultat, dArr, dDep);
}

const DEVISE_AFFICHEE = { MAD: 'MAD', XAF: 'FCFA' };

function afficherGain(resultat, dArr, dDep) {
  const bloc = $('gain');
  const masque = reglages.masquerGain;
  const gain = resultat.gain;
  bloc.classList.remove('perte', 'neutre');
  presser('basculer-gain', masque);
  $('basculer-gain').setAttribute('aria-label', masque ? 'Afficher le gain' : 'Masquer le gain');
  $('masquer-gain').checked = masque;
  let libelle = 'Votre gain';
  let valeur = '';
  let equivalent = '';
  if (masque) {
    bloc.classList.add('neutre');
    libelle = 'Gain masqué';
    valeur = '• • • • •';
  } else if (!gain) {
    bloc.classList.add('neutre');
    libelle = 'Gain inconnu';
    valeur = 'Sans taux réel';
  } else if (gain.perte) {
    bloc.classList.add('perte');
    libelle = 'Perte : votre taux est meilleur que le réel';
    valeur = `− ${formaterMontant(-gain.montant, dArr)}`;
    equivalent = `≈ ${formaterMontant(-gain.equivalent, dDep)}`;
  } else {
    valeur = formaterMontant(gain.montant, dArr);
    equivalent = `≈ ${formaterMontant(gain.equivalent, dDep)}`;
  }
  $('gain-libelle').textContent = libelle;
  $('gain-valeur').textContent = valeur;
  $('gain-equivalent').textContent = equivalent;
}

/* ---------- Partage ---------- */

function sameResult(r) {
  const a = dernierResultat;
  if (!a || !r) return false;
  return a.sens === r.sens && a.totalPaye === r.totalPaye && a.recu === r.recu && a.taux === r.taux;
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
  return texteDePartage(dernierResultat, { depart: trouverMoyen(depart, idDep).nom, arrivee: trouverMoyen(arrivee, idArr).nom }, new Date());
}

function marquerPartage(message) {
  $('partager').classList.add('partage-fait');
  $('texte-partager').textContent = 'Partagé';
  $('confirmation').textContent = message;
}

async function lancerPartage() {
  if (!dernierResultat) return;
  const texte = texteRecap();
  const issue = await partager(texte);
  if (issue === 'partage') marquerPartage('Récapitulatif partagé, sans votre gain.');
  if (issue === 'secours') {
    $('recap').value = texte;
    $('lien-whatsapp').href = lienWhatsapp(texte);
    ouvrir($('secours'));
  }
}

/* ---------- Panneaux ---------- */

let focusAvant = null;

function ouvrir(voile) {
  focusAvant = document.activeElement;
  voile.hidden = false;
  document.body.style.overflow = 'hidden';
  const premier = voile.querySelector('[data-fermer]');
  if (premier) premier.focus();
}

function fermer(voile) {
  voile.hidden = true;
  document.body.style.overflow = '';
  if (focusAvant && typeof focusAvant.focus === 'function') focusAvant.focus();
}

function panneauOuvert() {
  return ['reglages', 'secours', 'guide'].map($).find((v) => !v.hidden) || null;
}

function piegerFocus(event, voile) {
  const elements = [...voile.querySelectorAll('button, a[href], input, select, textarea')].filter((e) => !e.disabled);
  if (!elements.length) return;
  const premier = elements[0];
  const dernier = elements[elements.length - 1];
  if (event.shiftKey && document.activeElement === premier) {
    event.preventDefault();
    dernier.focus();
  } else if (!event.shiftKey && document.activeElement === dernier) {
    event.preventDefault();
    premier.focus();
  }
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

  for (const [id, mode] of [['type-fixe', 'fixe'], ['type-pourcent', 'pourcent']]) {
    $(id).addEventListener('click', () => {
      if (reglageTaux().mode === mode) return;
      reglages.taux[reglages.sens] = { mode, valeur: null };
      $('taux').value = '';
      $('champ-taux').classList.remove('invalide');
      tauxSaisiInvalide = false;
      enregistrer();
      rendre();
      $('taux').focus();
    });
  }

  $('taux').addEventListener('input', () => {
    const texte = $('taux').value.trim();
    const rt = reglageTaux();
    const nombre = texte === '' ? null : lireNombre(texte);
    const valide = nombre === null || (rt.mode === 'fixe' ? nombre > 0 : nombre >= 0 && nombre < 100);
    $('champ-taux').classList.toggle('invalide', !valide);
    $('taux').setAttribute('aria-invalid', String(!valide));
    tauxSaisiInvalide = !valide;
    if (valide) {
      reglages.taux[reglages.sens] = { mode: rt.mode, valeur: nombre };
      enregistrer();
    }
    rendre();
  });

  for (const [id, cle] of [['moyen-depart', 'depart'], ['moyen-arrivee', 'arrivee']]) {
    $(id).addEventListener('change', (event) => {
      reglages.moyens[reglages.sens][cle] = event.target.value;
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
  $('masquer-gain').addEventListener('change', (event) => masquerGain(event.target.checked));

  $('taux-manuel').addEventListener('input', () => {
    const texte = $('taux-manuel').value.trim();
    const nombre = texte === '' ? null : lireNombre(texte);
    const valide = nombre === null || (Number.isFinite(nombre) && nombre > 0);
    $('taux-manuel').closest('.champ').classList.toggle('invalide', !valide);
    $('taux-manuel').setAttribute('aria-invalid', String(!valide));
    if (!valide) return;
    reglages.tauxManuel = nombre;
    enregistrer();
    rendre();
  });

  $('partager').addEventListener('click', lancerPartage);
  $('copier').addEventListener('click', async () => {
    const ok = await copier($('recap').value, navigator, $('recap'));
    $('copier').textContent = ok ? 'Texte copié' : 'Sélectionnez le texte pour le copier';
    if (ok) marquerPartage('Texte copié, sans votre gain.');
  });
  $('lien-whatsapp').addEventListener('click', () => marquerPartage('Récapitulatif envoyé vers WhatsApp, sans votre gain.'));

  const ouvrirReglages = () => {
    construireListeFrais();
    $('taux-manuel').value = enTexte(reglages.tauxManuel);
    ouvrir($('reglages'));
  };
  $('ouvrir-reglages').addEventListener('click', ouvrirReglages);
  $('taux-reel-saisir').addEventListener('click', ouvrirReglages);

  for (const voile of [$('reglages'), $('secours'), $('guide')]) {
    voile.addEventListener('click', (event) => {
      if (event.target === voile || event.target.closest('[data-fermer]')) fermer(voile);
    });
  }
  document.addEventListener('keydown', (event) => {
    const voile = panneauOuvert();
    if (!voile) return;
    if (event.key === 'Escape') fermer(voile);
    if (event.key === 'Tab') piegerFocus(event, voile);
  });
}

/* ---------- Installation sur l'écran d'accueil ---------- */

const surIos = () => /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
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
// Installation et mises à jour sont un plus : une erreur ici ne doit jamais bloquer le calcul.
for (const preparer of [preparerInstallation, preparerMiseAJour]) {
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
