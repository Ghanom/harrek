---
name: video-use
description: Edit any video by conversation. Transcribe, cut, color grade, generate overlay animations, burn subtitles for talking heads, montages, tutorials, travel, interviews. No presets, no menus. Ask, confirm, execute, iterate, persist. Production-correctness rules are hard; everything else artistic freedom.
---

# Video Use

Edit any video by conversation. Transcribe, cut, color grade, generate overlay animations, burn subtitles. For talking heads, montages, tutorials, travel, interviews. No presets, no menus.

## Principles
1. LLM reasons from raw transcript + on-demand visuals. Only derived artifact that earns its keep: packed phrase-level transcript (takes_packed.md). Filler tagging, retake detection, shot classification, emphasis scoring derived at decision time.
2. Audio primary, visuals follow. Cut candidates from speech boundaries and silence gaps. Drill visuals only at decision points.
3. Ask -> confirm -> execute -> iterate -> persist. Never touch the cut until user confirms strategy in plain English.
4. Generalize: don't assume video type. Look at material, ask user, then edit.
5. Artistic freedom default. Specific values/presets/fonts/colors/durations/pitch structures are worked examples, not mandates. Only Hard Rules are mandatory.
6. Invent freely: build any technique not described (split-screen, PiP, lower-thirds, reaction cuts, speed ramps, freeze frames, crossfades, match cuts, L/J-cuts). Helpers are ffmpeg + PIL.
7. Verify your own output before showing user. If you wouldn't ship it, don't present it.

## Hard Rules (production correctness, non-negotiable)
1. Subtitles applied LAST in filter chain, after every overlay (else overlays hide captions).
2. Per-segment extract -> lossless -c copy concat, not single-pass filtergraph (avoids double-encoding overlays).
3. 30ms audio fades at every segment boundary (afade in/out 0.03s) to avoid pops.
4. Overlays use setpts=PTS-STARTPTS+T/TB to shift overlay frame 0 to window start.
5. Master SRT uses output-timeline offsets: output_time = word.start - segment_start + segment_offset.
6. Never cut inside a word. Snap cut edges to word boundaries from Scribe transcript.
7. Pad every cut edge 30-200ms (Scribe drift 50-100ms).
8. Word-level verbatim ASR only (never SRT/phrase mode; never normalized fillers).
9. Cache transcripts per source. Never re-transcribe unless source changed.
10. Parallel sub-agents for multiple animations (spawn N at once via Agent tool).
11. Strategy confirmation before execution.
12. All session outputs in <videos_dir>/edit/. Never write inside video-use/ project dir.

## Directory layout
<videos_dir>/
  <sources untouched>
  edit/
    project.md (memory, appended every session)
    takes_packed.md (phrase-level transcripts, LLM primary reading view)
    edl.json (cut decisions)
    transcripts/<name>.json (cached raw Scribe JSON)
    animations/slot_<id>/ (per-animation source + render + reasoning)
    clips_graded/ (per-segment extracts with grade + fades)
    master.srt (output-timeline subtitles)
    downloads/ (yt-dlp outputs)
    verify/ (debug frames / timeline PNGs)
    preview.mp4
    final.mp4

## Setup
First-time install in install.md. Cold start verify:
- ELEVENLABS_API_KEY resolves (env or .env at repo root; if missing ask user paste, write to .env never to videos_dir).
- ffmpeg + ffprobe on PATH.
- Python deps installed (uv sync or pip install -e .).
- Node.js + npm if session needs HyperFrames/Remotion. HyperFrames needs Node 22+.
- yt-dlp, HyperFrames, Remotion, Manim only on first use.
- Animation setup inside slot dir, never repo root. HyperFrames via npx --yes hyperframes; Remotion scaffold npx create-video@latest or project-local dep.
- Vendors skills/manim-video/; read its SKILL.md for Manim slots.
Helpers (transcribe.py, render.py, etc.) live alongside SKILL.md; resolve paths relative to containing dir (symlinked at ~/.claude/skills/video-use/ or ~/.codex/skills/video-use/).

