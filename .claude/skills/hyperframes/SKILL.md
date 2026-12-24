---
name: hyperframes
description: Read first to make, edit, animate or render any video with HyperFrames (HTML rendered to video), including launch films, explainers, music videos, charts, maps, vertical clips, title cards, captions and overlays. Holds the render contract, the work loop and what each kind of video needs.
---

# HyperFrames

HyperFrames renders HTML to video by seeking a paused timeline frame by frame, so every render is identical; the person edits the same files in the Studio preview. Use it unless another framework or a plain browser recording is asked for.

## Contract

1. Every timed element has class="clip", data-start and data-duration in seconds, shows over [start, start+duration): land end state just before end. data-track-index is only a Studio lane (clips that never overlap share one); paint order is z-index.
2. Video length is root's data-duration: overrun cut, early end holds last frame.
3. Each composition builds one paused timeline and registers it after tweens: window.__timelines["<data-composition-id>"] = tl.
4. No Date.now(), unseeded Math.random(), network fetches, timers or repeat:-1. Everything visible is function of timeline time.
5. Never tween display, visibility or autoAlpha on a .clip; animate a child. Nested layers hide by autoAlpha not visibility.
6. No CSS transform on element GSAP transforms; animate transforms not left/top/width/height.
7. Never play()/pause()/seek media. <video> keeps sound with data-has-audio="true", else muted; music/voice/replacement sound/J-L cuts are separate <audio>.
8. Every <audio> has id or left out of mix. No crossorigin on media. Time the <video>, never wrapper.
9. Only bundled fonts resolve by name; any other family needs @font-face to file in assets/fonts/.
10. Asset paths: assets/... (no leading /), in sub-compositions too.
11. Grades, grain, blur, vignettes on footage go through npx hyperframes media-treatment, never CSS filters.
12. Scene file puts styles/markup/scripts inside <template> and styles root as #root. Intended overflow/overlap: data-layout-allow-overflow, data-layout-allow-overlap.

## Keep it editable

Studio edits tags you write. One scene per sub-composition, short readable ids; root holds only scene hosts, media, audio. Timed elements written in HTML not made by script, each stable id. Copy/brand colours/swappable media are variables (data-var-text, data-var-src, var(--id)). One kind per track: data-track-kind="graphics" on scene/overlay hosts, captions on one host holding every caption group. Content inside 90% action-safe box, captions/key text inside 80% title-safe.

## Work loop

- First npx hyperframes memory --json: person's standing preferences. When state one ("always","never","from now on"), run npx hyperframes memory add "<their words>" and say so.
- Before design work on new/resumed project: npx hyperframes doctor --json. Only render needs FFmpeg/FFprobe; if not ok, pass hint now not at render.
- Existing project: npx hyperframes timeline --json shows what plays when; before any change npx hyperframes history --since mine --who <you> shows what person changed since last turn.
- New film over ~15s that tells something: its type file then references/story.md (three storylines, three different films, words only; person picks unless asked for file/no stops). Then SPEC.md (references/spec.md): every adjective as number, defaults banned by name, shots by frame.
- After last edit: npx hyperframes check --json; fix every error, weigh every warning. Film: npx hyperframes snapshot --review and references/review.md ending in REVIEW.md. Small edit: snapshot what changed (--at,--range,--composition) and look before reply.
- Render when person approves Studio preview, asks for file, or asks no stops, after check+review pass; otherwise stop at preview and wait.

## What to read

| Request | Read |
| A video to copy/remake | /reverse-any-video |
| Episode in proven style | /style-sampling |
| Another film's style on new topic | references/look.md |
| Launch, promo, feature | references/types/launch.md |
| Explainer, tutorial | references/types/explainer.md |
| Music video | references/types/music.md |
| Chart, numbers | references/types/data.md |
| Vertical/social clip | references/types/vertical.md |
| 3D, simulation, generative | references/types/3d.md |
| Character, mascot, story short | references/types/character.md |
| Real place/map; website, PR or script; kinetic type | references/film.md |
| Captions; cards over talking head | references/captions.md; references/overlays.md |
| Motion: eases, titles, cuts, punch-ins, speed, holds | references/motion.md |
| Scenes, attributes, retiming, media, lint; GSAP, Lottie, 3D, canvas | references/format.md; references/runtimes.md |

Decks: /slideshow. Remotion source: /remotion-to-hyperframes. Figma: /figma. Skills and pinned CLI: references/skill-lifecycle.md.

Community skills install on demand: npx hyperframes skills check lists them, npx hyperframes skills update <name> installs one.

## References index
- references/captions.md: words/timings, groups, fit/place, text behind speaker.
- references/format.md: composition format, attributes, lanes, variables, fonts, timing, retiming, lint.
- references/look.md: design spec, brand, reference, presets, LOOK line, re-brandable variables.
- references/motion.md: motion craft, transitions, reviewing motion, common faults.
- references/review.md: measure then look, questions, notes/fixes, delivery note, after rendering.
- references/story.md: one thing, three storylines, hook, beats, worlds, copy/voice, brand, tells.
