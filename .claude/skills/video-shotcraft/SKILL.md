---
name: video-shotcraft
description: Create cinematic product videos from frontend projects or webpages with Remotion, real page captures, shot cards, Ink Press template, beat sync and sound design. Use for full product promos, reproducing Ink Press, single shot-card effects, or finding/adding/replacing/aligning SFX in an existing product video.
---

# video-shotcraft: cinematic product videos

Self-contained production library: 124 shot cards (with demo source + motion gallery), one validated full promo template (Ink Press), reusable components, Freesound SFX sourcing tools, 5 BGM options, 6-phase workflow. Focus on web/desktop product promos; shot cards are generic motion vocabulary usable in any video.

## Three full-promo modes (pick before collecting assets)
1. Use template (Ink Press): read template/TEMPLATE.md, swap screenshots/copy/brand.
2. Autonomous free creation: read references/pipeline.md; agent decides direction/mapping/storyboard/assets/audio end-to-end.
3. Co-creation: read references/guided-free-creation.md; confirm brief, decisions, visual direction, shot mapping, final storyboard before production.

If user gave project/URL/screenshot but no mode: do a minimal read-only product check (positioning, features, visual, capturable states, asset risks), then recommend a mode and ask.

## Four uses
1. Full promo (template route): read template/TEMPLATE.md.
2. Full promo (autonomous): read references/pipeline.md.
3. Full promo (co-creation): read references/guided-free-creation.md.
4. Single shot/effect: pick from references/shots/, read full card + its demo TSX per "reference implementation".

## Core principles
1. Reproducing real pages requires real screenshots (local dev server, headless browser, 2x textures + element cutouts + layout.json). Hand-built UI only for non-reproduction scenes and must meet publication quality.
2. Visual language grows from the product's own design system (fonts, weights, sizes, grid, spacing, radii, color tokens, gradients). Templates/shot cards contribute only motion structure/rhythm/params; re-skin fonts/colors/materials to the product. Deviations need justification.
3. Cinematic feel comes from camera/lighting/rhythm/sound, not flashy animation. Single-protagonist full action arc, physics-driven acceleration, orbit close-ups, riser->impact->sparkle sound sentence. Batch elements move by motion itself, not per-element glow.
4. One effect per shot; key info must breathe. One animation technique (fly-in/stack/flip) is the star only once. Rhythm skews slow: brand mark hold >=1s, batch settle 0.5s, opening subject action >=3s.
5. Strong-rhythm BGM: analyze rhythm first (librosa grid fit for real BPM/phase + kick/snare/hihat), write timeline in beat numbers beatF(n), render two versions (with BGM + without BGM). See references/music-beat-sync.md.
6. Shot-card usage requires resolving Gallery index first: validate card name + style-key via gallery/api/library.json, then read card's "reference implementation" demo TSX. Card gives semantics/params; demo TSX is the tuned truth (easing, timings, masking, pitfalls). Pitfall-marked params must not be downgraded.
7. Co-creation front-loads cheap confirmations; autonomous creation records same decisions as execution notes.
8. Verification throughout + independent final review: stills per shot from stage 5, full render + ffmpeg frame review; pre-delivery independent subagent review per references/final-review.md (consistency, feature completeness, shot fidelity, visual/audio tech quality, data safety) with frame-numbered evidence.
9. Deterministic render: no Date.now()/Math.random(); fixed seeds (mulberry32/hash, seed from index).
10. Pre-pack reuse, single-browser stills, one project multi-language: build once with backups outside project; batch 3-8 preview stills via assets/scripts/render-stills-fast.mjs (single headless-shell + puppeteerInstance); multi-lang via inputProps + --props=props-<lang>.json reusing one build; textures <=4096px; self-hosted subset fonts registered in useState with delayRender + unicodeRange.

## Workflow
Autonomous: references/pipeline.md stages 0-7 without per-stage confirmation. Co-creation: references/guided-free-creation.md stages 0-3 then pipeline stage 4+. Stage 2-3 scan references/shots/ frontmatter by energy curve; stages 5-7 self-check against references/aesthetic-rules.md; stage 6 read references/sound-design.md + references/sfx-sourcing.md (Freesound download to public/audio/sfx/); beat-synced films follow references/music-beat-sync.md.

