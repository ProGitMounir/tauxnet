import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { SITE, exigerVersion, notesDe, versionsEcrites } from '../tools/publication.js';

const racine = new URL('../', import.meta.url);
const lire = (f) => readFileSync(new URL(f, racine), 'utf8');

test('le même numéro de version partout, avec ses nouveautés', async () => {
  const versions = [...new Set(Object.values(await versionsEcrites()))];
  assert.equal(versions.length, 1, `numéros différents : ${versions.join(', ')}`);
  exigerVersion(versions[0]);
  assert.ok(notesDe(lire('CHANGELOG.md'), versions[0]));
});

test('numéros de version refusés', () => {
  for (const v of ['', '1.2', 'v1.2.3', '1.2.3-beta', '01.2.3', undefined]) assert.throws(() => exigerVersion(v));
});

test('nouveautés : seulement la section demandée', () => {
  const journal = '# J\r\n\r\n## 0.10.0\r\n- dix\r\n\r\n## 0.1.0 (hier)\r\n- un\r\n';
  assert.equal(notesDe(journal, '0.10.0'), '- dix');
  assert.equal(notesDe(journal, '0.1.0'), '- un');
  assert.throws(() => notesDe(journal, '0.2.0'));
});

test('hors ligne : chaque fichier gardé existe et est publié, chaque script et style est gardé', () => {
  const liste = lire('sw.js').match(/const FICHIERS = \[([\s\S]*?)\];/)[1];
  const fichiers = [...liste.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  for (const f of fichiers) {
    assert.ok(existsSync(new URL(f, racine)), `${f} n'existe pas`);
    assert.ok(SITE.includes(f.split('/')[0]), `${f} n'est pas publié`);
  }
  for (const dossier of ['js', 'css']) {
    for (const f of readdirSync(new URL(`${dossier}/`, racine))) assert.ok(fichiers.includes(`${dossier}/${f}`), `${dossier}/${f} manque dans sw.js`);
  }
});
