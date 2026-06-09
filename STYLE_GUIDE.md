# Arctic Teal — Portable Styling Guide

A drop-in design system extracted from the Ad Copy Editor. Use this as the visual baseline for any new app (React + Tailwind, or plain HTML/CSS) so they all feel like the same family.

---

## 1. Design Principles

1. **Calm over loud.** Muted teal accents on a near-white background. Color is reserved for primary actions, focus, and selection — never for decoration.
2. **Stroke icons only.** No emoji, no filled glyphs. 1.4–2px stroke SVGs in muted grays/teals.
3. **Soft geometry.** Generous rounding (`rounded-lg` / `rounded-xl`), subtle borders, faint shadows. No hard 1px lines anywhere except table dividers.
4. **System font.** No web font load. Native font stack keeps things fast and neutral.
5. **Hierarchy via weight + color, not size.** Most body copy is `text-sm`; rank is communicated by `font-medium`/`font-bold` and gray-scale.

---

## 2. Color Scheme — Arctic Teal

The single brand scale. Drop this into `tailwind.config.js` `theme.extend.colors`:

```js
brand: {
  50:  '#EEF6F8',  // page background, hover tints
  100: '#D0EFF5',  // active nav, tag pills, table header
  200: '#A8DDE8',  // card/input/button borders
  300: '#6ECADD',  // hover border on tiles
  400: '#2CBDD6',  // focus ring
  500: '#00A3BF',  // selected outline, brand-accent icons
  600: '#008FAA',  // primary button bg
  700: '#007A9A',  // primary button hover, dark accent text
  800: '#005C78',
  900: '#1E3A47',  // dark headings (rare)
}
```

### Semantic roles

| Role | Token | Hex |
|---|---|---|
| Page background | `brand-50` | `#EEF6F8` |
| Card / surface | `white` | `#FFFFFF` |
| Card border | `brand-200` | `#A8DDE8` |
| Primary action bg | `brand-600` | `#008FAA` |
| Primary action hover | `brand-700` | `#007A9A` |
| Focus ring | `brand-400` | `#2CBDD6` |
| Selected outline | `brand-500` | `#00A3BF` |
| Subtle pill bg | `brand-50` / `brand-100` | `#EEF6F8` / `#D0EFF5` |
| Brand text/link | `brand-700` | `#007A9A` |
| Primary text | `gray-900` | — |
| Secondary text | `gray-600` / `gray-700` | — |
| Tertiary / decorative | `gray-400` / `gray-500` | — |
| Danger | `red-600` → hover `red-700` | — |

### Don'ts

- **No blues or indigos** for "info" or "platform" tags. If you need a neutral platform tag, use `gray-50/200`. Brand variants use `brand-50/200`.
- **No multiple accent colors.** Tags, badges, selection states, focus — all draw from the same brand ramp.

---

## 3. Typography

### Font stack

Use Tailwind's default `font-sans` (system stack). No Google Fonts, no `@font-face`:

```
-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue",
Arial, "Noto Sans", sans-serif
```

Apply `antialiased` on `<body>`.

### Type scale

| Use | Class | Notes |
|---|---|---|
| Page title (H1) | `text-3xl font-bold text-gray-900` | Reserved for top-of-page headers |
| Section heading | `text-lg font-bold text-brand-700` or `text-gray-900` | Sparingly |
| Card title | `text-sm font-bold` | Most "headings" are sm + bold |
| Body | `text-sm text-gray-700` | Default everywhere |
| Helper / meta | `text-xs text-gray-500` | Captions, hints |
| Tertiary text | `text-xs text-gray-400` | Bullet items, decoration |
| Label (form) | `text-sm font-medium text-gray-700 mb-1` | `.label` class |

Rule of thumb: if you're reaching for `text-base`, you probably want `text-sm`. If you're reaching for `text-2xl`, you probably want `text-lg font-bold`.

---

## 4. Icon Style

**One rule:** Heroicons-style **outline / stroke** SVGs, nothing else.

- **Stroke width:** `1.4`–`2` (`1.4` for decorative tile icons, `1.5` for nav/UI, `2` for chevrons and small action icons)
- **Fill:** `none`
- **Line caps/joins:** `round`
- **Colors:**
  - `text-gray-400` — decorative / neutral
  - `text-gray-500` — secondary controls
  - `text-brand-500` — brand-accented (logo mark, "selected" check)
  - `text-brand-700` — interactive icons in active state
  - `currentColor` — inside buttons that already have a text color

### Sizes (use these, don't invent new ones)

| Context | Class |
|---|---|
| Inline / check-list | `h-3 w-3` |
| Inside buttons, small actions | `h-4 w-4` |
| Header / nav / standalone | `h-5 w-5` |
| Selection tiles, feature icons | `h-7 w-7` |

### Reusable icon template

```jsx
<svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400"
     fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
  <path strokeLinecap="round" strokeLinejoin="round" d="..." />
</svg>
```

### "Generate" / primary-action play icon (filled triangle is the one exception)

```jsx
<svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
  <path d="M8 5v14l11-7z"/>
</svg>
```

### Hard rules

- **Never use emoji** in UI text or buttons. Replace `✨` `📱` `🔗` `✅` with the corresponding stroke SVG.
- **No two-tone or filled icon sets.** Don't mix Heroicons solid + outline.
- Use Heroicons outline as the default source: <https://heroicons.com>

---

## 5. Component Recipes (Tailwind `@layer components`)

Drop these into `index.css`. They're the entire reusable vocabulary — every screen is built from these plus utility classes.

