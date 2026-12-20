// Partage du récapitulatif : menu du système s'il existe, sinon copie ou lien WhatsApp.

/**
 * Ouvre le menu de partage du système.
 * Renvoie 'partage' (réussi), 'annule' (fermé par l'utilisateur) ou 'secours' (pas de menu, ou échec).
 */
export async function partager(texte, nav = globalThis.navigator) {
  if (!nav || typeof nav.share !== 'function') return 'secours';
  try {
    await nav.share({ text: texte });
    return 'partage';
  } catch (erreur) {
    return erreur && erreur.name === 'AbortError' ? 'annule' : 'secours';
  }
}

/**
 * Copie le texte. Essaie le presse-papiers, puis la sélection du champ donné.
 * Renvoie true si la copie a réussi.
 */
export async function copier(texte, nav = globalThis.navigator, champ = null) {
  try {
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(texte);
      return true;
    }
  } catch {
    // On passe à la sélection du champ.
  }
  if (!champ) return false;
  champ.focus();
  champ.select();
  try {
    return champ.ownerDocument.execCommand('copy');
  } catch {
    return false;
  }
}

/** Lien qui ouvre WhatsApp avec le texte prêt à envoyer. */
export function lienWhatsapp(texte) {
  return `https://wa.me/?text=${encodeURIComponent(texte)}`;
}
