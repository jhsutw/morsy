# Morsy local production workflow implementation plan

## Primary goal

Users can manage durable local projects, direct and review scene changes, submit explicitly authorized generation jobs through configured services, and inspect real results without losing their editable 3D project. With no credentials, local editing remains usable and unavailable capabilities are clearly identified.

## Phase 0 — Documentation discovery

**How this serves the primary goal:** Establish real contracts and limits before connecting external services or changing project storage.

- Existing implementation: `src/project.js` supplies `newProject`, `newShot`, `validateProject`, `direct`, `shotAt`, and `totalDuration`; `src/stage.js` supplies the real Three.js renderer.
- Backend discovery reads Node HTTP, filesystem, and fetch documentation, then documents a local HTTP contract; external generation uses an explicit adapter contract rather than an invented vendor API.
- Google Places Text Search uses the documented POST endpoint and field masks: https://developers.google.com/maps/documentation/places/web-service/text-search.
- HyperFrames skills document the frame-seeking contract in `references/types/3d.md` and `references/runtimes.md`. Installed skills alone are not a runtime integration.
- Verify: agent findings include exact sources, APIs and known gaps.
- Guard: do not equate metadata lookup with licensed image retrieval; do not claim scene reconstruction from demo geometry.

## Phase 1 — Persistent local backend and service adapters

**How this serves the primary goal:** Projects survive browser clearing and process restarts; services operate through validated server-side contracts with private credentials.

- Add loopback HTTP backend, local project envelopes with optimistic revision checks, soft deletion, validation, and bounded requests.
- Add capability reporting, validated review-only AI director proposals, configured video job lifecycle, cancellation and truthful errors.
- Persist generation jobs and interrupt unfinished jobs on restart rather than fabricate completion.
- Add Google Places metadata search with explicit external-request consent.
- Reference: existing project validator; Node official APIs; documented `docs/API.md` adapter contract.
- Verify: persistence/restart, conflicts, invalid requests, origin/host rejection, no secret disclosure, failed and cancelled jobs.
- Guard: no browser-held API keys, arbitrary URL fetches, paid requests during tests, or fake successful outputs.

## Phase 2 — Connected studio workflows

**How this serves the primary goal:** Users can discover and operate the backend capabilities from the editor and understand exactly what will be transmitted or changed.

- Preserve the scene editor while adding project management, service status/setup, director preview/apply, generation jobs and result preview.
- Explicitly authorize external prompts and optional private reference transmission.
- Prevent stale director proposals or generated results from silently replacing newer work.
- Keep offline commands, import/export, storyboard and playback working.
- Reference: server API contract and existing studio behavior.
- Verify: browser tests covering saving/loading, edits, director review, no-provider errors, cancellation and persistence.
- Guard: no silently discarded dirty edits or misleading enabled generation states.

## Phase 3 — Automation and editable export bridge

**How this serves the primary goal:** The same project can be inspected and exported through reproducible automation without duplicating editing semantics.

- Add a useful JSON CLI over the real project/backend operations.
- Where feasible export a deterministic editable HyperFrames composition driven by the same scene parameters.
- Reference: installed CLI-Anything methodology and HyperFrames seek contract; CLI must not reimplement a fake renderer.
- Verify: CLI JSON workflows, exported composition timing/structure, actual render only if runtime dependencies are available.
- Guard: bridge existence is not proof of MP4 encoding or photorealistic generation.

## Phase 4 — Acceptance and documentation

**How this serves the primary goal:** The delivered application is runnable and its limitations are clear to the next developer and user.

- Run logic/backend tests, build, browser acceptance, security checks and an independent code review.
- Update English README, environment example and API documentation with exact commands and current capabilities.
- Preserve original product vision and distinguish deferred research objectives from completed implementation.
- Verify source and delivered project match; no credentials, private data or test output are shipped.
- No Git remote or PR is configured for this local folder, so PR babysitting and publishing are not applicable.
