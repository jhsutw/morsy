# Morsy Studio

> **Status — December 1, 2026.** The local workflow (projects, director review, generation jobs, composition export) is integrated and passes automated API and browser acceptance tests against local mock providers. No commercial AI or video provider has been connected or evaluated, and no MP4 has been rendered through HyperFrames yet. See [current development status](./docs/DEVELOPMENT-STATUS.md).

A local 3D previsualization studio with durable projects, reviewable AI-director proposals, configurable video-generation jobs, and a deterministic HyperFrames export bridge.

**Status:** local production-workflow MVP. This is not yet the complete photorealistic platform described in the design document. Reference photos do not reconstruct a personal digital human or a real-world 3D environment.

## Design Document

See [Morsy — Product Vision & Current Thinking](./Morsy-Product-Vision.md) for the intended user experience, core capabilities, architecture, and unresolved research questions. This README describes the current implementation.

## Run Locally

Requires Node.js 22.12 or later.

```sh
npm install
npm run dev
```

Open http://127.0.0.1:5174. The development command starts both the Vite frontend and the local API on port 4317. Both bind to the loopback interface.

For a built application:

```sh
npm run build
npm start
```

Open http://127.0.0.1:4317. Keep the terminal running while using the application.

## What Works Without Credentials

- Three procedural environment presets, placeholder characters, furniture, food, lighting, and shadows.
- Per-shot camera angle, distance, field of view, character/object position, basic actions, and lighting.
- Direct camera manipulation, storyboard creation, reordering, duplication, deletion, duration editing, and playback.
- Offline Chinese/English editing commands operating on the same scene data as manual editing.
- JPEG, PNG, and WebP photo references, stored privately in the local project.
- Multiple projects saved to local disk, revision checks to prevent overwriting newer edits, and recoverable project archiving.
- JSON import/export, undo/redo, and a browser-local working draft.
- Silent browser-recorded WebM previews, with landscape, portrait, and square output.
- Export of deterministic HyperFrames compositions driven by the actual Three.js scene renderer, from the studio (**Export composition**) or the command line.

Reference photos remain reference material. The previsualization character is a generic stand-in.

## Configure External Services

Copy `.env.example` to `.env` and edit it locally. Restart the server after changing configuration. Never commit `.env` or paste credentials into the browser.

- **AI director:** an OpenAI-compatible Chat Completions endpoint and model. Prompts and scene controls are transmitted only after authorization in the interface. Reference photos are not sent to the director. Generated proposals are validated, reviewed, and explicitly applied; stale proposals are rejected.
- **Video generation:** a gateway implementing the documented `morsy-video-gateway-v1` contract. A vendor-specific gateway is required; an arbitrary video API URL is not automatically compatible. Jobs store the source revision, actual provider status, failures, and output links. Sending reference photos is a separate opt-in. Cancelling tracking does not guarantee the provider stops processing or charging.
- **Places:** Google Places Text Search using a server-side key. Location selection stores metadata; it does not license photos or reconstruct the selected location.

Configured status means settings exist, not that a provider has passed a live generation test. No commercial provider was selected or used during development. The full contracts are in [docs/API.md](./docs/API.md). The Connections panel shows each provider as *not configured*, *configured · untested*, *working* or *failing*, based only on real requests made since the server started.

## HyperFrames Export

In the studio, press **Export composition** under *Production*. Morsy saves the revision, builds the composition into its private data folder, lists it, and lets you open it in the browser. The card shows the folder to pass to the HyperFrames CLI.

From the command line, download a JSON project from Morsy, then export to a new directory:

```sh
node integrations/export-hyperframes.mjs morsy-project.json exports/my-film
```

The exporter refuses to overwrite an existing directory. It writes an HTML composition, bundled renderer, and a project snapshot without private reference photos or location metadata. Scene motion is driven by timeline time, so frames can be sought independently.

With the installed HyperFrames skill, run from the exported directory:

```sh
node ~/.codex/skills/hyperframes/scripts/plugin-cli.mjs --cli-version 0.9.78 check --json
node ~/.codex/skills/hyperframes/scripts/plugin-cli.mjs --cli-version 0.9.78 preview
node ~/.codex/skills/hyperframes/scripts/plugin-cli.mjs --cli-version 0.9.78 render --quality draft -o preview.mp4
```

