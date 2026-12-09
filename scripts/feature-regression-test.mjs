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
assert.match(pages, /Review .* existing/, 'AniList import conflicts must remain visible before import');
assert.match(rules, /allow read: if isOwner\(userId\) \|\| canViewLibrary\(appId, userId\)/, 'library visibility must be enforced by Firestore');
assert.match(rules, /match \/interactions\//, 'social interaction ownership rules must be deployed with the feature');
assert.match(rules, /request\.resource\.data\.type == 'deck'/, 'deck writes must be validated by Firestore');
assert.match(vite, /firebase-firestore/, 'the large Firebase bundle must stay split for browser caching');
assert.match(anilist, /String\(description \|\| ''\)/, 'AniList media with null descriptions must not crash mapping');
assert.match(anilist, /controller\.abort\(\)/, 'AniList requests must time out instead of leaving permanent loading skeletons');
assert.match(anilist, /page4: Page/, 'the full weekly schedule must load in one network round trip');

console.log('Feature regression checks passed.');
