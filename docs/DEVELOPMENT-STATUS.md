# Development status

Updated December 1, 2026, on the branch `finish-p0`.

## Verified

Each item is covered by an automated test that runs without credentials or network access.

- **Projects and storage.** Create, save, open, archive and restore. Saves carry a revision, so a stale tab cannot overwrite newer work. Data survives restarts, a second server cannot share the folder, and an unreadable database is refused rather than overwritten.
- **Draft protection.** Unsaved edits need confirmation before a project switch, a new project, or a JSON import. A draft whose saved project has disappeared stays in the browser as an unsaved draft.
- **AI director.** Offline commands need no consent. A configured director needs explicit consent, never receives photos, and returns a proposal that is reviewed before it is applied. Proposals for an older draft are refused. Invalid provider output changes nothing.
- **Video jobs.** Submission needs consent and a saved revision. Progress, success, failure, cancellation and retry reflect what the gateway reported. Jobs interrupted by a restart are marked failed. Photos are sent only on a separate opt-in.
- **Provider status.** Connections distinguishes not configured, configured but untested, working, and failing, from real requests only.
- **Request guards.** Foreign hosts and origins, cross-site posts, path traversal and private-network provider addresses are refused. Credentials never reach the browser.
- **Composition export.** The studio builds a HyperFrames composition from a saved revision into the private data folder, lists it, and serves only its own files. The composition renders in Chrome and returns the identical frame for the same time. Photos and location details are excluded.
- **Layout and runtime.** No horizontal overflow at phone width, and no runtime errors during the acceptance run.

Run `npm test` (26 tests) and `npm run test:browser` (17 steps, needs Chrome).

## Fixed while verifying

- A browser draft that remembered a project missing from the server could not be saved. It now falls back to a draft, and saving creates a new project.
- The result link of a finished job was hidden when the gateway was a local test gateway.
- Two confirmations in quick succession could resolve the second one as cancelled.
- Cancelling an import could clear a file chosen immediately afterwards.

## Not verified

- **Any commercial provider.** The director and video paths have only talked to the local mock providers in `tests/mock-providers.mjs`. Output quality, latency and cost are unknown.
- **Google Places against the live service.** The request and result mapping are tested with a stand-in transport; no key was available.
- **MP4 rendering.** No composition has been rendered with the HyperFrames CLI. That needs the CLI, Chrome and FFmpeg.
- **Morsy-specific CLI-Anything harness.** Not started.

## Next

1. Choose a director model and a video provider, write the gateway for `morsy-video-gateway-v1` (see `docs/API.md`), and run one authorised live test.
2. Render an exported composition to MP4 and check its duration, resolution and frames.
3. Exercise place selection with a real Places key.
