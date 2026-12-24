---
name: directing-stickman-videos
description: "Turn topics, notes, articles or scripts into finished 2D stickman (stick figure) & whiteboard animated MP4 videos for explainers, short stories, faceless YouTube, Shorts & TikTok across 20 styles (minimal line art, VideoScribe-style whiteboard, Greek myth, thriller, retro CRT, pixel art, rubber hose, Ghibli, meme). Model Engine (A) delivers storyboards & video-model prompts/clips; Code Engine (B, Autopilot) renders voiced, captioned, SFX-mixed videos locally via FFmpeg (including zero-API pure-code styles B3/B7/B9). Use for 火柴人视频, 白板动画, stickman YouTube thumbnails / 缩略图, installation & setup."
---

# Directing Stickman Videos

Use the Code Engine (B, Autopilot) to render voiced, captioned, SFX-mixed stickman videos locally via FFmpeg across 20 styles (minimal line art, whiteboard, Greek myth, thriller, retro CRT, pixel art, rubber hose, Ghibli, meme). Model Engine (A) delivers storyboards & video-model prompts/clips. B accepts topics, briefs, articles and scripts; default English unless overridden.

## Styles (B-code engine)
- B1 Minimal Line Art, B2 Colorful Hand-Drawn, B3 Retro TV, B4 Survival Thriller, B5 Avatar Explainer, B6 Meme, B7 Pixel Theater, B8 Greek Mythology, B9 Whiteboard Animation, B10 Slice of Life.
- Each style has its own reference guide, voice rules, captions and motion contract. Read the matching style guide before production.

## Pipeline
1. Pick style + ratio (16:9 or 9:16) + duration + sound.
2. Build story, storyboard, voice timings (words.json).
3. Render code-driven animation (Canvas/SVG/FFmpeg), captions, SFX, music.
4. Verify with delivery.compare / delivery.verify; check encoded picture + sound together.
5. Export MP4; QA for frozen frames, contact, captions, loudness.

## Rules
- Every B project: apply installation, language, asset and preview checks before generating. Keep local script and verified word boundaries. Use a matching local font when the primary lacks glyphs. Never strip a language or skip a review.
- Captions: B1-B4 and B6-B9 single-line; B5 up to three semantic lines; B10 up to two. Apply fixed style typography and actual local motion/audio checks.
- All B styles: author requested outputs natively in 16:9 and 9:16, under the dual-format gate.
- For portrait (9:16): ratio-specific readable captions, authored per-shot focal regions, safe-area/visible-action checks and independent 1x phone-size review required.
- Voice: follow B voice recommendations; honor specific requests first; reuse accepted audio; never automatically revoice accepted media.
- No mandatory manual edit; preserve each style's drawing, prompt, reference and output checks.

## References
- Mode execution boundaries, A/B workflow, style selection, production QA, voice continuity, sound system, recommended API providers (OpenSpeaker TTS).
- Installation and onboarding, thumbnail/publishing kit.

License: see repository (kaomei/stickman-video-director).
