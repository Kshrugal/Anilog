import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [app, pages, rules, vite, anilist] = await Promise.all([
  readFile(new URL('../App.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../features/Pages.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../firestore.rules', import.meta.url), 'utf8'),
  readFile(new URL('../vite.config.ts', import.meta.url), 'utf8'),
  readFile(new URL('../services/anilist.ts', import.meta.url), 'utf8'),
]);

assert.doesNotMatch(app, /ScrambleText/, 'carousel headings must never use the unreliable scramble animation');
assert.match(app, /NotificationCenter/, 'the header notification control must open a real inbox');
assert.match(app, /SchedulePage/, 'the weekly airing schedule must remain routed');
assert.doesNotMatch(app + pages, /DecksPage|New deck|Explore Community Decks/, 'the removed feature has no app entry points');
assert.match(pages, /Select multiple/, 'the library must retain bulk-selection controls');
assert.match(pages, /anilog_saved_views_/, 'saved library views must be persisted');
assert.match(pages, /vnJournalFields\(journalToSave\)/, 'VN logs must save the journal and its aggregate tracking fields');
assert.match(pages, /Contains spoilers/, 'social spoiler controls must be retained');
assert.match(pages, /SocialActions/, 'social reactions and replies must be retained');
assert.match(pages, /getAniListAiringSchedule/, 'the schedule must load live airing data');
assert.match(pages, /feedHistory.current\?\.loadMore\(\)/, 'the activity feed can load older history');
assert.match(pages, /setFollowing\(db, appId, currentUserId/, 'profile and inbox share the follow action');
assert.doesNotMatch(pages, /batch\.update\(theirRef/, 'following must never attempt to write another user profile');
assert.match(pages, /Stale 14d/, 'library attention filters must remain available');
assert.match(await readFile(new URL('../features/AniListImportPanel.tsx', import.meta.url),'utf8'), /Review .* existing/, 'AniList import conflicts must remain visible before import');
assert.match(rules, /allow read: if isOwner\(userId\) \|\| canViewLibrary\(appId, userId\)/, 'library visibility must be enforced by Firestore');
assert.match(rules, /match \/interactions\//, 'social interaction ownership rules must be deployed with the feature');
assert.match(rules, /request\.resource\.data\.type == 'deck'/, 'deck writes must be validated by Firestore');
assert.match(vite, /firebase-firestore/, 'the large Firebase bundle must stay split for browser caching');
assert.match(anilist, /String\(description \|\| ''\)/, 'AniList media with null descriptions must not crash mapping');
assert.match(anilist, /controller\.abort\(\)/, 'AniList requests must time out instead of leaving permanent loading skeletons');
assert.match(anilist, /page4: Page/, 'the full weekly schedule must load in one network round trip');

console.log('Feature regression checks passed.');

// Exercise first visit, reload, a second account and older tabs after a new release.
const { runInNewContext } = await import('node:vm');
const ts = (await import('typescript')).default;
const notes = await readFile(new URL('../services/release-notes.ts', import.meta.url), 'utf8');
const compiled = ts.transpile(notes, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
const saved = new Map();
function visit(localStorage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) }) {
  const exports = {};
  runInNewContext(compiled, { localStorage, exports });
  return exports;
}
const first = visit();
const { sequence, title, changes } = first.latestRelease;
assert.ok(Number.isSafeInteger(sequence) && sequence > 0 && title && changes.length > 0);
const previousRelease = 2026122001;
assert.ok(sequence > previousRelease);
first.markReleaseSeen('returning', previousRelease);
assert.equal(visit().hasSeenRelease('returning', sequence), false);
visit().markReleaseSeen('returning', sequence);
assert.equal(visit().hasSeenRelease('returning', sequence), true);
assert.equal(first.hasSeenRelease('one', sequence), false);
first.markReleaseSeen('one', sequence);
assert.equal(visit().hasSeenRelease('one', sequence), true);
assert.equal(visit().hasSeenRelease('two', sequence), false);
assert.equal(visit().hasSeenRelease('one', sequence + 1), false);
visit().markReleaseSeen('one', sequence + 1);
first.markReleaseSeen('one', sequence);
assert.equal(visit().hasSeenRelease('one', sequence + 1), true);
const blocked = visit({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } });
blocked.markReleaseSeen('one', sequence);
assert.equal(blocked.hasSeenRelease('one', sequence), true);
console.log('Release visibility, account separation, new releases, rollbacks and storage fallback passed.');
