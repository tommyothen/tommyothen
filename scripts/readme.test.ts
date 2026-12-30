import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageOn, plainText, replaceSection } from './readme.ts';

test('a section is replaced without touching its neighbours', () => {
  const readme = 'a\n<!-- X:START -->\nold\n<!-- X:END -->\nb';
  // "$&" would be expanded if this went through String.replace.
  const next = replaceSection(readme, 'X', 'new $&');
  assert.equal(next, 'a\n<!-- X:START -->\nnew $&\n<!-- X:END -->\nb');
  assert.throws(() => replaceSection(readme, 'Y', ''), /no Y section/);
});

test('age turns over at midnight in London, not UTC', () => {
  assert.equal(ageOn('2001-08-05', new Date('2026-08-04T22:59:00Z')), 24);
  assert.equal(ageOn('2001-08-05', new Date('2026-08-04T23:00:00Z')), 25);
});

test('AniList markup becomes plain text', () => {
  assert.equal(plainText('<i>One</i><br><br>\nTwo &amp; three'), 'One Two & three');
});