MP4 rendering requires Chrome, FFmpeg, and FFprobe. HTML overlays remain editable; to change 3D scene controls, edit the source Morsy project and export again. This is a 3D previsualization bridge, not a photorealistic video model.

## Storage and Privacy

Projects and generation records are stored outside the frontend source directory in the server's local application-data directory. `MORSY_DATA_DIR` can select a different private directory. Browser drafts also use localStorage, which has a limited capacity. Download JSON backups for important work.

The local server is intended for one trusted user on one machine. It is not an authenticated public or multi-user service. Do not expose it to the internet. External endpoints and output hosts are validated, browser API credentials are never provided, and outgoing provider redirects are not followed.

## Validation

```sh
npm test               # 26 tests: scene logic, API, storage, guards, director, jobs, places, export
npm run test:browser   # 17 steps in installed Chrome against a temporary server and mock providers
npm run build
```

`npm run test:browser` needs Google Chrome. It builds the frontend into a temporary folder and starts its own server, so nothing needs to be running.

To try the connected workflow by hand without credentials, run `npm run mock` and copy the lines it prints into `.env`. Prompt keywords such as `FAIL`, `SLOW` or `NOTJSON` make the mock providers misbehave on purpose.

Passing these tests shows that Morsy follows its contracts and protects the user's work. It does not establish visual quality, cost, or compatibility with any commercial model.

## Project Structure

- `src/project.js`: shared scene schema, validation, timeline, and offline edits.
- `src/stage.js`: actual Three.js environment, cameras, lights, and motion.
- `src/main.js`: editor and preview controls.
- `src/workspace.js`: project library, connections, director review, places, and jobs.
- `server/`: loopback API, atomic storage, provider adapters and status, network validation, jobs, and composition exports.
- `docs/API.md`: the local API, the director contract, and the `morsy-video-gateway-v1` contract.
- `integrations/export-hyperframes.mjs`: deterministic HTML video export.
- `scripts/`: application startup and automation.
- `tests/`: scene, storage, API, provider, export, and browser acceptance checks, plus local mock providers.

## Installed Development Skills

