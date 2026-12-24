---
name: anything2explainer
description: Turn any topic into a narrated motion-graphics explainer video in Chinese or English, on a black canvas with a star-field or dot-field backdrop, TTS voiceover, subtitles and a chapter progress bar, every frame drawn in code with Remotion.
---

# anything2explainer

Turn any technical/knowledge topic into an original narrated motion-graphics explainer video. Fixed visual system (black canvas with star-field or dot-field backdrop, white line art + purple accents, ultra-bold black type, 44px white subtitle with black outline, bottom chapter progress bar, top capsule HUD); variable content and scale by duration.

## When to use
- User gives a topic ("explain X") wants an explainer video, or wants an article/document turned into a video.
- Not for: replicating an existing video, talking-head, live-action-heavy pieces.

## Hard rules
1. Original: all frames drawn in code; optional B-roll only royalty-free (Mixkit etc.) and registered in MANIFEST; never reuse existing video frames.
2. Facts sourced: every number, English term, year, name on screen must trace to the research doc with a URL; unverified facts never appear (nor get spoken).
3. One running example across the whole piece.
4. GlitchIn only on the core term per shot (<=1); everything else SoftIn.
5. No content in subtitle band (y637-690) or progress bar (y687-720); chapter boundaries need narrative handoff (hook at chapter end, callback at chapter start).
6. Continuous motion + settle: every subtitle block's verb must keep moving until next beat; no full stillness >3s; each shot ends with 30-45 frames stable before exit.
7. One protagonist per shot, light follows protagonist, camera motion; protagonist >=170px or >=96px bold with purple glow; <=1 highlight moment per chapter.
8. Shots by visual unit, not by sentence: short sentences merge into adjacent shot; single shot >=120 frames; don't clear stage if element can carry over.

## Pipeline (8 phases)
0. Create project from template (Remotion 4, ~2GB disk).
1. Research (20 min, 1 agent) -> research doc with sources.
2. Narration + timeline (20 min): write narration.txt, get user approval, run tts_build.py -> wav + timeline.ts + subs.ts.
3. Storyboard (25 min): storyboard_src.md -> render_storyboard.py -> storyboard table.
4. Overlays & primitives (10 min): title/chapter/HUD/progress/footer + 2-5 semantic icons.
5a. Prototype first 30s (15 min) -> user review of style/size/speed/pace.
5b. Parallel build (40 min): 7 groups, 5-7 shots each, motion_check.py gate, selfcheck.py.
6. Render (5 min): tsc -> render.sh -> mp4 + frames + sheet.
7. QC & fix (60-90 min): per-chapter QC agents, fix agents, re-render v2/v3.
8. Deliver: delivery notes, write new lessons back to skill.

## Key files
- template/ : compilable Remotion 4 project (common, ui.tsx, overlay, config, scripts, fonts).
- template/scripts/tts_build.py : TTS + timeline (TTS_ENGINE=auto: zh->edge-tts, en->kokoro).
- reference/* : style-guide, motion-vocabulary, composition-and-light, narration-guidance, narration-storyboard, research-brief, agent-build/qc rules, prompts, lessons.
- examples/rag/ : full sample (4m35s, 44 shots, 8 build groups, 2 QC rounds).

## Quality bar (vs sample)
- One visual focus per frame; protagonist >=170px with light; purple only on current focus; text >=22px; 2-3px white outline black fill; backdrop always present; max object <110px not lasting >45 frames; no debris.
- Three-round purple sweep opening <=2 places total.
- >=3 camera moves per chapter, 30-45 frames easeInOut; motion ends >=30 frames before exit.
- Elements appear within -6..+3 frames of corresponding subtitle; >=1 visible change per sentence.
- Coverage: no hard cuts/empty frames; group boundaries checked by QC.
- Facts verified against research doc.
- Duration within user target (+-15%); zh ~5.5 chars/s, en ~2.9 words/s; piece 5-8% longer than raw voice is by design.
- Chapter boundaries have handoff; progress-bar chapter names/HUD labels are navigation labels (noun phrases, zh <=6 chars / en <=14 chars).
- Subtitles <=16 zh chars / <=48 en chars per block.

License: see source repo (Vincentwei1021/anything2explainer).