```css
@layer base {
  body {
    @apply bg-brand-50 text-gray-900 antialiased;
  }

  /* Consistent custom <select> chevron across browsers */
  select {
    appearance: none;
    -webkit-appearance: none;
    -moz-appearance: none;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='%236b7280'><path fill-rule='evenodd' d='M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 011.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z' clip-rule='evenodd'/></svg>");
    background-repeat: no-repeat;
    background-position: right 0.5rem center;
    background-size: 1rem;
  }
}

@layer components {
  .btn-primary {
    @apply bg-brand-600 text-white px-4 py-2 rounded-lg hover:bg-brand-700
           disabled:opacity-50 disabled:cursor-not-allowed transition-colors
           font-medium text-sm;
  }
  .btn-secondary {
    @apply bg-white text-gray-700 px-4 py-2 rounded-lg border border-brand-200
           hover:bg-brand-50 disabled:opacity-50 disabled:cursor-not-allowed
           transition-colors font-medium text-sm;
  }
  .btn-danger {
    @apply bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700
           disabled:opacity-50 transition-colors font-medium text-sm;
  }
  .input {
    @apply w-full border border-brand-200 rounded-lg px-3 py-2 text-sm
           focus:outline-none focus:ring-2 focus:ring-brand-400
           focus:border-transparent bg-white;
  }
  select.input { @apply pr-8 cursor-pointer; }
  .label { @apply block text-sm font-medium text-gray-700 mb-1; }
  .card  { @apply bg-white rounded-xl border border-brand-200 shadow-sm; }
}
```

---

## 6. Patterns

### Header / nav

- Sticky top bar: `bg-white border-b border-brand-200 sticky top-0 z-10`
- Inner row: `max-w-7xl mx-auto px-4 h-14 flex items-center justify-between`
- Active nav link: `bg-brand-100 text-brand-700 border border-brand-200`
- Inactive nav link: `text-gray-600 hover:text-brand-700 hover:bg-brand-50`

### Buttons

- **Primary** — solid teal, use `.btn-primary`. One per primary action on screen.
- **Secondary** — white with teal border, use `.btn-secondary`.
- **Danger** — solid red, only for destructive irreversible actions.
- **Icon-only** — `p-2 rounded-lg text-gray-400 hover:text-brand-700 transition-colors`.

Primary buttons that "do AI" or "generate" get the filled play-triangle SVG to the right of the label. Right-chevron (`›`) icon for "Proceed / Next".

### Cards

- Always `.card` (white, rounded-xl, brand-200 border, soft shadow).
- Padding: `p-4` for compact, `p-5` for default, `p-6` for prominent.
- Never stack a card directly on white — the page is `brand-50` so the border + shadow read.

### Inputs / forms

- Always pair `.label` above `.input` with `mb-1` spacing.
- Validation error: `text-xs text-red-600 mt-1`.
- Disabled state: handled by `.btn-*` and `.input` natively (opacity 0.5).

### Selectable tiles (used on NewTaskPage)

- Default: `border-2 border-gray-200 bg-white hover:border-brand-300 hover:shadow-sm`
- Selected: `border-2 border-brand-500 bg-brand-50 shadow-sm`
- Selected title: `text-brand-700`; unselected title: `text-gray-900`
- "Selected" indicator is always rendered with `opacity-0` / `opacity-100` toggle — never conditional render — to keep tile heights identical.

### Badges / pills

- Brand pill: `inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full border text-brand-700 bg-brand-50 border-brand-200`
- Neutral pill: same shape but `text-gray-600 bg-gray-50 border-gray-200`
- Tag pill (inside table rows): `bg-brand-100 text-brand-700` with no border.

### Tables

- Header row: `bg-brand-100 text-brand-700 text-xs font-semibold uppercase tracking-wide`
- Body rows: `bg-white` with `border-b border-brand-100` between rows.
- Hover: `hover:bg-brand-50`.

### Focus state

Universal: `focus:outline-none focus:ring-2 focus:ring-brand-400`. Don't write custom focus styles per component — let the input/button recipes handle it.

### Transitions

`transition-colors` for hover state changes. `transition-opacity` for show/hide. Avoid `transition-all` — it animates layout properties and feels rubbery.

### Shadows

Only `shadow-sm`. Skip `shadow-md`/`lg`/`xl` — they fight the calm palette.

### Spacing rhythm

- Page gutter: `px-4` mobile, `max-w-7xl mx-auto` desktop
- Section gap: `mb-8` (between major sections), `mb-4` (between cards)
- Inside cards: `space-y-3` (form rows) or `space-y-4` (content blocks)

---

## 7. Language & Microcopy

These aren't visual rules but they keep the "feel" consistent.

- Don't name the AI provider in UI. Say "AI" or "AI agent", not "Gemini" / "GPT" / "Claude".
- Use sentence case for buttons and headings: "Generate more", not "GENERATE MORE" or "Generate More".
- Loading state: "Generating…" (with `…` ellipsis character, not three dots).
- Empty states: one sentence + one CTA. No illustrations.

---

## 8. Quick-Start Checklist for a New App

1. Install Tailwind. Copy the `brand` color block (§2) into `tailwind.config.js`.
2. Copy the `@layer base` + `@layer components` block (§5) into `index.css`.
3. Add a sticky header per the pattern in §6.
4. Pick icons from Heroicons **outline**. Apply the size/color rules in §4.
5. Default every surface to `.card` and every form field to `.label` + `.input`.
6. Pick exactly one primary CTA per screen — `.btn-primary`. Everything else is `.btn-secondary` or an icon button.
7. Search and destroy emoji. Replace with stroke SVGs.

When you're done, the app should feel like a sibling of the Ad Copy Editor without anyone having to say so.
