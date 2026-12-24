---
name: rtl-ready
description: Rules for building and fixing right-to-left (RTL) user interfaces in Arabic, Hebrew, Persian and Urdu, and bilingual LTR/RTL sites. Use when creating or editing UI for an RTL language, adding Arabic or Hebrew to a site, building a bilingual site, or fixing layouts, text, numbers, icons, fonts or animations that look wrong in RTL. Includes a browser audit (npx rtl-ready audit) to check the result.
license: MIT
---

# RTL-ready UI

Right-to-left is not "flip the page". The layout mirrors, but numbers, code, brand names, media controls and many icons do not. Most RTL bugs come from writing LTR habits (left, right, ml-4, tracking-wide) into RTL pages. Follow these rules while writing the code, then check the page with the audit.

## 1. Set direction and language at the root

- Put `dir` and `lang` on `<html>`: `<html lang="ar" dir="rtl">`. Never only on a wrapper `<div>`.
- In a bilingual app, derive both from the active locale in the root layout. Next.js App Router: `<html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>` in `app/[locale]/layout.tsx`.
- RTL languages: Arabic `ar`, Hebrew `he`, Persian `fa`, Urdu `ur`, plus Pashto `ps`, Sindhi `sd`, Kurdish Sorani `ckb`, Yiddish `yi`, Dhivehi `dv`.
- Component libraries need to be told too: Radix `<DirectionProvider dir="rtl">`, MUI `createTheme({ direction: 'rtl' })` plus its RTL style plugin. See [frameworks](references/frameworks.md).

## 2. Write logical CSS, never physical

Logical properties follow the text direction, so one stylesheet works in both directions.

| Don't write | Write |
|---|---|
| `margin-left`, `ml-4` | `margin-inline-start`, `ms-4` |
| `padding-right`, `pr-4` | `padding-inline-end`, `pe-4` |
| `left: 0`, `left-0` | `inset-inline-start: 0`, `start-0` |
| `text-align: left`, `text-left` | `text-align: start`, `text-start` |
| `border-left`, `border-l` | `border-inline-start`, `border-s` |
| `border-top-left-radius`, `rounded-l-lg` | `border-start-start-radius`, `rounded-s-lg` |
| `float: left`, `float-left` | `float: inline-start`, `float-start` |

- Prefer `gap` over margins between siblings. Flexbox and grid already mirror in RTL. Don't add `flex-row-reverse` for RTL: that double-flips the order.
- Tailwind 3 `space-x-*` uses physical margins; use `gap-x-*`. In Tailwind 4, `space-x-*` is logical.
- Some properties have no logical form: `transform: translateX()`, `background-position`, `box-shadow` offsets, gradients (`to right`), `transform-origin`, and clip-path or SVG coordinates. Flip them for RTL with the `rtl:` variant or `[dir="rtl"] &`.
- Use the `rtl:`/`ltr:` variants only for these exceptions, not as a substitute for logical utilities.

Full mapping, including the exceptions: [CSS and Tailwind](references/css-and-tailwind.md).

## 3. Keep LTR content left-to-right

Numbers, phone numbers, emails, URLs, code, product codes and Latin brand names stay LTR inside RTL text. The Unicode bidi algorithm reorders their edges unless you isolate them.

- Wrap LTR values in `<bdi>` or `<span dir="ltr">`: phone numbers (`+962 79 123 4567` otherwise shows as `962 79 123 4567+`), digit groups separated by spaces, Latin text that ends with punctuation (`Next.js!` → `!Next.js`), and Latin text that starts with a number (`256 GB` → `GB 256`). A number after a Latin word (`iPhone 15`) is fine.
- Use `dir="auto"` on elements that show user-generated text (names, comments, search results) whose language you don't know.
- Inputs for email, phone and URL get `dir="ltr"`. The label stays RTL.
- An element with `dir="ltr"` or `<bdi>` follows its own direction, so `ms-3` on it puts the space on its left, away from the Arabic text. Put the spacing on the parent (`gap`) or on the RTL neighbor instead.
- Never reverse strings or digits in JavaScript to "fix" order. Isolation is the fix.

Details and edge cases: [text and bidi](references/text-and-bidi.md).

## 4. Mirror direction, not everything

