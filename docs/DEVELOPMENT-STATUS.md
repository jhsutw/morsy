# Development checkpoint

Published November 22, 2026 at the owner’s request, before finishing this upgrade.

## Included work

- Existing Three.js editor and browser previsualization workflow.
- In-progress local HTTP backend, atomic project storage, configuration, director/video gateway adapters, and network validation.
- In-progress connected workspace interface for projects, proposals, generation jobs, and places.
- HyperFrames export bridge that bundles the actual scene renderer into a deterministic composition.
- Environment example, development launcher, and implementation plan.

## Not yet verified or finished

- Full frontend/backend integration and browser acceptance.
- API/provider/storage test suite and API documentation.
- Production build and full regression test run for this checkpoint.
- Final HyperFrames check, MP4 render, and output inspection after the latest exporter changes. An earlier check identified bundled-library lint findings; the exporter was changed to separate vendor code, but final acceptance is pending.
- Morsy-specific CLI-Anything harness. The skill is installed on the development machine, but no completed harness is included.
- Any live paid-provider integration or quality evaluation. No provider has been selected or configured.

## Continue from here

1. Review docs/IMPLEMENTATION-PLAN.md and the existing partial implementation.
2. Complete API contract and meaningful persistence/security/provider tests.
3. Finish wiring src/workspace.js to the editor and verify project save/load, proposal review, and generation states.
4. Run npm test, npm run build, browser acceptance, and real HyperFrames export/render validation.
5. Update README capability claims to match verified behavior.

The Desktop/Morsy folder remains the earlier local version; this GitHub snapshot includes the unfinished upgrade from the separate working directory. Private local projects, credentials, dependencies, and generated video artifacts are excluded.
