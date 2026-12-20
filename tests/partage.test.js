import test from 'node:test';
import assert from 'node:assert/strict';
import { copier, lienWhatsapp, partager } from '../js/partage.js';

test('partage : menu du système quand il existe', async () => {
  const recus = [];
  const nav = { share: async (donnees) => { recus.push(donnees); } };
  assert.equal(await partager('Bonjour', nav), 'partage');
  assert.deepEqual(recus, [{ text: 'Bonjour' }]);
});

test('partage : fermeture du menu par l\'utilisateur', async () => {
  const nav = { share: async () => { throw Object.assign(new Error('fermé'), { name: 'AbortError' }); } };
  assert.equal(await partager('x', nav), 'annule');
});

test('partage : secours sans menu, ou si le menu échoue', async () => {
  assert.equal(await partager('x', {}), 'secours');
  assert.equal(await partager('x', undefined), 'secours');
  const nav = { share: async () => { throw Object.assign(new Error('refusé'), { name: 'NotAllowedError' }); } };
  assert.equal(await partager('x', nav), 'secours');
});

test('copie : presse-papiers, puis sélection du champ', async () => {
  const copies = [];
  assert.equal(await copier('abc', { clipboard: { writeText: async (t) => copies.push(t) } }), true);
  assert.deepEqual(copies, ['abc']);

  const actions = [];
  const champ = {
    focus: () => actions.push('focus'),
    select: () => actions.push('select'),
    ownerDocument: { execCommand: (c) => actions.push(c) === 3 },
  };
  assert.equal(await copier('abc', { clipboard: { writeText: async () => { throw new Error('refusé'); } } }, champ), true);
  assert.deepEqual(actions, ['focus', 'select', 'copy']);
  assert.equal(await copier('abc', {}, null), false);
});

test('lien WhatsApp avec le texte encodé', () => {
  assert.equal(lienWhatsapp('Vous donnez : 1 000 MAD\nLe 20/12'), 'https://wa.me/?text=Vous%20donnez%20%3A%201%20000%20MAD%0ALe%2020%2F12');
});
