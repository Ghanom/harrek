# The look

Left alone, same brief comes out with same look run after run, and banning that look only moves it to next default. Outside input breaks it, in order: project's design spec, real brand, reference image/film person gave, subject's own world. Settle before first scene, as numbers in LOOK line.

## Project's design spec

Read first of frame.md, design.md, DESIGN.md at project root that exists; ignore rest.
- Frontmatter normative: colors, typography, spacing, components. Quote hex values, families, weights exactly; never round or invent.
- Prose is intent: what look is for, Do's and Don'ts. Follow for judgment, not values.
- Brand not layout: hex, fonts, weight relationships and Do's/Don'ts strict; type sizes, spacing, border weight, decoration yours to scale for video. 1px border or 6% shadow from web page vanishes on screen.

## From a brand

- Website: npx hyperframes capture <url> --json writes screenshots, copy (extracted/visible-text.txt), images, logos, extracted/tokens.json (colours,fonts), extracted/design-styles.json under output folder. Look at screenshots before choosing. Capture exiting non-zero, printing ok:false, or writing BLOCKED.md failed: take no brand data from partial files.
- Figma: npx hyperframes figma tokens <fileKey> (/figma).
- Images person attached: take palette and type from what you see.
Use brand's own fonts when capture shipped files or bundled (format.md); otherwise download family's .woff2 into assets/fonts/ with @font-face, or pick closest bundled family and say so.

## From a reference

Reference film/image gives grammar not content: shot lengths, how titles enter/leave, transitions, palette roles, type scale/weight. Snapshot next to yours (snapshot --at t,... --against ref.mp4) and write grammar down, marking measured vs guessed.

## Presets

Presets are slide-deck looks: use when person names one, or for deck (/slideshow), never fallback for film without brand. Each folder in ../assets/frame-presets/ holds FRAME.md spec, caption-skin.html, frame-showcase.html contact sheet. To use: copy its FRAME.md to project root as frame.md, then read as above; fonts not bundled need @font-face files. Two HTML files are reference code: read for treatments, never mount.

Preset list: biennale-yellow (museum catalogue parchment/indigo/solar-yellow Instrument Serif hairlines), blockframe (neobrutalist 4px black borders hard shadows candy pastels Inter 900 caps), blue-professional (consulting cream cobalt Space Grotesk+Inter tinted cards), bold-poster (vintage editorial Shrikhand tilted Baskerville tomato red double borders), broadside (protest ink-black fire-orange Barlow 900 mono), capsule (friendly editorial pills cream nine candy accents Bodoni Moda), cartesian (quiet catalogue warm-stone Playfair+Inter taupe hairline grid compass rings), cobalt-grid (risograph cream cobalt graph-paper Newsreader), code-editorial (developer brand book warm paper terracotta EB Garamond navy code surface), coral (bold magazine coral ink cream Bebas Neue giant numerals), creative-mode (sparse neobrutalist cream 4px ink borders Archivo Black caps rationed accents), daisy-days (picture book charcoal outlines sunny pastels Fredoka One hand-drawn ornaments), editorial-forest (literary green pink cream Source Serif mono flat paper).

## LOOK line

With no design spec, look is LOOK line of SPEC.md, taken from brand/reference/subject itself: era, materials, where shown. Every part a number (hex,px,%,named face+weight), ground and hero from a medium rather than effects, BANNED line keeps off defaults. Inter, Space Grotesk, Instrument Serif, Geist, JetBrains Mono are where generated design lands; use when brand does, not by default. Copy palette and faces into root variables below.

## Video facts

- Full-screen linear gradients on dark grounds band under H.264; use radial gradient, solid fill, or solid plus local glow.
- Accent at 5% opacity disappears in compression: 15-25% for atmosphere, full saturation for focal element.

## Make it re-brandable

Declare palette and fonts as variables on root <html> and use everywhere, so person can re-brand from Studio Variables panel:

```html
<html data-composition-variables='[
  {"id":"color-ground","type":"color","label":"Background","default":"<ground from plan>"},
  {"id":"color-ink","type":"color","label":"Text","default":"<ink from plan>"},
  {"id":"color-accent","type":"color","label":"Accent","default":"<accent from plan>"},
  {"id":"font-display","type":"string","label":"Display font","default":"<display face from plan>"}
]'></html>
```

Reference as var(--color-accent); point registry item's colour and font variables at same values.
