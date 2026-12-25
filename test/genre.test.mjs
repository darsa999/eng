import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTheme, themeOf } from '../public/js/bg/genre.js';
test('genre names map to themes', () => {
  for (const [g, t] of [['Hip-Hop/Rap', 'hiphop'], ['Alternative', 'rock'], ['Metal', 'rock'], ['Dance', 'electronic'], ['R&B/Soul', 'soul'], ['Singer/Songwriter', 'acoustic'], ['Country', 'acoustic'], ['Pop', 'pop'], ['K-Pop', 'pop'], ['Reggae', 'latin'], ['Classical', 'classical'], ['Jazz', 'jazz']]) assert.equal(themeOf(g), t, g);
  assert.equal(themeOf('Comedy'), null);
});
test('ignores other artists and prefers real genres over soundtrack', () => {
  const r = (artistName, primaryGenreName) => ({ artistName, primaryGenreName });
  assert.equal(pickTheme([r('Eminem', 'Soundtrack'), r('Someone', 'Country'), r('Eminem', 'Hip-Hop/Rap')], 'Eminem'), 'hiphop');
  assert.equal(pickTheme([r('Someone', 'Country')], 'Eminem'), null);
});
