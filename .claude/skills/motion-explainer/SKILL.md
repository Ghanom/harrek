---
name: motion-explainer
description: Make motion-graphics explainer videos in code with Remotion (React + TypeScript), on any topic and in any form, narrated/music-led/text-only, 9:16/16:9/1:1, with a starter template and full agent pipeline.
---

# Motion explainer

Make a motion-graphics explainer in code with Remotion 4 (React + TypeScript, 30 fps), about any topic and in the form that fits it: narrated, music-led or text-only; 9:16 by default, or 16:9 or 1:1; flat 2D by default or any style the brief asks for. Full agent pipeline: brief, fact-checked research, script, timing locked to voice/music, chapters built and independently polished by agents, captions, SFX, music, loudness master (-14 LUFS / -1.5 dBTP) and QA.

## Pipeline (13 steps)
1. Brief (topic, one takeaway, form, timing source, length, aspect, style, audience, tone, voice source, quality bar).
2. Research + adversarial fact-check -> briefs/facts.md with {claim, convention, primary source}.
3. Script: 3 angles + 2 judges -> merge -> briefs/script.md + storyboard.md (START, timed beats, END, accuracy notes). Narration <= 2.1 words/s, one idea per chapter.
4. Timing source first (voice take): give user prompt-card page; don't time finely before real take.
5. Split, verify, align voice: vo_split.py normalises, cuts per chapter, transcribes, measures onsets, writes voTiming.ts + vo-words.md, stretches durations. After any voice change run sync_drift.py.
6. Kits (only when needed): parametric kits drawn in 2+ chapters, driven by state, anchors function, showcase.tsx.
7. Chapter packs: make_packs.py -> briefs/packs/Cxx.md (spec, real word times, storyboard, prev END, next START, facts, kit APIs).
8. Build chapters: builder then independent polish pass; record real END in briefs/ends/Cxx.md; commit per chapter.
9. Joins pass: pixel-diff composite END-20..END+5 for continuing subjects (mean <=2/255, max <=20/255).
10. Captions + counter pass: page long lines (max 2 rows), measure contrast with captions off.
11. SFX, music, mix, master: hang SFX on beats; voice >=6dB over SFX; render FINAL=1; master to -14 LUFS/-1.5 dBTP (refuses missed target).
12. QA master: 4 read-only lenses (sync, mix, retime regressions, first-time viewer); skeptic-verify; re-render + re-master once.
13. Deliver: video in out/final/, delivery note, clean scratch, commit.

## No voice path
Planned times (lines.ts with phrase windows at 2.1 words/s), captions word-by-word, beats tagged // sync; silent render or add music bed. Music-led: lock track, bpm + first downbeat, beats on grid. Text-only: planned-times path permanent, ~3 words/s on-screen text.

## 20 rules that matter most
1. Timing source first; sync to measured onsets (planned times until then).
2. One timing source; every frame BEATS.x +/- offset; tag beats // sync or // free; simulate after re-time.
3. Every narrated/written thing visibly happens on its word.
4. Read every beat frame at 270px short side; break face traps.
5. Subject fills >=35% of frame short side; dim non-focal layers >=40%.
6. Beat-carrying detail >=8px (per 1080px short side) with 3x halo; thin lines/windows >=40px.
7. Draw the real thing: write 2-3 identifying features first; no uniform clip-art; <=3 rings at once.
8. Subject continues across join = numeric contract (handoffs.ts); upstream owns END, downstream frame 0 equals it.
9. fade keeps outgoing scene opaque; fade glows 1->0 over last 15 frames; focusPull between similar silhouettes.
10. CAPTION_BAND calm with captions on: contrast >=4.5:1 measured with captions off; flash multiply scrim full 4 frames before light ramps.
11. Text never stacks: line N fully gone 2 frames before line N+1 first word; max 2 rows; one new block at a time; last line end title held to final frame.
12. If counter shown, TRACKER_BAND clear at camera MAX zoom.
13. Shadows darker tone of same hue; screen for light, multiply for dark; no olive/khaki.
14. No pops: never return null on visible layer; no luma step >20/255 outside flash/designed cut.
15. Hook: frame 0 is thumbnail; by frame 5 motion outside platform UI zones; sound by 0.1s; first camera key at frame -30.
16. VO <=2.1 words/s (text alone ~3 words/s); one idea per chapter; beats >=0.7s; counter spoken values rest >=1.4s.
17. No number on screen without {claim, convention, primary source} in facts.md.
18. Audio files start at sample 0, fade in 3-10ms after filters, tails below -60dBFS, body 120-600Hz.
19. Voice clips cut at real pauses; every clip's first and last words verified.
20. Never trust builder's report: independent polish pass re-renders and measures.

## Setup
Copy assets/template to new project folder; run doctor.sh; npm install; ensure Chrome; tsc + render 0.25 demo; study demo chapters C01/C02; set ASPECT, FILM config, palette, backdrop/texture, fonts; fill CLAUDE.md TODOs; commit. Resume via RESUME.md + CLAUDE.md + git status/log/diff.

## Agents
Orchestrator owns shared files (chapters.ts, registry, theme, config, caption lines, palette, audio data); handoff agent between chain chapters. Builders edit only their chapter folder from pack. Agent budget 2 at a time by default, two lanes. Each agent own scratch folder + progress note. Restart crashed agent with RESUME NOTE.

## Output folders
out/final/ (deliverables), out/chapters/<id>/, out/film/ (+review/), out/kits/<kit>/, out/qa/<topic>/, out/_archive/. Agents put extras in item scratch/.

## References
forms.md (form/style/aspect), pipeline.md (detailed procedure), rules.md (evidence+numbers), lessons.md (before first build), audio.md (voice/SFX/music/loudness), orchestration.md (templates/schemas/budget), remotion-patterns.md (transitions/handoffs/captions/camera), accuracy.md (fact-check workflow).

License: see source repo (Marwanenoudouar10/motion-explainer).
