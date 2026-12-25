# UI, UX and responsiveness audit

Check the interface at real sizes and from the code.

## Sizes to check

- Phone portrait: 360 and 390 px wide.
- Tablet: 768 px wide.
- Desktop: 1280 and 1440 px wide.
- One landscape phone view for full-screen or media layouts.

Capture each main screen at each relevant size. A screenshot or a measured layout value counts as evidence.

## Layout and responsiveness

- No horizontal scroll at any size.
- Text does not clip, overlap or truncate without a visible reason.
- Grids and flex rows wrap on small screens.
- Fixed heights and widths do not break with longer text or translation.
- Media keeps its aspect ratio and does not jump while loading.
- Sticky and fixed headers do not cover content or inputs.
- Modals fit small screens and scroll inside.

## Interaction

- Tap targets are at least about 44 px on phones.
- Hover-only controls have a touch equivalent.
- Buttons show a disabled or loading state while work runs.
- Double submission is prevented.
- Keyboard users can reach every control in order and see focus.
- Escape closes dialogs and returns focus.

## States

- Every data view has loading, empty, error and success states.
- Forms keep user input after an error and show the error next to the field.
- Long actions show progress and can be retried.
- Network failure shows a clear message and a retry path.

## Readability and accessibility

- Contrast of text on every surface passes normal reading standards.
- Body text on phones is large enough to read without zoom.
- Labels are linked to inputs; images have alt text unless decorative.
- Heading order is logical; the page has a language attribute.
- Color is not the only signal for state or errors.
- Motion respects reduced-motion settings where animation is heavy.

## Arabic and RTL

- Layout mirrors correctly with `dir="rtl"`: margins, icons, alignment, flex order.
- Punctuation, numbers and Latin words inside Arabic text keep correct order.
- Fonts include Arabic glyphs with good weights and no fallback jumps.
- Truncation and line height work for Arabic script.
- Both directions can render if the product ships more than one language.

## Copy and polish

- No placeholder text, lorem ipsum, TODO copy or exposed internal names.
- Buttons and links lead somewhere real.
- Error messages are written for users and actionable.
- Titles and metadata are set per page.

## Reporting

Report each issue with the screen, the size where it appears, the evidence, the impact on the user, and the smallest fix. Group cosmetic issues separately from blockers.
