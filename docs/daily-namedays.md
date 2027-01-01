# Automatic daily namedays

The Hungarian and English homepages are rendered at request time by
`functions/_middleware.js`. It updates the static Astro shell using the
`Europe/Budapest` calendar date: hero, date, primary/secondary name links,
upcoming seven days, visible FAQ, HTML title, description, Open Graph/Twitter
metadata and structured data. `/social/today.json`, `/llms.txt` and
`/llms-full.txt` also use the current request date.

These responses use `Cache-Control: no-store` and expose `X-Nameday-Date` for
operational verification. Conditional headers for the static shell are removed
so an old ETag cannot produce a stale daily response. Other pages remain static;
`public/_routes.json` limits Functions to the daily routes.

The live daily page no longer depends on GitHub scheduling. GitHub may disable
scheduled workflows in a public repository after 60 days of repository
inactivity. Re-enable the daily workflow for fresh static fallback files and
social images/videos, but this is no longer necessary for the live homepage.
The deploy, morning posts and Facebook Reel workflows now also call the
GitHub workflow-enable API on every scheduled/manual run to renew their
inactivity timer. This needs only the job-scoped `actions: write` permission;
no extra personal token, dummy commits or local computer is needed.

Production deployment runs on pushes to `main`, manual dispatch and once daily
at 00:17 Europe/Budapest, ahead of the 05:30 posts. It verifies the
live daily date, Reel version and SHA-256 of the served MP4. No public deployment
hook or extra secret is required. The existing GitHub Cloudflare secrets are
used for deployment.

Verification:

```sh
npm ci
npm run build
node --test tests/daily-runtime.test.mjs
node scripts/check-daily-site.mjs
```

The runtime tests use one built HTML shell and simulated instants before/after
Budapest midnight, DST transitions and New Year. Their simulated clock exists
only in the test worker, never as a public endpoint or URL option.

## Daily social publishing

`morning-posts.yml` publishes the Facebook photo and the Instagram Reel at 05:30
Europe/Budapest. GitHub starts scheduled runs 3-10 hours late, so it is scheduled
hourly from 19:47 to 00:47: the first run that starts between 22:00 and 05:30
waits (`scripts/morning-window.mjs`), deploys today's media if it is missing and
posts at 05:30. Queued later runs, and runs until 18:00, publish only what is
missing that day. `facebook-daily-reel.yml` adds the video from 11:00 on.
The photo layout is `scripts/photo-template.mjs`; `npm run social:reel` renders
it together with the video. The caption asks a question on purpose: Facebook
reduces the reach of Pages that ask people to tag someone.

All of them retain manual `workflow_dispatch`
in Actions, use the existing Meta secrets, and fail visibly if credentials
are missing or the API rejects them. Future token expiry/revocation requires
renewing the affected Meta secret; it cannot be avoided by a schedule.

Before publishing, the scripts check the static `/social/build.json` manifest,
not only the dynamically current `/social/today.json`. Both dates are
set by `npm run social:reel`, only after the photo and the video are ready. If either is
stale, run `Daily rebuild & deploy` first; yesterday's media is never posted
with today's caption. Recent platform posts are checked for the same daily
nameday header and Budapest publication date to prevent normal manual retries
from creating duplicates. The workflow concurrency locks serialize retries.

```sh
node --test tests/social-publishing.test.mjs
gh workflow run facebook-daily-reel.yml
gh workflow run instagram-daily-reel.yml
```

## Daily reel video

`npm run social:reel` (`scripts/build-social-reel.mjs`) renders
`dist/social/today-reel.mp4`: 1080×1920, 30 fps, 11.5 s, H.264 + AAC. The
layout lives in `scripts/reel-template.mjs` as one HTML page with five scenes
(tear-off calendar hook, name, meaning, other names + tomorrow, share + app)
and a brand sticker. Headless Chromium (Playwright) steps the page frame by
frame and FFmpeg encodes the result, so the video is deterministic.

All copy comes from `dist/social/today.json`, `src/data/nevnapok.json`
(tomorrow's name) and `src/data/name_meanings.json`; text is auto-sized, and a
name without a usable meaning gets a greeting instead. The weekday picks the
colour theme (`THEMES`). `COVER_MS` is the cover frame sent to Instagram
(`thumb_offset`) and TikTok (`video_cover_timestamp_ms`), because frame 0 still
shows yesterday's calendar sheet.

The build manifest also records `reelVersion` and the encoded video's
`reelSha256`. Facebook and Instagram URLs include this hash, so republishing a
revised video on the same date cannot reuse the old cached MP4. The manual
`republish` input intentionally bypasses the same-day duplicate guard; it is
false by default and is never enabled by the daily schedule. Old platform posts
are not deleted when publishing a revision.

TikTok and YouTube have no schedule here; the workflows are manual. Their
existing authorization and platform approval are still required. TikTok fails
instead of silently downgrading public content to private or claiming a pending
upload was published. YouTube reports the actual visibility returned by the
API and fails if it differs from the requested visibility.
The legacy Facebook group workflow also uses the new video/hash and defaults
to video-only: a failed group video cannot silently become a photo/feed post.

Local run, after `npm install`:

```sh
npx playwright install chromium   # once per machine
npm run build && npm run social:reel
```

The workflows that build the reel (`daily-deploy.yml`, `tiktok-daily-reel.yml`,
`youtube-daily-short.yml`) install the headless Chromium right after `npm ci`.
