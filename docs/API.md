# Morsy local API

The backend is a single Node process bound to `127.0.0.1`. It is meant for one trusted user on one machine and has no accounts. Every behaviour described here is covered by `tests/api.test.js`.

- Base URL: `http://127.0.0.1:4317` (`MORSY_PORT`). In development the Vite server proxies `/api`.
- Bodies are JSON objects sent with `Content-Type: application/json`, 20 MB at most.
- Errors are `{ "error": "<code>", "message": "<text for the user>" }` with a matching HTTP status.

## Request guards

| check | result |
|---|---|
| `Host` is not `localhost`, `127.0.0.1` or `[::1]` | `403 host_rejected` (blocks DNS rebinding) |
| `Origin` is neither the server itself nor listed in `MORSY_FRONTEND_ORIGINS` | `403 origin_rejected` |
| `Sec-Fetch-Site: cross-site` | `403 origin_rejected` |
| a write without `application/json` | `415 json_required` (blocks cross-site form posts) |

Responses carry `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and `Cross-Origin-Resource-Policy: same-origin`.

## Health and provider status

`GET /api/health` returns `{ ok, app, version }`.

`GET /api/capabilities` describes each provider without ever exposing a credential:

```json
{ "director": { "status": "untested", "checkedAt": null, "detail": "...", "configured": true, "provider": "host", "host": "host", "model": "name" },
  "video":    { "status": "verified", "checkedAt": "2026-12-01T22:33:00.000Z", "detail": "The last real request succeeded.", "configured": true, "provider": "name", "host": "host", "contract": "morsy-video-gateway-v1" },
  "places":   { "status": "not_configured", "configured": false, "provider": "Google Places" },
  "storage": "local" }
```

`status` is one of:

| value | meaning |
|---|---|
| `not_configured` | the settings are missing |
| `untested` | settings exist, but no request has been made since the server started |
| `verified` | the last real request to the provider succeeded |
| `failing` | the last real request failed; `detail` holds the reason |

Nothing is probed in the background, because a probe can cost money. Status changes only as a result of requests the user authorised, and it resets when the server restarts.

## Projects

A stored record is `{ id, revision, project, createdAt, updatedAt, deletedAt }`. `project` is validated by `validateProject` in `src/project.js`; invalid data is `400 invalid_project` and nothing is written.

| request | result |
|---|---|
| `GET /api/projects` | `{ projects: [summary] }`, newest first. `?deleted=true` lists the trash. |
| `POST /api/projects` `{ project }` | `201` record at revision 1. At most 100 projects (`409 project_limit`). |
| `GET /api/projects/:id` | the record, or `404 project_missing` |
| `PUT /api/projects/:id` `{ project, revision }` | saves and increments the revision. If `revision` is not the stored one: `409 revision_conflict`, nothing written. |
| `DELETE /api/projects/:id` | moves the project to the trash (soft delete) |
| `POST /api/projects/:id/restore` `{}` | restores it; `409 not_archived` if it is active |

Storage is one `database.json` in `MORSY_DATA_DIR`, written atomically (temporary file, then rename) and guarded by `server.lock`, so two servers cannot share a directory. A database that cannot be read is refused at startup and left untouched.

## Director

`POST /api/director` `{ project, selectedShotId, prompt, mode, allowExternal }`

- `mode` is `edit` (default, changes the selected shot) or `plan` (replaces the storyboard with 1 to 20 shots).
- With no director configured, `edit` runs the built-in offline commands and `plan` is `503 director_not_configured`.
- With a director configured, `allowExternal: true` is required (`400 consent_required`). Only the prompt and the scene controls are sent. Reference photos are never sent to the director.
- The reply is `{ project, message, provider: "offline" | "configured", requiresReview: true }`. It is a **proposal**: nothing is saved. The client shows it for review and applies it only to the unchanged draft it was requested from.
- Provider output is reduced to the supported shot keys, shot ids cannot be changed, and the result is validated. Anything else is `502 invalid_director_result` and no proposal is returned.

The provider is an OpenAI-compatible Chat Completions endpoint: `POST {DIRECTOR_BASE_URL}/chat/completions` with `{ model, messages }` and `Authorization: Bearer {DIRECTOR_API_KEY}`. The assistant message must be a JSON object, optionally inside a code fence: `{ "message": string, "shot": {...} }` for `edit`, or `{ "message": string, "shots": [...] }` for `plan`.

## Video jobs and the gateway contract

| request | result |
|---|---|
| `POST /api/jobs` `{ projectId, revision, shotId, prompt, allowExternal, includeReferences }` | `202 { job }` |
| `GET /api/jobs?projectId=` | `{ jobs }`, newest first |
| `GET /api/jobs/:id` | `{ job }` |
| `POST /api/jobs/:id/cancel` `{}` | stops local tracking |

Submitting needs a configured gateway (`503 video_not_configured`), `allowExternal: true` (`400 consent_required`), a saved project at exactly `revision` (`409 revision_conflict`) and fewer than three unfinished jobs (`429 job_limit`). Reference photos are included only when `includeReferences` is `true`.

A job is `{ id, projectId, revision, shotId, shotTitle, shot, prompt, includeReferences, status, progress, provider, providerJobId, outputUrl, error, createdAt, updatedAt }`. `status` moves `queued` → `running` → `succeeded` | `failed` | `cancelled`, and a finished job never changes again. Cancelling stops tracking only: the provider may keep working and charging. Jobs still unfinished when the server stops are marked `failed` on the next start, never completed.

### `morsy-video-gateway-v1`

Morsy does not speak any vendor's API directly. Put a small gateway in front of the vendor that implements two calls under `VIDEO_BASE_URL`:

`POST {VIDEO_BASE_URL}/jobs` with headers `Authorization: Bearer {VIDEO_API_KEY}` and `Idempotency-Key: <job id>`:

```json
{ "contract": "morsy-video-gateway-v1", "idempotencyKey": "<job id>", "prompt": "…",
  "project": { "title": "…", "sceneId": "cafe", "aspect": "16:9" },
  "shot": { "id": "…", "title": "…", "duration": 6, "camera": { "angle": 35, "elevation": 22, "distance": 7, "fov": 45 },
            "character": { "x": 0, "z": -0.9 }, "object": { "x": 0, "z": 0 }, "light": 1.3, "warmth": 0.65, "motion": "orbit", "action": "idle", "notes": "" },
  "references": [ { "name": "me.jpg", "data": "data:image/jpeg;base64,…" } ],
  "disclosure": "AI-generated representation" }
