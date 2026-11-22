# Morsy Studio

> **Work-in-progress checkpoint — November 22, 2026.** Published at the owner’s request before completion. The new backend, connected frontend, and HyperFrames bridge are unfinished and have not passed integrated acceptance testing. Feature descriptions below include work being implemented; they are not release guarantees. See [current development status](./docs/DEVELOPMENT-STATUS.md).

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
- Export of deterministic HyperFrames compositions driven by the actual Three.js scene renderer.

Reference photos remain reference material. The previsualization character is a generic stand-in.

## Configure External Services

Copy `.env.example` to `.env` and edit it locally. Restart the server after changing configuration. Never commit `.env` or paste credentials into the browser.

- **AI director:** an OpenAI-compatible Chat Completions endpoint and model. Prompts and scene controls are transmitted only after authorization in the interface. Reference photos are not sent to the director. Generated proposals are validated, reviewed, and explicitly applied; stale proposals are rejected.
- **Video generation:** a gateway implementing the documented `morsy-video-gateway-v1` contract. A vendor-specific gateway is required; an arbitrary video API URL is not automatically compatible. Jobs store the source revision, actual provider status, failures, and output links. Sending reference photos is a separate opt-in. Cancelling tracking does not guarantee the provider stops processing or charging.
- **Places:** Google Places Text Search using a server-side key. Location selection stores metadata; it does not license photos or reconstruct the selected location.

Configured status means settings exist, not that a provider has passed a live generation test. No commercial provider was selected or used during development. See `server/providers.js` for the current gateway implementation (standalone API documentation is still pending).

## HyperFrames Export

Download a JSON project from Morsy, then export to a new directory:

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
npm test
npm run build
```

Browser acceptance checks are in `tests/browser-smoke.mjs`; start the local application before running them. Provider integration tests use local test servers, not paid generation services. A test gateway response does not establish visual quality or compatibility with a particular commercial model.

## Project Structure

- `src/project.js`: shared scene schema, validation, timeline, and offline edits.
- `src/stage.js`: actual Three.js environment, cameras, lights, and motion.
- `src/main.js`: editor and preview controls.
- `src/workspace.js`: project library, connections, director review, places, and jobs.
- `server/`: loopback API, atomic storage, provider adapters, network validation, and jobs.
- `integrations/export-hyperframes.mjs`: deterministic HTML video export.
- `scripts/`: application startup and automation.
- `tests/`: scene, storage, API, provider, export, and browser checks.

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

## Technical References

[Three.js](https://threejs.org/docs/) · [Vite](https://vite.dev/guide/) · [Google Places](https://developers.google.com/maps/documentation/places/web-service/text-search) · [HyperFrames](https://github.com/heygen-com/hyperframes)
