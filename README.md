# TauxNet

Une application web pour calculer un transfert d'argent entre le Maroc et le Cameroun, dans les deux sens :

- le client veut envoyer 1 000 MAD : combien reçoit-il au Cameroun ?
- le client veut que sa famille reçoive 100 000 FCFA net : combien doit-il donner en MAD ?

L'outil affiche le taux réel du jour, applique le taux de l'intermédiaire et les frais (banque, Orange Money, MTN MoMo…), puis montre ce que gagne l'intermédiaire.

## Comment ça marche

1. Choisissez le sens : Maroc → Cameroun ou Cameroun → Maroc.
2. Dites ce que veut le client : « J'envoie 1 000 MAD » ou « Il doit recevoir 100 000 FCFA net ».
3. Saisissez votre taux, fixe (1 MAD = 58 FCFA) ou en pourcentage du taux réel.
4. Choisissez les moyens de dépôt et de retrait. Leurs frais se règlent une fois dans les réglages.
5. Lisez le résultat et votre gain, puis partagez le récapitulatif au client (il ne contient pas votre gain).

Le taux réel vient d'ExchangeRate-API, mis à jour une fois par jour. Le franc CFA est fixé à l'euro (1 € = 655,957 FCFA).

## Vos données

L'outil ne réalise aucun transfert. Vos réglages restent dans votre navigateur : si vous videz ses données, vous les perdez. La seule requête externe sert à récupérer le taux du jour.

## Lancer le projet

Il faut [Node.js](https://nodejs.org) 20 ou plus récent. Le projet n'a aucune dépendance à installer.

```bash
npm start   # sert le site sur http://localhost:8000
npm test    # lance les tests
```

## Organisation du code

| Fichier | Rôle |
|---|---|
| `js/core.js` | Calculs, sans lien avec la page : taux, frais, gain, formatage, texte partagé |
| `js/taux.js` | Récupération du taux réel, avec une source de secours |
| `js/storage.js` | Lecture et enregistrement des réglages |
| `js/partage.js` | Menu de partage, copie, lien WhatsApp |
| `js/app.js` | Écran, réglages et partage |
| `js/historique.js` | Transactions enregistrées : lecture, écriture, totaux, export et import |
| `js/ecran-historique.js` | Écran Historique |
| `js/page.js` | Éléments communs aux écrans : panneaux, drapeaux, dates |
| `js/demarrage.js` | Propose une réparation si l'application ne démarre pas |
| `css/tokens.css` | Couleurs, police, thèmes clair et sombre |
| `css/app.css` | Mise en page, sur téléphone et ordinateur |
| `tests/` | Tests des calculs, du taux, des réglages, du partage et de la publication |
| `tools/` | Serveur local et outils de publication |

## Publier une version

1. Le travail se fait sur `dev-mounir`. Une pull request l'amène dans `main`, si les tests passent.
2. `npm run version-suivante 0.3.0` écrit le numéro dans la page, le cache et `package.json`. Les nouveautés se notent dans `CHANGELOG.md`.
3. Un tag `v0.3.0` sur `main` lance les tests, publie le site et crée la page Release.

Pour revenir à une ancienne version : onglet Actions, « Publier », « Run workflow », puis le numéro (à partir de `v0.2.0`).

## Technique

Le site est en HTML, CSS et JavaScript, sans framework ni compilation. Si vous avez réduit les animations ou la transparence sur votre appareil, l'application les coupe aussi.

La police Outfit est sous licence SIL Open Font License (`fonts/outfit-OFL.txt`).