- Mirror icons that show direction or progress: back/forward and next/previous arrows, chevrons in breadcrumbs, carousels and menus, "send" and "reply" style arrows, progress bars and sliders (they fill from the right).
- Don't mirror: media playback controls (play, fast-forward), clocks and circular refresh arrows, checkmarks, logos and brand marks, and anything that depicts a real-world object (a guitar, a hand, a camera).
- Mirror with `rtl:-scale-x-100` (Tailwind) or `[dir="rtl"] .icon-directional { transform: scaleX(-1) }`. Keep a list of directional icon names in one helper rather than flipping case by case.
- Carousels: pass the direction to the library (Embla `direction: 'rtl'`, Swiper reads `dir="rtl"` on its container) instead of reversing slides.
- Animations: any `x` or `translateX` value is physical. Multiply by the direction sign: `const sign = document.dir === 'rtl' ? -1 : 1; gsap.from(el, { x: 40 * sign })`. Horizontal scroll sections run right to left in RTL.

More: [icons and motion](references/icons-and-motion.md).

## 5. Arabic-script typography

These apply to Arabic, Persian and Urdu (connected scripts). Hebrew is not connected, so only the font rules apply to it.

- Never set `letter-spacing` on Arabic text: browsers handle it differently (Chrome keeps the letters joined, others may pull them apart), so the design is not reliable. Remove `tracking-*` for Arabic (`rtl:tracking-normal`, or `:lang(ar)`).
- Never use italic for Arabic: there is none, so the browser slants it. Use weight or color for emphasis (`em:lang(ar) { font-style: normal }`).
- `text-transform: uppercase` does nothing in Arabic or Hebrew. Don't rely on it for hierarchy.
- Give Arabic more line height: at least 1.6 for body text and 1.3 for headings. Harakat and tall letters clip below about 1.2. Urdu Nastaliq needs about 2.
- Load an Arabic font explicitly. Latin fonts (Inter, Geist, Manrope) have no Arabic, so the browser falls back to a system font that differs on every device. Good choices: IBM Plex Sans Arabic, Noto Sans Arabic, Noto Kufi Arabic, Tajawal, Cairo, Almarai, Readex Pro. Hebrew: Heebo, Assistant, Rubik, Noto Sans Hebrew. Persian: Vazirmatn. Urdu: Noto Nastaliq Urdu.
- Arabic looks smaller than Latin at the same font size. Bump it by about 1 to 2px or use a per-language size scale.

More: [typography](references/typography.md).

## 6. Numbers, dates and currency

- Format with `Intl` and the right locale instead of building strings: `new Intl.NumberFormat('ar-JO').format(n)`, `new Intl.DateTimeFormat('ar-SA', { calendar: 'islamic-umalqura' })`.
- Decide on digits deliberately; the locale picks them for you otherwise. In current browsers `ar-EG`, `ar-SA`, `ar-JO`, `ar-LB` and `ar-KW` give Arabic-Indic digits (١٢٣٤), while plain `ar`, `ar-AE`, `ar-MA`, `ar-DZ` and `ar-TN` give Western digits (1234). Many Arabic websites use Western digits. Force one with the `-u-nu-latn` or `-u-nu-arab` extension, for example `ar-JO-u-nu-latn`.
- `fa` formats dates in the Persian (Solar Hijri) calendar by default; pass `calendar: 'gregory'` if you need Gregorian dates.
- Keep prices, phone numbers and IDs LTR (section 3).

## 7. Check your work

After changing RTL UI, run the audit against the running page and fix what it reports:

```sh
npx rtl-ready audit http://localhost:3000/ar --json
npx rtl-ready audit http://localhost:3000/ar --mobile --json
```

- To check how an LTR page would look in RTL before translating it, add `--force-rtl`.
- Errors are real breakage: missing `dir`, unisolated phone numbers, sideways scrolling. Fix all of them.
- Warnings are usually real but need judgment: physical properties, unmirrored icons, LTR inputs, font fallback, tight line height, italic Arabic. If one is intentional (a decorative shape pinned to one side, an icon your code already swaps per locale), mark the element with `data-rtl-ignore` instead of leaving the warning.
- Also look at the page yourself in both directions, on a phone width. The audit can't judge everything: wrong translations, awkward line breaks, or images that should be mirrored.

## Quick checklist

- [ ] `<html lang dir>` set from the locale
- [ ] No `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right/rounded-l/border-l` in RTL-facing components
- [ ] `translateX`, GSAP `x`, shadows and gradients flipped for RTL
- [ ] Phone numbers, emails, URLs and Latin names isolated with `<bdi>` or `dir="ltr"`
- [ ] Email, phone and URL inputs have `dir="ltr"`
- [ ] Directional icons mirrored; media and real-world icons not
- [ ] Arabic font loaded; no letter-spacing, italic or tight line height on Arabic
- [ ] `npx rtl-ready audit` shows no errors at desktop and mobile widths
