# Captions

## Words and timings

- `npx hyperframes transcribe <file> --json` and a HeyGen voiceover give every word's start and end. Work from those as `[{ "id": "w0", "text": "Hello", "start": 0.0, "end": 0.5 }, …]`.
- `npx hyperframes transcribe` defaults to small.en whisper model, which translates non-English speech into English. Pass model: `--model small.en` for English, `--model small --language <code>` otherwise, `--model medium.en` for speech over music. Writes assets/transcript.json (overwrites on next run); `--to srt` or `--to vtt` writes sidecar.
- For Chinese, Japanese and other unspaced scripts, local transcription returns a whole sentence as one "word", sometimes in other script (Traditional for Simplified). Split each segment's text into short phrases and spread its time across them by character count; check characters against what is said.
- Whisper invents "Thank you." over silence and repeats lines over silent tail: drop words starting inside final silence (silencedetect=noise=-35dB:d=0.6; real speech around -16 to -26 dB).
- Never put two words in one timed entry; match transcript words to caption words by position, not text, or a repeated word takes wrong time.
- Read transcript before using. More than 20% ♪ or � tokens, or nonsense words, means failure: retry larger model, or take lyrics from person. Drop non-word tokens before building groups.

## Structure

- One sub-composition host with data-track-kind="captions" holds every caption group, so Studio shows them on one captions track.
- Ready-made styles: npx hyperframes catalog --tag caption-style --json. Installed one is source you can restyle.

## Groups

- 2-3 words high energy, 3-5 conversational, 4-6 calm. Break at sentence end, pause >=150ms, or word limit.
- One group visible at a time. Group opens at or before first word's start, closes at or after last word's end. Caption at exactly 0s looks pre-existing: start 0.1-0.3s in.
- Every group ends with hard kill after exit, or stale group stays on screen:

```
tl.to(group, { opacity: 0, duration: 0.12, ease: "power2.in" }, end - 0.12);
tl.set(group, { opacity: 0, visibility: "hidden" }, end);
```

tl.set is instant flip, so setting visibility on group is fine; never tween it on a .clip.

## Fit and place

- Size each group to fit: window.__hyperframes.fitTextFontSize(text, { fontFamily, fontWeight, maxWidth }) returns { fontSize }. Defaults maxWidth 1600 landscape, 900 portrait; base 78, min 42, step 2. When a word scales up for emphasis, divide maxWidth by that scale.
- Full-width absolute container, centred with text alignment. Never left:50%; transform:translateX(-50%), which clips at frame edges.
- overflow: visible, not hidden, which cuts off scaled words and glows.
- Landscape: 80-120px from bottom. Portrait 1080x1920: bottom edge of caption at least 672px from bottom (y 1248), lowest every 9:16 safe area allows. Never over speaker's face; inside 80% title-safe box.
- Position each group absolutely. In flex column a group hidden with visibility:hidden still takes space, so next lands lower. In stack that accumulates, groups in one block share one exit time, or stack reflows.
- Fade group or its words, not both: opacities multiply and read as pop. Gradient or background-clip:text fill goes on inner text span, not transformed container.
- Over footage, choose blend by brightness (0-255) behind text: under 60 screen, 60-180 overlay, over 180 normal with opaque colour. Plain subtitles above brightness 60 get scrim sized to text (30-40%), never full-width bar.
- Footage may already carry burned-in subtitles only mid-clip: scan 1fps contact sheet before placing captions.

## Text behind the speaker

- Stack video, then captions, then cutout of person from npx hyperframes remove-background, ordered by z-index. Shake or punch in video and cutout together in one wrapper.
- check treats a <video> as opaque across whole box, so WebM cutout fails every caption behind it with text_occluded: put data-layout-allow-occlusion on cutout and judge from snapshot.
- Big word behind head reads best 30-55% covered: under ~15% floats, over ~65% eaten. Re-lay out when content word 80% covered, or two adjacent words 50% each. Measure rendered word boxes against matte over each caption's own time window (heads move: one clip went y=224 to y=96 in 8s); estimates from character widths were wrong both ways.
- Matte model drops mic arms, lets large rigs near body leak in, flickers on held objects. First run downloads 168MB, runs ~2fps at 1080p on CPU.
