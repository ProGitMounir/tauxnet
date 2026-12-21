// Éléments communs aux écrans : accès à la page, drapeaux, dates et panneaux.

export const $ = (id) => document.getElementById(id);
export const navigateurStockage = () => window.localStorage;

export const DRAPEAUX = {
  MA: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#C1272D"/><polygon points="15,5 17.94,14.05 10.24,8.45 19.76,8.45 12.06,14.05" fill="none" stroke="#006233" stroke-width="0.9"/></svg>',
  CM: '<svg viewBox="0 0 30 20"><rect width="10" height="20" fill="#007A5E"/><rect x="10" width="10" height="20" fill="#CE1126"/><rect x="20" width="10" height="20" fill="#FCD116"/><polygon points="15,7 15.68,9.07 17.85,9.07 16.09,10.36 16.76,12.43 15,11.15 13.24,12.43 13.91,10.36 12.15,9.07 14.32,9.07" fill="#FCD116"/></svg>',
};

const formatHeure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** « 10h42 ». */
export const heureLisible = (date) => formatHeure.format(date).replace(':', 'h');

export const surIos = () => /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function presser(id, actif) {
  $(id).setAttribute('aria-pressed', String(actif));
}

export function ligneDetail(terme, valeur, classe = '') {
  const div = document.createElement('div');
  const dt = document.createElement('dt');
  const dd = document.createElement('dd');
  dt.textContent = terme;
  dd.textContent = valeur;
  dd.className = classe;
  div.append(dt, dd);
  return div;
}

/* ---------- Panneaux ---------- */

let focusAvant = null;

export function ouvrir(voile) {
  focusAvant = document.activeElement;
  voile.hidden = false;
  document.body.style.overflow = 'hidden';
  const premier = voile.querySelector('[data-fermer]');
  if (premier) premier.focus();
}

/** Ferme le panneau, puis lui envoie l'événement « ferme ». */
export function fermer(voile) {
  voile.hidden = true;
  document.body.style.overflow = '';
  if (focusAvant && typeof focusAvant.focus === 'function') focusAvant.focus();
  voile.dispatchEvent(new Event('ferme'));
}

export const panneauOuvert = () => document.querySelector('.voile:not([hidden])');

function piegerFocus(event, voile) {
  const elements = [...voile.querySelectorAll('button, a[href], input, select, textarea')].filter((e) => !e.disabled && !e.hidden);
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

export function brancherPanneaux() {
  for (const voile of document.querySelectorAll('.voile')) {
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