[CLI-Anything](https://github.com/HKUDS/CLI-Anything) and [HyperFrames](https://github.com/heygen-com/hyperframes) skills are installed on the development machine under `~/.codex/skills`. They are not vendored into this repository; other developers must install them separately. CLI-Anything provides the methodology for agent-operated CLI harnesses. Installing a skill does not itself add an application feature.

## Still Outside This Release

- Photorealistic identity reconstruction and reliable cross-shot identity preservation.
- Image-to-3D reconstruction, licensed location-reference discovery, and a shared production scene library.
- Guaranteed enforcement of 3D edits by a generative video model.
- Natural hand-object interaction, facial animation, lip sync, and physics.
- Integrated narration, music, subtitles, and assembly of generated shots into a finished film.
- Accounts, cloud storage, collaboration, billing, and public deployment infrastructure.

These require provider selection, infrastructure, licensing workflows, and measured quality acceptance, not simply API keys.

## Project TODO

_Last reviewed: December 1, 2026. Checked items describe the established prototype. Unchecked items include partially implemented work that still needs integration or verification; they must not be treated as release-ready._

### Completed foundation

- [x] Build a local Three.js studio with procedural scene presets and a placeholder character.
- [x] Add camera, lighting, character position, and object position controls per shot.
- [x] Add storyboard editing, shot durations, playback, and offline director commands.
- [x] Support private photo references, browser draft storage, JSON import/export, and undo/redo.
- [x] Export silent WebM previsualization from the browser.
- [x] Document the product vision in [Morsy-Product-Vision.md](./Morsy-Product-Vision.md).
- [x] Publish the initial development checkpoint to GitHub.

### P0 — Finish and verify the current upgrade

- [x] Finish frontend/backend integration for project creation, saving, loading, archiving, and restoring.
- [x] Verify persistence across server restarts and prevent stale revisions from overwriting newer edits.
- [x] Verify dirty-draft protection during import, project switching, asynchronous saves, and AI requests.
- [x] Finish AI-director proposal review/apply, strict output validation, and stale-proposal rejection.
- [x] Verify video-job submission, actual progress, failure, cancellation, retry, and restart recovery using local test providers.
- [x] Complete provider setup/status UI and accurately distinguish configured, unavailable, and live-tested services.
- [x] Verify explicit consent before external requests and separate consent for sending private reference photos.
- [x] Test private-metadata exclusion, host/origin checks, URL restrictions, request deadlines, and credential isolation.
- [ ] Complete Google Places metadata selection and attribution; clearly distinguish it from scene reconstruction. *Consent, the request, field mask and result mapping are tested with a stand-in transport. Selecting a place in the studio has not been exercised against the live service: that needs a key.*
- [x] Finish the frontend HyperFrames export workflow and safe access to generated composition files.
- [x] Validate deterministic frame seeking, output-directory safety, and exclusion of private references in exported compositions.
- [ ] Render a real MP4 with HyperFrames and verify its duration, resolution, and decoded frames. *Blocked on this machine: needs the HyperFrames CLI and FFmpeg. The composition itself loads and seeks deterministically in Chrome.*
- [x] Add and pass API, storage, provider, export, and browser regression tests; complete a production build.
- [x] Review responsive layouts and browser runtime errors.
- [x] Complete API/provider setup documentation and update capability claims to match verified behavior.
- [ ] Synchronize the tested version to Desktop/Morsy and push the verified upgrade to GitHub. *The work is on the branch `12.1`, pushed to GitHub; `main` is unchanged.*

### P1 — Connect real providers and prove an end-to-end workflow

- [ ] Choose an AI-director model and video-generation provider; configure credentials only on the server.
- [ ] Implement and document the selected vendor's adapter to the video gateway contract.
- [ ] Run explicitly authorized live-provider tests and measure output quality, latency, and cost.
- [ ] Complete one restaurant-video flow: references → reviewed storyboard → generated shot → targeted revision → downloaded result.
- [ ] Preserve shot versions and compare regenerated results without overwriting unrelated shots.
- [ ] Assemble generated shots into a finished video with transitions and export settings.
- [ ] Add narration, music, subtitles, audio mixing, and synchronized MP4 output.
- [ ] Build and validate a Morsy-specific CLI-Anything harness over real application operations. Installing the upstream skill alone does not complete this item.

### P2 — Deliver the core photorealistic product capabilities

- [ ] Create authorized personal digital characters from reference photos.
- [ ] Evaluate identity consistency across shots, angles, expressions, and motion.
- [ ] Add natural poses, facial animation, lip sync, and hand-object interactions.
- [ ] Reconstruct editable environments from authorized location references.
- [ ] Distinguish verified scene details from inferred geometry and generated content.
- [ ] Validate how accurately the video model follows edited 3D cameras, objects, lighting, and motion.
- [ ] Build a reusable location scene library with matching, version history, provenance, and reuse permissions.
- [ ] Keep shared environment assets separate from private identities and photos.
- [ ] Define measurable acceptance criteria for realism, identity, motion, and editing consistency.

### P3 — Prepare for production use

- [ ] Add accounts, authentication, access controls, and private cloud asset storage.
- [ ] Add durable generation queues, concurrency controls, observability, and operational recovery.
- [ ] Implement identity consent, retention settings, export, and deletion workflows.
- [ ] Add cost estimates, spending limits, billing, and usage tracking.
- [ ] Establish backup/restore, automated CI checks, deployment, and monitoring.
- [ ] Validate location/image licensing and AI-generated-content disclosure workflows.
- [ ] Define the launch audience, pricing, supported use cases, and release criteria.

**External dependencies:** provider accounts, credentials, approved spending, and licensed references are still needed for live generation and location reconstruction. Passing mock-provider tests does not establish photorealistic quality or commercial-provider compatibility.

## Technical References

[Three.js](https://threejs.org/docs/) · [Vite](https://vite.dev/guide/) · [Google Places](https://developers.google.com/maps/documentation/places/web-service/text-search) · [HyperFrames](https://github.com/heygen-com/hyperframes)
