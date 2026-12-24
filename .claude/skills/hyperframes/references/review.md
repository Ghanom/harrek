# Review

You wrote the timeline, so you know what happens; viewer sees it once at full speed often on phone. Review is how you see film as they will: harsh motion director not proud author. check catches broken; this pass catches weak. Follow work loop in SKILL.md:

- Small edit, even timing/layout adjustment: run check, then snapshot just change with --at, --range or --composition. Inspect before replying. Skip full review below.
- For film, complete visual review below and write REVIEW.md before replying/rendering. Measure audio only once you have render.

## 1. Measure, then look

1. npx hyperframes check --json. Besides errors warns on craft it can measure: line on screen too briefly to read (line_unread), more than 3s with nothing changing (dead_stretch), text under 2.6% frame short side (text_below_floor), empty first frame (first_frame_empty, thumbnail on social players), film over 15s with no sound (film_silent), 0.5s+ with nothing visible between two hard cuts (blank_span). Warning is question not rule: fix, or keep on purpose and say why in note (deliberate hold carries data-hold).
2. npx hyperframes snapshot --review writes three sheets: each scene just after starts and at middle, plus each data-beat, strip across every cut (-0.2s to +0.2s), beat frames at phone width (360px). Open all three.
3. Motion between beats: snapshot --range START,END --frames 8 around hero move and payoff; keyframes --shot for path that must arc or land.

Trust numbers over eye where disagree: clipped label or 0.6s line looks fine on contact sheet.

## 2. What to look for

First, describe each beat frame in one sentence as stranger would, naming every object; object you'd have to explain ("those bars are mirrors") is P0. Then read beat frames in order: do they tell story stranger follows, each causing next? Compare each with shot in SPEC.md; what doesn't match is note. Then name every default frames show (spec.md BANNED by default, or one not on list yet), add each to BANNED line, fix before anything else.

Then go through sheets once per question:

| Question | What it catches |
| Does it read as what it is? | shape reads as another object, material reads as plastic, product screen reads as mockup, face/mascot reads wrong |
| Does subject separate? | subject and ground too close in value, two focal points in one frame, eye nowhere to go |
| Framing and contact | crops, text at edge or under platform UI, collisions at seam, things floating that should touch |
| Timing as first-time viewer | read shorter than words (story.md 6), something pops on with no move, jump at cut, everything moving at once on one curve |
| Tells | which items of story.md 8 and motion.md "Defaults that look generated" are on screen |
| Pictures alone | with words covered, do beat frames still tell storyline? |
| Phone sheet | can every line meant to be read be read at 360px? |

## 3. Notes and fixes

Write each problem as one line: t=4.2s · where · problem -> exact change · what stays. Rank:
- P0 breaks read or contract: unreadable, wrong, broken, tell in hero shot.
- P1 weakens film: dead stretch, soft payoff, seam jumps.
- P2 polish.

Fix every P0 and P1s worth their time: text first, then timing, then detail. Then snapshot only what changed, once. Second pass only when P0 still open. Never score film out of 10: score finds nothing to fix. When fix doesn't hold, snapshot frames on either side of problem, list every difference, change only line causing it. Film feels busy: remove third of motion and keep moves that lead eye.

Fresh pair of eyes can help. If host supports sub-agent, give it SPEC.md and three sheets. Include STORYBOARD.md only if this run produced one. Ask for P0/P1 lines in format above and keep editing to yourself. Commit or copy project before fixing, so fix that makes worse can roll back.

## 4. Delivery note

Write REVIEW.md at project root and put short form in reply:
- creative calls made, and storylines not built;
- what measured, what inspected visually, what remains unchecked (mark audio unmeasured until render);
- weakest shot, and what would change with more time;
- warnings kept on purpose, and why.

Next turn reads note before changing anything.

## 5. After rendering

If stop at Studio preview, skip. Once render, run npx hyperframes audio <video> --json on output file. If expected sound missing, mistimed or wrong level, fix using section 3, rerun check, render again and measure new file before delivery.

Update REVIEW.md with whether file has sound, when it hits, how loud. Say measured audio without hearing it.
