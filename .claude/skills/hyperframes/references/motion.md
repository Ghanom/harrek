# Motion

## Motion craft

Measured frame by frame from official HyperFrames launch films. Defaults; a reference the person gave, or a Moment that does otherwise on purpose, wins for its own beat.

- Moves: fast move 0.3-0.6s carries motion blur on its own ease, peaking fastest frame: 6-12px text-sized, 15-20px full-frame, horizontal-only on horizontal move. One move one tween.
- Render-time blur: for fast 2D movers, data-motion-blur="on" on composition root smears along real path in preview/render (opt-in; also data-motion-blur-shutter for longer smear, 360 strong; -events="on" when motion set from timeline callback such as render(t)). Suggest when person asks blur/filmic look and piece moves fast. Draws per-element filter works over WebGL and any Chrome (cost varies; on two real films cost more than capture) (spins/zooms soften rather than streak); data-motion-blur-tier="capture" opts into truer capture, loses anything in front of mover and ignores blend modes. Off for HDR renders and renders using engine's own sub-frame blur; distributed and --start/--end range renders blur like whole render; hyperframes render --page-motion-blur off renders without. Opt subtree out with data-motion-blur="off" e.g. seam carrying own blur. After adding run hyperframes check. Guide /guides/motion-blur.
- Arrive slow, leave clean: long-tailed ease-outs on arrivals; landing takes longer than leaving. Exit one smooth motion, never slide, stop, then leave. Entrances too snappy read as glitches; slowing whole video ~1s often fixes.
- Ease by role: arrival lands on long tail (expo.out, power4.out); camera move or colour flood eases both ways (power2.inOut); zoom through or exit accelerates (power3.in). Same power2.out at 0.5s on everything is flat default making film feel generated. Linear only for rotation, progress, constant speed that is point.
- Springs named by damping ratio: 1.0 never bounces, 0.7-0.85 premium, 0.4-0.6 playful, under 0.3 cartoon. Position and size may bounce; opacity and colour never. GSAP elastic.out(1,0.5) and back.out(1.4) nearest built-ins; closed-form spring of t keeps any frame renderable on its own.
- Exits 40-50% shorter than entrances. Overlap: next element starts when previous 30-50% done; fully sequential robotic, all at once cheap. Stagger: letters frame apart, words 60-120ms, list items 40-80ms.
- Beat grid: frames per beat = fps x 60 / BPM; compute each beat from index and round, never add rounded beat repeatedly (128 BPM 30fps drifts 2 frames in 32 beats). Cut on beat, change layout on bar.
- Cuts: cut at fastest frame of move, matching direction and speed both sides. Click into new screen is match cut on click's rebound; new screen comes slightly large and settles.
- Titles: landed title dead still; motion moves to next element, camera or world behind. Vary entrance within film, never fade+slide-up for each:
  - per word: blur(6px)->0 and opacity 0->1 in 0.13s, 0.067s apart, no translate;
  - per word light grey to ink, 0.07-0.1s apart, no position change;
  - whole line blurring in, 8px->0 in 0.13-0.2s;
  - per letter for a name, 0.1s apart, opacity 0.3->1 with slight blur; never for Arabic/Persian/Urdu whose letters join only inside one element: split those by word or animate whole line;
  - behind subject: title between plate and matte of person;
  - one word rolling through options like slot machine, ~0.1s a roll.
- Holds: line viewer must read holds ~0.5s plus 0.3s a word, film's last line at least 2s; one/two-word chapter line may hold 0.4s. Then exit blur-out and fade 0.13-0.25s, word by word, or with scene's move.
- Title size: 4-9% frame height, one/two lines; quiet lines 2.5-4% against hero words filling 60-90% width. One highlighted word in accent colour carrying meaning.
- Rhythm: contrast speeds. Montages cut every 0.13-0.8s; demo holds one framing 7-10s while UI acts; shots average 1.8-3s with motion inside. Hold 0.3-0.75s before payoff, which plays normal speed.
- Continuous motion that works: product's UI working, footage playing, character acting, 3D world turning, slow orbit of background stage (3-5 deg/sec).
- Defaults that look generated: breathing/floating/pulsing loops standing in for motion on titles/UI; titles keep sliding/scaling after land; slow creeping scale on title or slow push late in scene; bounce on UI; click rings; every scene entering same way; every element fading/sliding up. Character idle and overshoot are acting not these (types/character.md).

## Transitions with a cause

Use 3-5 kinds in film, each caused by something on screen. Hard cuts inside scene (punch-ins); at most a third of seams between beats are hard cuts; worlds never crossfade into each other. Measured on official films:

| Transition | How built |
| Zoom through a button | camera tracks to button with blur (0.6s), then button scales ~8% to ~250% frame in 0.35s strong ease-in; fill becomes next frame |
| Object becomes world | pill/card grows past frame in 0.65s ease-in-out, radius shrinking; around it blurs ~15px fades 0.3s; new content fades in while still grows |
| Morph | one container widens into next (icon card -> promo) |
| Hard cut on action | cut at fastest frame, matching direction/speed both sides |
| Match cut | one shape holds while everything around changes |

## Reviewing motion

review.md covers work loop. For one move:
- npx hyperframes keyframes --json [--selector '#id'] [--runtime all] lists keyframes and motion paths (GSAP,CSS,anime.js): property,time,value,ease.
- npx hyperframes keyframes --shot motion.png --selector '#id' draws real element's samples over time with path (9 samples; --samples N). --layout strip for motion in place, --from/--to for one stretch, --angle iso|top|side|'yaw,pitch' for 3D, --ghost for <canvas>.
- npx hyperframes snapshot --range 2,4 --frames 8 samples one stretch; --composition <id> samples one scene; --at t,... exact instants; --zoom '#id' sharp crop; --angle iso depth/overlap.
- Against reference: snapshot --at t,... --against ref.mp4 writes side-by-side sheet.
- Assert intent instead of eyeballing: <name>.motion.json next to composition makes check verify on seeked timeline, as errors (motion_appears_late, motion_out_of_order, motion_off_frame, motion_frozen):

```json
{
  "assertions": [
    { "kind": "appearsBy", "selector": "#headline", "bySec": 0.5 },
    { "kind": "before", "a": "#headline", "b": "#cta" },
    { "kind": "staysInFrame", "selector": ".card" },
    { "kind": "keepsMoving", "withinSelector": ".scene" }
  ]
}
```

## Common faults

| Symptom | Usual cause |
| Blank/frozen scene | Timeline registered before async build finished, visibility tweened on .clip, or host id differs from scene's timeline key |
| Stutter/drift between renders | Layout measured in onUpdate, requestAnimationFrame or clock time; two timelines on one property |
| Jump at cut | Outgoing/incoming states differ at seam: snapshot just before/after |
| Layer left over after scrub back | Layer gets first visibility tween at or after one on layer around it, keeps inherited value; show/hide nested layers with autoAlpha (check: gsap_nested_visibility) |
| Ease looks off at handoff | Speeds don't match across seam: mirror ease (power3.in out, power3.out in) |

Studio's keyframe diamonds and motion-path handles rewrite GSAP script in composition file, so person may have changed motion since you wrote it.