## Helpers
- transcribe.py <video>: single-file Scribe call; --num-speakers N optional; cached.
- transcribe_batch.py <videos_dir>: 4-worker parallel transcription for multi-take.
- pack_transcripts.py --edit-dir <dir>: transcripts/*.json -> takes_packed.md (phrase-level, break on silence >=0.5s).
- timeline_view.py <video> <start> <end>: filmstrip + waveform PNG. On-demand drill-down at decision points, not scan tool.
- render.py <edl.json> -o <out>: per-segment extract -> concat -> overlays (PTS-shifted) -> subtitles LAST. --preview for 720p fast. --build-subtitles generates master.srt inline.
- grade.py <in> -o <out>: ffmpeg filter chain grade. Presets + --filter '<raw>' for custom.

For animations create <edit>/animations/slot_<id>/ with Bash and spawn sub-agent via Agent tool.

## Process
1. Inventory: ffprobe every source; transcribe_batch.py on directory; pack_transcripts.py -> takes_packed.md; sample 1-2 timeline_view for visual first impression.
2. Pre-scan problems: one pass over takes_packed.md noting verbal slips/mis-speaks/phrasings to avoid. Plain list into editor brief.
3. Converse: describe what you see in plain English; ask questions shaped by material. Collect content type, target length/aspect, aesthetic/brand direction, pacing feel, must-preserve/must-cut moments, animation/grade prefs, subtitle needs. No fixed checklist.
4. Propose strategy: 4-8 sentences (shape, take choices, cut direction, animation plan, grade direction, subtitle style, length estimate). Wait for confirmation.
5. Execute: produce edl.json via editor sub-agent brief; drill timeline_view at ambiguous moments; build animations in parallel sub-agents; apply grade per-segment; compose via render.py.
6. Preview: render.py --preview.
7. Self-eval before showing user: timeline_view on rendered output at every cut boundary (+-1.5s). Check visual discontinuity/flash/jump, waveform spike (audio pop past 30ms fade), subtitle hidden behind overlay (Rule 1), overlay misaligned/wrong frames (Rule 4). Sample first 2s, last 2s, 2-3 mid-points for grade consistency, subtitle readability, coherence. ffprobe duration vs EDL. Measure audio: ffmpeg ebur128 for integrated loudness + true peak, RMS per section; end card 15dB under dialogue or effects louder than speech is a bug. For publishable work spawn critic sub-agent with rendered file + EDL + references; brief to roast not praise: verdict, ranked problems with timecodes/evidence, top 5 fixes. Cap 3 self-eval passes; flag remaining to user. Present preview only after self-eval passes.
8. Iterate + persist: natural-language feedback, re-plan, re-render; never re-transcribe. Final render on confirmation. Append to project.md.

## Cut craft (techniques)
- Audio-first: cut candidates from word boundaries and silence gaps.
- Preserve peaks: laughs, punchlines, emphasis beats; extend past punchlines to include reactions.
- Speaker handoffs: air between utterances; common 400-600ms. Less fast-paced, more cinematic.
- Audio events as signals: (laughs),(sighs),(applause) mark beats; extend past them.
- Silence gaps are cut candidates: >=400ms usually cleanest; 150-400ms phrase boundaries usable with visual check; <150ms unsafe (mid-phrase).
- Example cut padding (launch video shipped with): 50ms before first kept word, 80ms after last. Tighter montage, looser documentary. Stay in 30-200ms window (Hard Rule 7).
- Never reason audio and video independently; every cut must work on both tracks.

## Packed transcript (primary reading view)
pack_transcripts.py reads all transcripts/*.json -> one markdown where each take is phrase-level lines prefixed [start-end] time range. Phrases break on silence >=0.5s OR speaker change. Editor sub-agent reads it to pick cuts: word-boundary precision from text alone at 1/10 tokens of raw JSON.

Example:
## C0103 (duration: 43.0s, 8 phrases)
  [002.52-005.36] S0 Ninety percent of what a web agent does is completely wasted.
  [006.08-006.74] S0 We fixed this.

## Editor sub-agent brief (multi-take selection)
Spawn dedicated sub-agent with brief shaped: you are editing a <type> video; pick best take of each beat and assemble chronologically by beat not source clip order. INPUTS: takes_packed.md, product/narrative context (2 sentences), speaker(s) with delivery style, expected structure (archetype or invent), verbal slips to avoid, target runtime. Common archetypes: Tech launch/demo HOOK->PROBLEM->SOLUTION->BENEFIT->EXAMPLE->CTA; Tutorial INTRO->SETUP->STEPS->GOTCHAS->RECAP; Interview (Q->A->FOLLOWUP) repeat; Travel ARRIVAL->HIGHLIGHTS->QUIET MOMENTS->DEPARTURE; Documentary THESIS->EVIDENCE->COUNTERPOINT->CONCLUSION; Music/performance INTRO->VERSE->CHORUS->BRIDGE->OUTRO; or invent. RULES: start/end on word boundaries; pad 30-200ms; prefer silences >=400ms; unavoidable slips kept if no better take, note in reason; if over budget revise (drop beat or trim tails), report total and self-correct. OUTPUT JSON array no prose: [{source, start, end, beat, quote, reason}]. Return final EDL + one-line total runtime check.

## Color grade (when requested)
Reason about the image, don't apply preset. Look at a frame (timeline_view), decide what's wrong, pick a correction. Common axes: exposure, white balance, contrast, saturation, skin tones, shadow lift, highlight rolloff. ffmpeg colorbalance/eq/curves. Subtle beats heavy. Grade per-segment in clips_graded/ then concat. Show before/after frames to user before committing.

## Subtitles
Word-level verbatim from Scribe. Output-timeline offsets (Hard Rule 5). Style: font, size, color, outline, position, max chars per line, max lines. Burn last in filter chain (Hard Rule 1). For non-English keep original language; for bilingual, two-line stacked.

## Animations / overlays
Generate per slot in animations/slot_<id>/ via sub-agent. Types: lower-thirds, title cards, kinetic typography, picture-in-picture, speed ramps, freeze frames, crossfades, match cuts, L/J-cuts. Overlays PTS-shifted (Hard Rule 4). Spawn N in parallel (Hard Rule 10).

## Reference videos
If user gives reference videos, extract their style: pacing, cut density, grade, subtitle style, animation types, music. Use as inspiration not template.

## Output
final.mp4 in <videos_dir>/edit/. project.md appended with session notes. Preview at 720p during iteration; final at source resolution. Master to target loudness if requested.

License: see source repo (browser-use/video-use).
