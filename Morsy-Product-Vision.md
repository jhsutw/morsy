# Morsy — Product Vision & Current Thinking

*Organized from your product specification and our discussion. Updated November 12, 2026.*

## 1. The idea

Morsy is an AI-native 3D video generation and editing platform that lets people create realistic videos starring themselves using personal photos, real-world locations, and natural-language instructions.

**Product one-liner:** Transform personal photos and real-world places into photorealistic videos, with creative control through an AI director and an interactive 3D editor.

**Core experience:** Choose a place. Upload a selfie. Generate your story. Direct with AI. Perfect in 3D.

The goal is to make professional-quality video creation accessible without requiring filming, modeling, animation, or editing experience.

## 2. The problem to solve

Creating a personal cinematic video normally requires footage, suitable locations, camera work, editing, and sometimes animation or visual effects expertise.

Morsy aims to combine the accessibility of conversational generation with the precise control of a structured 3D production environment. Users should be able to revise a specific camera angle, action, object, or shot while preserving as much of the rest of the video as possible.

## 3. The intended user journey

1. **Provide references:** Upload authorized selfies, full-body photos, food, objects, or environmental images.
2. **Choose a location:** Search for a real place, such as a restaurant, café, hotel, or tourist attraction. Personal photos and location selection can be combined.
3. **Describe the story:** Tell the AI director what should happen, the desired style, and the video length.
4. **Review the production plan:** Discuss the storyline, shot sequence, actions, camera movements, lighting, dialogue, pacing, and transitions before generation.
5. **Generate the video:** Produce a realistic video featuring the user in the chosen environment.
6. **Refine it:** Make changes through conversation or direct 3D editing.
7. **Export:** Produce a finished video suitable for platforms such as TikTok, Instagram Reels, and YouTube Shorts, with appropriate AI-generated disclosure.

## 4. The five core capabilities

### Photorealistic personal video generation

Generate videos featuring a recognizable representation of the user from limited reference materials. The intended result should resemble live-action filming rather than stylized animation.

Key objectives include consistent appearance across shots, natural motion and interactions, recognizable environments, and coherent lighting. These are technical goals, not guaranteed capabilities of the initial version.

### Conversational AI director

The AI director acts as a creative collaborator throughout planning, generation, and editing. It should:

- Turn a description into a structured production plan.
- Discuss and revise creative choices.
- Explain planned actions and recorded production decisions.
- Translate editing requests into changes to the project.
- Target individual shots or scene elements while preserving unaffected work.

Example: “Move the camera 30 degrees to my left, make the lighting warmer, and keep everything else unchanged.”

### Interactive 3D editing

Users should be able to directly manipulate:

- **Cameras:** Position, angle, focal length, field of view, and movement paths.
- **Characters:** Position, pose, expression, movement, and object interactions.
- **Objects and environments:** Placement, orientation, materials, lighting, and composition.
- **Timeline:** Shot order, duration, transitions, and selective regeneration.

Conversational and manual editing must operate on the same underlying project.

### Location-aware scene generation

Users should be able to identify a real-world place through Google Maps integration. Morsy would then use appropriately authorized references to understand and reconstruct its environment.

Location identification and image permissions are separate concerns: finding a place or a publicly visible image does not automatically grant permission to use that image for reconstruction or generation.

Missing geometry may need to be estimated. The product should distinguish verified reference details from generated or inferred elements.

### Reusable location scene library

Appropriately licensed environments should be reusable across projects and users. A restaurant scene could support many different personal videos without reconstructing the environment each time.

Each location asset may include location metadata, authorized references, geometry, objects, materials, lighting, camera reference positions, version history, and licensing provenance.

Shared environment assets must remain separate from private photos and personal digital identities.

## 5. Two complementary editing experiences

| Mode | Intended experience |
| --- | --- |
| Simple mode | Upload references or select a location, describe a video, review the plan, generate, revise through conversation, and export. |
| Advanced mode | Open the structured 3D scene, manually adjust cameras, characters, objects, lighting, and motion, then preview or regenerate affected shots. |

Users should be able to move between these modes without creating separate versions of the project.

## 6. The underlying technical concept

The intended architecture is a hybrid of structured 3D production and generative video.

A persistent scene representation maintains geometry, characters, objects, materials, cameras, lighting, animation, and spatial relationships. This representation provides a control layer for generating and editing photorealistic video.

The main components are:

1. AI director for planning and structured editing operations.
2. Location intelligence for place identification and authorized reference discovery.
3. Scene reconstruction for building 3D-aware environments.
4. Reusable scene library for authorized location assets.
5. Structured scene graph as the shared project representation.
6. Interactive 3D editor for direct manipulation.
7. Generative video engine for realistic output.
8. Quality evaluation for identity, scene consistency, motion, and instruction adherence.

