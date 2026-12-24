# Composition format

Detail behind contract in SKILL.md. Full references: npx hyperframes docs compositions, docs data-attributes, docs troubleshooting.

## Shape of a project

index.html normal document; declares variables, mounts scenes. Composition files use <template>.

Host root: data-composition-id="main", data-start="0", data-duration, data-width, data-height. Scene hosts: data-composition-id, data-composition-src, data-start, data-duration, data-track-index, data-width, data-height.

Give host, scene root and timeline key same id. Host id differing from scene's makes each render wait 45s per scene then show static frames. Styles/scripts outside <template> dropped.
Size scene root with inset:0, never hard-coded pixels; canvas is data-width x data-height.
Keep ids unique across assembled page (prefix #intro-title). Scene timeline can't reach elements outside its file.
Use fromTo not from inside scene: host re-seeks scene each show, from records start state once so drifts on seek-back.
For SVG line draw-on with pathLength="100", hide line in CSS (stroke-dasharray:100 120; stroke-dashoffset:110) and draw with tl.to(path,{strokeDashoffset:0,autoRound:false}).
Never add() scene timeline to root's; runtime drives each scene itself, nesting seeks it twice.

## Attributes

data-start, data-duration: seconds local to declaring file.
data-track-index: Studio lane only; paint order is CSS z-index.
data-track-kind: graphics or captions on scene hosts (video/audio come from tag).
data-composition-src, data-variable-values: mount scene file; per-mount variable values JSON.
data-media-start: offset into source media (trim).
data-playback-rate: constant speed 0.1-10; speech 0.85-1.15.
data-has-audio="true": video keeps own sound; timed video with neither this nor muted fails lint.
data-volume, data-fade-in, data-fade-out: gain (1=0dB, up to 3.98=+12dB) and edge fades; envelopes via data-automation.
data-link, data-sync-origin: video and audio edited as one.
data-hidden: hidden in preview/render, reversible.
data-no-timeline: on root of still composition: no timeline to wait for.

## Lanes

data-track-index never changes render; how edit reads in Studio. Clips never overlapping in time share a lane:
- Scenes and full-frame sections back to back: one lane.
- Overlays, cards, captions over a scene: next lane; another only where two overlap.
- Every SFX: one lane; second only where two overlap. Music own lane. Voice own lane.
- New clip goes on lowest lane of its kind where it overlaps nothing, never new lane of its own.

## Variables

Declare array {id,type,label,default}: video's own on index.html <html>, scene/block file's on that file's <html> (or root), stay inside each mount. Types: string (placeholder, maxLength), number (min,max,step,unit), color, boolean, enum (options:[{value,label}]).
Bind without script: data-var-text="id", data-var-src="id" (keep real fallback src on media with audio), var(--id) in CSS; for logic window.__hyperframes.getVariables() once at init.
Values object keyed by id. Host's data-variable-values sets one mount; Studio Variables panel and batch renders set only root's variables, so to vary a block change host's values. Variables can't change root's data-duration.

## Fonts

Bundled resolve by name: Inter, Montserrat, Outfit, Nunito, Oswald, League Gothic, Archivo Black, Space Mono, IBM Plex Mono, JetBrains Mono, EB Garamond, Playfair Display, Source Code Pro, Noto Sans JP, Roboto, Open Sans, Lato, Poppins. Common system fonts (Helvetica, Arial, Times, Menlo) swapped for nearest.
Bundle only Latin at few weights per family (Inter 400,700,900). Compiler still fetches each family from Google Fonts for other weights/scripts, caches in ~/.cache/hyperframes/fonts.
Any other family needs @font-face in file that uses it, or lint fails font_family_without_font_face: src:url('assets/fonts/x.woff2') for project file, or local('Exact Name')-only face draws installed font (cloud render has no copy, lint warns font_face_local_only), ship file instead when may render in cloud.

## Timing and timeline

Clip shows over [start, start+duration): end state landing exactly on end never rendered.
Only composition root timeline paused; nested timelines not. Never tl.play().
Scene clock starts at 0 at host's data-start; media data-start local to composition. <video>/<audio> without data-duration play full length; <img> without one lasts 3s.
Host data-duration is scene's slot: shorter scene timeline holds last frame; slot shorter than video goes blank when ends.
Root children with data-start laid out full-frame by runtime; untimed full-bleed background needs position:absolute;inset:0 or collapses to nothing.
Fill on composition root dropped when video has shader transitions or HDR media; put on full-bleed child.
data-start="intro + 0.5" starts after intro ends (spaces required). Typo/missing id/cycle silently resolves to 0, so snapshot what you time this way.
Clip nested inside another timed element counts data-start from composition, not that element, and shows only while that element shows. timeline lists under parent and warns never visible when windows miss (lint nested_clip_never_visible).
npx hyperframes timeline --json lists every clip by kind with absStart,absEnd,file,src,playbackRate,nested,host,durationSource: read instead of opening every file. Reads one level of nesting (deeper scene shows children=unread); laneError means data-automation or data-fx-chain that doesn't parse.

## Adding media

Write what Studio drop writes, so clip behaves like one person dropped:
- id, class="clip", data-start (playhead or requested time, never silent 0), data-track-index (Lanes). Video with sound: playsinline data-has-audio="true"; silent footage: muted playsinline. Audio: data-volume="1".
- Images and video fill frame: position:absolute;left:0;top:0, width/height equal canvas, object-fit:contain.
- z-index is number of top-level clips already in that file plus one.
- Raise root data-duration to cover new clip end, or never plays.

## Linked clips

Studio Detach audio writes muted <video> and <audio> of same file sharing data-link and data-sync-origin; Studio moves/trims/splits/deletes as one.
- Prefer one <video data-has-audio="true">; link only when sound needs own track/volume/effects.
- Every member keeps same data-start,data-duration,data-media-start,data-playback-rate and rate lane; retime all together.
- Unlink by removing data-link from every member. Leave data-sync-origin alone while still one source.

## Retiming a clip

Studio timeline retimes clip's tweens for you; hand edit of data-start or data-duration does same in same edit. Media playback and everything in scene file already follow data-start: don't shift them. Clip's tweens are those on it, on untimed element inside it, or untimed wrapper around only it, helper calls included. Split tween shared with another clip.
- Move (same length): shift clip's tweens by change in data-start, never below 0; leave hiding set at 0. Timed clip inside this one, outside scene file, moves own data-start and tweens too, and sounds timed to it.
- Start trim (same end, shorter data-duration): move entrance to new start; leave tweens timed to content. Add trimmed seconds x data-playback-rate (rate lane: next bullet) to data-media-start on media (and data-playback-start if has one), or data-playback-start on scene host, so content cut not restarted.
- Start trim with clip's own data-automation, never group's: subtract trimmed seconds from every point's t, replace points now before 0 with one at t:0 at lane's value there; if cuts segment with curve or viaX, add few points along it first and use in sum. rate, frequency, Q and delay-time lanes ease by ratio not straight line: halfway from 1 to 4 is 2. Under rate lane in-point moves by footage those seconds played, not data-playback-rate: per segment (v2-v1)/ln(v2/v1) x seconds, or v x seconds where rate flat.
- New end earlier or later: move exit to finish just before it; nothing runs past it. Scene's own exit and clip lengths in its file.
- "<" follows tween before it and "+=0.5" timeline's end, as does no position. Where that moves tween wrongly (this clip's or later clip's), write absolute time.
- Clip timed from this one (data-start="intro + 0.5") moves when this one's end does: shift tweens by same amount.
- Raise root data-duration if clip now ends past it.

## Layout audit opt-outs

check measures boxes at sampled times; overflow:hidden does not silence finding. Use narrowest opt-out:

data-layout-allow-overflow: overflow on element and every descendant incl text-clipping checks: keep on smallest decorative wrapper.
data-layout-bleed="true": one intentional crop of primary text.
data-layout-allow-overlap: deliberate text layering, on that block only (not inherited).
data-layout-allow-occlusion: element meant to cover text.
data-layout-allow-caption-zone: intentional copy in caption band.
data-layout-ignore: decorative element never audited.

## Lint errors you'll meet first

video_missing_muted: timed <video> gets data-has-audio="true" or muted.
gsap_css_transform_conflict: set start inside tween (gsap.fromTo) instead of CSS transform.
gsap_animates_clip_element: animate child of .clip, or its opacity.
video_nested_in_timed_element: time the <video>; wrapper stays untimed gives no timing.
media_missing_id, media_crossorigin_breaks_preview: give every <audio> an id; drop crossorigin.
gsap_timeline_registered_before_async_build: register timeline at end of async callback.
standalone_composition_wrapped_in_template: only scene files use <template>.
subcomposition_linked_style_names_root_id: linked sheet cannot style scene root by id: use inline <style>, or select child.
subcomposition_root_styled_by_class: style scene root as #root.
subcomposition_blanks_before_host: make scene's slot span time it should show.
clip_ends_past_root_duration: raise root data-duration.
linked_clips_out_of_sync, linked_clip_orphan: retime every linked member together; unlink from all.
sweep_static: 3s+ video with no visible change: spread motion, or mark still composition data-no-timeline.
missing_data_no_timeline: root or host with no timeline: add data-no-timeline, or every render waits 45s.
