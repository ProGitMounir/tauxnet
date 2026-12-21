// Filet de sécurité, sans module ni syntaxe récente : si app.js ne démarre pas (fichiers de versions
// différentes, navigateur trop ancien), propose de réparer au lieu de laisser une page qui ne répond pas.
(function () {
  function verifier() {
    if (document.documentElement.getAttribute('data-pret') === 'oui') return;
    var avis = document.getElementById('avis-demarrage');
    var bouton = document.getElementById('reparer');
    if (!avis || !bouton) return;
    avis.hidden = false;
    bouton.onclick = function () {
      bouton.disabled = true;
      var recharger = function () { window.location.reload(); };
      window.setTimeout(recharger, 3000); // même si le nettoyage ne répond pas
      try {
        // Seulement les fichiers de TauxNet : les réglages (localStorage) sont gardés.
        window.caches.keys().then(function (noms) {
          return Promise.all(noms.filter(function (nom) { return nom.indexOf('tauxnet-') === 0; })
            .map(function (nom) { return window.caches.delete(nom); }));
        }).then(function () {
          return navigator.serviceWorker.getRegistration();
        }).then(function (inscription) {
          return inscription ? inscription.unregister() : null;
        }).then(recharger, recharger);
      } catch (erreur) {
        recharger();
      }
    };
  }
  window.addEventListener('load', function () { window.setTimeout(verifier, 4000); });
}());