**Central design principle:** Conversation and direct manipulation should change the same scene state, which then guides the output.

The exact method for turning edited 3D information into photorealistic video remains an implementation and research question.

## 7. Flagship example: a restaurant vlog

A user has a selfie and a photo of their pasta. They select the restaurant and request:

> “Create a 30-second cinematic restaurant vlog featuring me walking in, ordering pasta, tasting the food, and sharing my experience.”

Morsy checks for an authorized reusable environment. If none exists, it uses permitted references to construct a new scene.

The AI director proposes:

| Shot | Content |
| --- | --- |
| 1 — Arrival | The user enters the restaurant, followed by the camera. |
| 2 — Food introduction | A cinematic close-up introduces the pasta. |
| 3 — First bite | The user picks up a fork, tastes the food, and reacts. |
| 4 — Review | The user faces the camera and delivers their provided review. |
| 5 — Closing | A short closing moment finishes the story. |

If the eating motion looks unnatural, the user can request a change to shot 3 and adjust its camera angle without intentionally changing the other shots.

The resulting video is an AI-created representation, not evidence of an unaltered real-world event.

## 8. Quality objectives and boundaries

- **Character consistency:** Preserve recognizable facial features, hair, proportions, and clothing across shots.
- **Scene consistency:** Keep environmental details and object arrangements coherent.
- **Editing consistency:** Minimize unrelated changes when a user edits one element.
- **Natural interaction:** Improve motion, expressions, and contact with objects.
- **User control:** Let users understand, revise, and override production decisions.
- **Identity consent:** Use authorized likenesses and provide control over storage, reuse, and deletion.
- **Asset provenance:** Track permissions for reference material and reusable scenes.
- **Transparency:** Support disclosure of AI-created content and distinguish reconstructed details from inferred ones.

These objectives require validation; the specification does not assume that the first version can guarantee them.

## 9. Potential applications

The initial product examples emphasize personal restaurant, café, travel, hotel, and lifestyle videos.

The broader vision includes influencer content, brand advertising, fashion, personal storytelling, and professional cinematic editing.

Longer-term possibilities include digital doubles, stunt previsualization, and virtual production. Film-quality use would require substantially stronger reconstruction, animation, simulation, and rendering capabilities.

## 10. Current prototype versus intended product

A first local Morsy Studio prototype was built in `/Users/hsu/Desktop/Morsy`.

Its purpose is to establish the editable scene, storyboard, and director-control foundation. It is a 3D previsualization editor, not the complete photorealistic generation platform.

### Implemented in the first build

- Procedural 3D demo environments with a placeholder character and objects.
- Per-shot camera, position, lighting, and basic motion controls.
- Storyboard creation, duplication, ordering, deletion, duration, and playback.
- Private photo reference management in browser-local storage.
- A limited Chinese/English rule-based director that edits scene parameters.
- Undo/redo, local persistence, and JSON project import/export.
- Silent WebM previsualization export with landscape, portrait, and square output options.

The original build passed five core logic tests, a production build, and browser checks covering rendering, editing, persistence, and video download. These results describe that build; they are not a new verification performed for this document.

### Not yet implemented

- Free-form generative AI direction and automatic story planning.
- Photorealistic video generation.
- Personal digital humans or identity reconstruction from photos.
- Photo-based 3D environment reconstruction.
- Google Maps location search and authorized reference retrieval.
- A production shared location asset library.
- Model-based selective shot regeneration or consistency evaluation.
- Audio, dialogue generation, or MP4 encoding.
- Accounts, cloud storage, collaboration, and production infrastructure.

Uploaded photos currently remain reference materials. They do not become a personalized character or reconstructed scene.

## 11. Decisions still open

The conversation establishes the product vision, but does not yet settle:

- The first customer segment and narrowly defined launch use case.
- Which generative models and reconstruction methods to use.
- How strongly the selected video engine can follow the editable 3D scene.
- The minimum reference material required for acceptable identity and scene quality.
- Generation latency, per-video cost, and infrastructure budget.
- What can be guaranteed when regenerating only one shot or element.
- Location partnerships and reference-image licensing arrangements.
- Account, storage, retention, deletion, and consent workflows.
- Pricing, business model, launch schedule, and measurable acceptance criteria.

## 12. Suggested next milestone — not yet a committed decision

A practical next milestone is one end-to-end restaurant-video workflow: authorized user references, a reviewable AI-generated storyboard, a chosen environment, generation of a short video, and regeneration of one selected shot.

This would test the central product promise: whether users can obtain a recognizable, realistic personal video and make a meaningful targeted edit while retaining sufficient control and consistency.