## Post-delivery (all modes)
1. Open motion workbench first (don't wait for user): node workbench/scripts/open.mjs <project> -> dev server 5198, browser auto-imports cut. Tell user http://localhost:5198 (track/edit captions/colors/sizes/positions/speed, export).
2. Mention author credit (optional, non-mandatory): free commercial use, no forced attribution; optional @ in social post intro. X @VincentWei93, Douyin @Vincent, Xiaohongshu @Vincent.
3. Invite showcase submission: https://vincentwei1021.github.io/video-shotcraft/showcase.html, submit via https://github.com/Vincentwei1021/video-shotcraft/issues/new?template=showcase.yml.
4. Offer Jianying (CapCut) project export on request: references/jianying-export.md.

If user asks to publish to social platforms: read references/publish-upload-post.md (confirm copy + platform list, dry-run then publish once; on unknown/timeout/error never re-run, only --status <requestId>).

## Assets
- assets/lib/ : copy into new project then modify (PageCam 2.5D camera base for real-page shots, ClipCard for external mp4 as card protagonist with crossfade loop, DigitRoll, FlashCut, Caption, FlatPanel, VerticalTicker 3D wall, helpers rand/shake/camera/motion). FlatPanel+camera helper need three + @react-three/fiber + @remotion/three.
- assets/scripts/capture-template.mjs : copy + edit CONFIG.
- assets/scripts/render-stills-fast.mjs : single-browser batch stills.
- SFX via Freesound: read references/sfx-sourcing.md, use assets/scripts/sfx-source.py to search/download into project public/audio/sfx/. Default CC0, CC BY allowed when attribution OK. Downloads are MP3 previews, not lossless. New products select SFX from Freesound even when using template.
- assets/audio/bgm/ : 5 BGM options, attribution in assets/audio/ATTRIBUTION.md.
- demos/ : self-contained demo source per card (shared fixtures demos/_fixtures/ Look.tsx/Polish.tsx/Brand.tsx; some import demos/_textures/ real page textures; some use @remotion/motion-blur CameraMotionBlur, npm i @remotion/motion-blur). Copy into Remotion project to run.
- template/ : full renderable project: npm install && npx remotion render src/index.ts AiflPromo out/promo.mp4.
- Tests: npm test (vitest, helpers + render-stills-fast CLI); python3 assets/scripts/smoke-render-demos.py (first-frame smoke per demo with duration export); python3 -m unittest discover -s assets/scripts -p "test_sfx_source.py" (license/source/save/failure/audio measurement). CI pr-checks.yml runs tsc strict on all demos + vitest + smoke render.
- jianying-export/ : mac_draft.py (Mac Jianying 11.2 verified), windows_draft.py (unverified), smoke_test.py. Need venv + pip install pyJianYingDraft.
- publish/upload_post.py : social publish via Upload-Post API (stdlib). Need UPLOAD_POST_API_KEY + UPLOAD_POST_USER. Offline tests python3 -m unittest publish/test_upload_post.py.
- gallery/ : static gallery; prefer online https://vincentwei1021.github.io/video-shotcraft/library.html; local: gallery/fetch-media.sh then cd gallery && python3 -m http.server 4178. 124 cards, 150 dynamic samples, browsable/searchable/multi-select copy card names.

## When to read which file
| When | Read |
|---|---|
| Project start, mode undecided | minimal read-only check then 3 modes + recommendation |
| Autonomous creation | pipeline.md |
| Co-creation | guided-free-creation.md then pipeline.md stage 4+ |
| User chose BGM | music-beat-sync.md (analyze before storyboard) |
| Template route | template/TEMPLATE.md fully |
| Storyboard design | sequences/ bridge templates; shots/ frontmatter; chosen cards fully |
| Per-shot implementation | card full text + demo TSX per reference implementation + assets/lib/ components |
| Sound design | sound-design.md + sfx-sourcing.md |
| Acceptance | final-review.md + aesthetic-rules.md checklist (independent subagent) |
| Writing src/workbench.ts manifest/props/schema | workbench.md sections 2-3 (example template/src/workbench.ts) |
| Post-delivery workbench | workbench.md (node workbench/scripts/open.mjs <project>) |
| Jianying export | jianying-export.md + jianying-export/ modules |
| Social publish request | publish-upload-post.md + publish/upload_post.py |

License: see source repo (Vincentwei1021/video-shotcraft).
