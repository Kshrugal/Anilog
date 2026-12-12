# AniLog

I made AniLog to keep my anime and visual novels in one place. It's a spot to track what I'm watching or reading, see how much time I've spent on a series, and share my favorites with friends. Light novels, games and  other additions may come in future updates.

**[Visit anilog.app](https://anilog.app) ** sign in to save your library and customize your profile.

[MIT License](LICENSE)

### Steam integration

The existing Cloud Run service hosts Steam linking. Add AniLog’s Steam Web API key as
the `STEAM_WEB_API_KEY` runtime variable on the `anilog-preview` Cloud Run service.
The next service revision can then use Steam. Keep the key out of the frontend build.
Preview and Main use different private connection records, so sign in to Steam once
per environment. The Settings panel shows its setup state when the key is missing.

For a local build, pass `ANILOG_STEAM_ORIGIN`, `ANILOG_FIREBASE_PROJECT_ID`,
`ANILOG_FIREBASE_APP_ID`, and `STEAM_WEB_API_KEY` to the `npm start` process.
Use the HTTPS origin as Steam’s return site. Tests use fixed provider fixtures and
can run without a live Steam key. No scheduled sync service is required.
