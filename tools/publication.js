// Outils de publication, sans dépendance.
// node tools/publication.js version 0.2.0    écrit le numéro partout
// node tools/publication.js verifier v0.2.0  arrête la publication si le tag et les fichiers ne concordent pas
// node tools/publication.js notes 0.2.0      affiche les nouveautés de cette version
// node tools/publication.js site _site       copie les seuls fichiers de l'application

import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const FORMAT = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// Les endroits où le numéro est écrit : [avant, numéro, après].
export const EMPLACEMENTS = {
  'package.json': /("version": ")([^"]+)(")/,
  'index.html': /(<span id="version">)([^<]+)(<\/span>)/,
  'sw.js': /(const CACHE = 'tauxnet-)([^']+)(')/,
};

export const SITE = [
  'index.html', 'manifest.webmanifest', 'sw.js', 'favicon.svg', 'logo.svg',
  'css', 'fonts', 'icons', 'js',
];

const lire = (fichier) => readFile(join(RACINE, fichier), 'utf8');

export function exigerVersion(version) {
  if (!FORMAT.test(version || '')) throw new Error(`Numéro de version invalide : « ${version || ''} ». Exemple : 0.2.0`);
  return version;
}

export async function versionsEcrites() {
  const versions = {};
  for (const [fichier, motif] of Object.entries(EMPLACEMENTS)) {
    const trouve = (await lire(fichier)).match(motif);
    if (!trouve) throw new Error(`Numéro de version introuvable dans ${fichier}`);
    versions[fichier] = trouve[2];
  }
  return versions;
}

/** Texte de la section « ## 0.2.0 … » du journal, sans son titre. */
export function notesDe(journal, version) {
  const lignes = journal.replace(/\r\n/g, '\n').split('\n');
  const debut = lignes.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
  if (debut < 0) throw new Error(`CHANGELOG.md n'a pas de section « ## ${version} »`);
  const suite = lignes.slice(debut + 1);
  const fin = suite.findIndex((l) => l.startsWith('## '));
  const notes = suite.slice(0, fin < 0 ? undefined : fin).join('\n').trim();
  if (!notes) throw new Error(`La section ${version} de CHANGELOG.md est vide`);
  return notes;
}

const commandes = {
  async version(numero) {
    exigerVersion(numero);
    await versionsEcrites(); // rien n'est modifié si un emplacement manque
    for (const [fichier, motif] of Object.entries(EMPLACEMENTS)) {
      const texte = await lire(fichier);
      await writeFile(join(RACINE, fichier), texte.replace(motif, (_, avant, ancien, apres) => avant + numero + apres));
    }
    console.log(`Version ${numero} écrite dans ${Object.keys(EMPLACEMENTS).join(', ')}.`);
  },
  async verifier(tag) {
    const numero = exigerVersion((tag || '').replace(/^v/, ''));
    for (const [fichier, ecrite] of Object.entries(await versionsEcrites())) {
      if (ecrite !== numero) throw new Error(`Le tag demande ${numero}, mais ${fichier} indique ${ecrite}`);
    }
    notesDe(await lire('CHANGELOG.md'), numero);
    console.log(`Version ${numero} : tout concorde.`);
  },
  async notes(numero) {
    console.log(notesDe(await lire('CHANGELOG.md'), exigerVersion(numero)));
  },
  async site(dossier) {
    if (dossier !== '_site') throw new Error('Dossier attendu : _site');
    const cible = join(RACINE, dossier);
    await rm(cible, { recursive: true, force: true });
    await mkdir(cible);
    for (const entree of SITE) await cp(join(RACINE, entree), join(cible, entree), { recursive: true });
    console.log(`Site copié dans ${dossier}.`);
  },
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [nom, argument] = process.argv.slice(2);
  try {
    if (!Object.hasOwn(commandes, nom || '')) throw new Error(`Commande attendue : ${Object.keys(commandes).join(', ')}`);
    await commandes[nom](argument);
  } catch (erreur) {
    console.error(erreur.message);
    process.exitCode = 1;
  }
}
