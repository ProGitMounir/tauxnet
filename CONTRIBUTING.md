# Travailler sur TauxNet

## Démarrer

Il faut Git et Node.js 20 ou plus récent. Le projet n'a aucune dépendance à installer.

```
git clone https://github.com/ProGitMounir/tauxnet.git
cd tauxnet
git switch dev-vnyay1
npm start
```

Ouvrez http://localhost:8000. Lancez les tests avec `npm test`.

## Branches

- `main` : la version prête à publier. Personne n'y écrit directement.
- `dev-mounir` et `dev-vnyay1` : une branche par personne. Chacun reste sur la sienne.

Avant de commencer, et après chaque fusion, mettez votre branche à jour :

```
git fetch origin
git merge origin/main
```

## Proposer un changement

1. Choisissez ou créez une issue, et attribuez-la-vous avant de coder.
2. Codez sur votre branche, puis lancez `npm test`.
3. Ouvrez une pull request vers `main` qui cite l'issue. Ajoutez une capture si l'écran change.
4. ProGitMounir relit et approuve. Un nouveau commit annule l'approbation.

Ne modifiez ni le numéro de version ni `CHANGELOG.md` : ProGitMounir s'en charge au moment de publier.

## Règles de calcul

Le calcul se trouve dans `js/core.js`. Pour le changer, il faut une issue validée par ProGitMounir et des tests avec des chiffres d'exemple.

- Le taux du jour est indicatif. Il ne change ni ce que le client donne, ni ce que le destinataire reçoit.
- La commission est un pourcentage du montant annoncé, dans la devise du client. Elle est retirée si le client envoie, ajoutée s'il veut un montant net.
- Le client paie les frais des opérateurs, séparés de la commission.
- Aucun arrondi dans le calcul. Seul l'affichage arrondit.

Exemples au taux de 60, sans frais :

| Sens | Le client | Commission | Résultat |
|---|---|---|---|
| Maroc → Cameroun | envoie 500 MAD | 3 % | reçu : 29 100 FCFA |
| Maroc → Cameroun | veut 30 000 FCFA reçus | 3 % | à donner : 515 MAD |
| Cameroun → Maroc | envoie 30 000 FCFA | 6 % | reçu : 470 MAD |
| Cameroun → Maroc | veut 500 MAD reçus | 6 % | à donner : 31 800 FCFA |

## Règles du projet

- Pas de serveur, pas de suivi des utilisateurs, pas de dépendance.
- L'interface est en français et doit marcher sur tous les navigateurs récents, sur téléphone et hors ligne.
- Les données restent sur l'appareil. Si vous changez leur format, l'application doit toujours lire l'ancien, avec un test.
- Le dépôt est public : n'y mettez ni mot de passe, ni nom de client, ni numéro de téléphone.

## Publication

ProGitMounir crée le tag de version et approuve la mise en ligne. Ne créez pas de tag `v…`.