```

It must answer `{ "id": "<provider job id>", "status": "queued" | "running" }`. The id may contain letters, digits, `_`, `.` and `-`.

`GET {VIDEO_BASE_URL}/jobs/{id}` answers `{ "status": "queued" | "running" | "succeeded" | "failed" | "cancelled", "progress": 0-100, "outputUrl": "https://…" }`. `outputUrl` is required on success and its host must be the gateway's own host or listed in `VIDEO_OUTPUT_HOSTS`.

Any other status, a non-2xx reply, invalid JSON, a redirect, or an unlisted output host fails the job with a clear message.

## Places

`GET /api/places?q=<text>&allowExternal=true` returns `{ provider: "Google Maps", places: [{ id, name, address, googleMapsUri, lat, lng, attributions, source }] }`.

It needs `GOOGLE_PLACES_API_KEY` (`503 places_not_configured`) and `allowExternal=true` (`400 consent_required`). It calls Places Text Search (New) with a field mask limited to those fields. Photos are never requested: choosing a place stores its metadata and does not license images or reconstruct the location.

## Composition exports

| request | result |
|---|---|
| `POST /api/projects/:id/exports` `{ revision }` | `201 { export }`. Builds a HyperFrames composition from the saved revision. |
| `GET /api/projects/:id/exports` | `{ exports }`, newest first, 20 at most |
| `GET /api/exports/:projectId/:exportId/<file>` | one composition file |

An export is `{ id, projectId, revision, title, createdAt, width, height, duration, fps, kind, referencesIncluded: false, previewUrl, directory }`. `directory` is the folder to hand to the HyperFrames CLI. Each export gets a new folder under `MORSY_DATA_DIR/exports`; nothing is overwritten. Reference photos and location metadata are left out.

Only `index.html`, `scene.js`, `project.json`, `README.md` and `vendor/*.js` are served, with a Content-Security-Policy that forbids network access from the composition. Building needs the development dependencies (Vite); without them the call is `503 export_unavailable`. One export builds at a time (`429 export_busy`). Set `MORSY_DISABLE_EXPORTS=true` to turn the feature off.

## Outgoing requests

Provider URLs must be HTTPS without embedded credentials. Each hostname is resolved once and the request is pinned to that address. Private, loopback, link-local and metadata addresses are refused, redirects are not followed, and responses are capped at 2 MB with a deadline.

`MORSY_ALLOW_LOCAL_PROVIDERS=true` additionally permits plain HTTP to `localhost` and `127.0.0.1`, for a local model or the mock providers. It does not open the rest of the private network.

## Testing without credentials

```sh
npm run mock        # local director + video gateway on port 4399; prints the .env lines to use
npm test            # logic, API, storage, provider and export tests
npm run test:browser  # full workflow in installed Chrome, against its own temporary server
```

The mock providers prove that Morsy follows the contracts above. They say nothing about the quality, cost or compatibility of a commercial provider.
