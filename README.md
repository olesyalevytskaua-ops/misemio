# Misemio

**[Read the product design case study →](docs/CASE-STUDY.md)** · [Prototype preview (in development)](https://olesyalevytskaua-ops.github.io/misemio/) · [Design system](ds/)

**A personal recipe library that feels like a cookbook you made yourself.**
Warm paper, serif titles, a quiet sage palette, and nothing that nags you.

Misemio comes from *mise en place* ("everything in its place"). The app saves recipes from links, screenshots or your own hands. It helps you pick what to cook today, plan a week of meals and turn that plan into a grocery list.

<p>
  <img src="docs/screens/splash-light.png" width="200" alt="Splash screen, light: paper still life with the misemio wordmark">
  <img src="docs/screens/splash-dark.png" width="200" alt="Splash screen, dark: deep green still life with chartreuse monogram">
</p>
<p>
  <img src="docs/screens/library.jpg" width="200" alt="Library: today's pick with a vertical swipe rail">
  <img src="docs/screens/recipe.jpg" width="200" alt="Recipe page with portions stepper">
  <img src="docs/screens/cook-mode.jpg" width="200" alt="Cook mode: one large step at a time">
  <img src="docs/screens/collections.jpg" width="200" alt="Collections as a numbered contents page">
</p>
<p>
  <img src="docs/screens/grocery.jpg" width="200" alt="Grocery list grouped by aisle">
  <img src="docs/screens/menu-dark.jpg" width="200" alt="Weekly menu in dark mode">
  <img src="docs/screens/recipe-dark.jpg" width="200" alt="Recipe page in dark mode">
</p>
<p>
  <img src="docs/screens/scan.jpg" width="200" alt="Scan: a photographed page read into the recipe form">
  <img src="docs/screens/signin.jpg" width="200" alt="Sign-in screen: Take your cookbook with you">
  <img src="docs/screens/signin-code.jpg" width="200" alt="Sign-in code screen: Check your email">
</p>

---

## What it does

| Screen | What you can do |
|---|---|
| **Splash** | The welcome screen when the app opens: a food still life (paper in light, deep green in dark), the monogram, the *misemio.* wordmark and "Save. Organize. Cook. Repeat." It animates in: the background settles, the monogram pops, the letters rise one by one, then the line, rule and button. Shown once per browser session; Start cooking or Esc closes it, and Me → Replay welcome screen brings it back. |
| **Library** | One "what to cook today" pick, ranked by what's planned, then saved this week, then favourites, then quick dishes, with the reason shown on the card. Scroll, swipe, use ↑ ↓ or the side rail to move to the next pick. |
| **Search** | Search by name, ingredient or note. Sort six ways (newest, A–Z, quickest, calories, protein, fewest ingredients) and filter by time, favourites, calories, protein or ingredient count. |
| **Recipe** | Scale portions and every amount updates. Edit or delete it, tick ingredients off as you go, favourite it, add it to a menu on a chosen day. Sample recipes also show nutrition. |
| **Cook mode** | One step at a time in large type with step progress. When a step names a time ("cover 6 minutes", "for two minutes"), a timer appears under it; a running timer follows you to other steps. Built to read from across the kitchen. |
| **Collections** | Your own shelves, laid out like a cookbook contents page. Drag the number (or use ↑ ↓ on the keyboard) to reorder, rename or delete a shelf without losing its recipes. |
| **Import** | Start from a link, a screenshot or a blank page. **Scan** reads one or more photos or screenshots on the phone itself, in English or Ukrainian, and **Paste text** does the same for copied text. Both sort what they find into name, portions, time, ingredients and steps, ready to correct, with Undo. **Nothing is required:** a link, a screenshot or just a name is enough, and photos, notes, a link, ingredients and steps can be added or removed at any time. Photos are kept with the recipe on the device. *(Reading a recipe straight from a link is planned.)* |
| **Menu → Grocery** | Plan meals by day for a number of people, then get one grocery list grouped by aisle or by recipe. Pantry staples are listed separately. |
| **Sign in** | Email code or Google, by invitation. *(Preview screens; accounts are not connected yet.)* |
| **Me** | Dark mode ("Dark kitchen"), a backup file you can save and restore, and sample recipes you can remove. Your recipes are yours. |

Changes are never confirmed with "Are you sure?". You act, and a toast offers **Undo** for 5 seconds.

---

## How it's built

The project is a **static web app with no build step**: plain HTML, CSS and JavaScript. The one library, [Tesseract.js](https://github.com/naptha/tesseract.js), reads text from photos and is loaded only on the first scan. Everything is organised around one rule: **screens are composed from a documented design system, and nothing bypasses it.**

```mermaid
flowchart LR
  T["tokens.css<br/>primitives → semantic tokens<br/>(light + dark)"] --> C["components.css<br/>.mm-* classes"]
  T --> U["ui.js<br/>MM.* component functions"]
  C --> A["app.js<br/>15 screens (hash routes)"]
  U --> A
  C --> DS["ds/index.html<br/>living design system"]
  U --> DS
  DS -. "live audit:<br/>raw colours · primitives · contrast" .-> A
```

```
misemio/
├── index.html              app shell (fonts + 5 scripts)
├── manifest.webmanifest   name, icons and colours for the home screen
├── sw.js                  offline copy of the app files
├── assets/
│   ├── tokens.css          the ONLY file with raw values: primitives → semantic tokens, light + dark
│   ├── components.css      component classes (.mm-*), semantic tokens only
│   ├── ui.js               component functions (MM.button, MM.indexRow, MM.sheet, …)
│   ├── scan.js             photo → text → recipe, all on the device
│   ├── shots.js            photos kept with a recipe, in IndexedDB
│   ├── app.js              screens, state, actions, undo, drag-to-reorder
│   ├── data.js             sample library (8 recipes, 5 collections)
│   └── img/                splash backgrounds (light + dark), app icons
├── vendor/tesseract/       text recognition, English and Ukrainian (Apache 2.0)
├── ds/
│   └── index.html          design system page: renders the real components and audits the app
└── docs/
    ├── design-system.md    design system v1.0: rules, primitives, type, decisions
    └── screens/            screenshots
```

### Architecture: from prototype to working app

The screens exist, so the plan adds only what they lack: sign-in, a database, photos and real recipe import. One service, Supabase, covers all four on its free plan. The only usage cost is reading screenshots, estimated at under one cent per recipe.

<img src="docs/screens/architecture.png" width="820" alt="Architecture diagram. The phone or browser holds sign-in, recipes, dish photos, import and an on-device copy. Each connects to its part of Supabase: auth, database, photo storage and an import function, which calls a recipe website or Claude Haiku. GitHub Pages serves the app files.">

| What | Where it will live | Offline |
|---|---|---|
| Email and name | Auth + `profiles` | stay signed in |
| Recipes and notes | `recipes` | read and edit |
| Collections | `collections` + `recipe_collections` | read and edit |
| Weekly menu | `menus` + `menu_items` | read and edit |
| Ticked groceries | `grocery_checks` | read and edit |
| Dish photos | private storage folder, compressed on the phone to about 250 KB | those already opened |
| Import screenshot | not kept, only read | no |
| Theme, timers | on the device only | yes |

**Why Supabase:** recipes, collections and menus reference each other, which suits SQL, and sign-in, storage and functions come with it. **Why not rebuild in an AI builder:** the screens and the design system are already done. **Staying free:** a daily request keeps the project awake and a weekly copy goes to a private repository, because the free plan pauses idle projects and has no automatic backups.

Today everything lives in the on-device copy, and screenshots are read by Tesseract on the phone for free. Claude Haiku is the planned step up for handwriting, busy photos and fractions, where on-device reading is weakest.

### Two-layer tokens

`tokens.css` is the single source of truth for colour, type, spacing, size and motion.

1. **Primitives** (`--mm-paper`, `--mm-deep-sage`, …) are raw values. Only semantic tokens reference them.
2. **Semantic tokens** (`--bg`, `--text`, `--text-2`, `--surface`, `--action-bg`, `--accent-bg`, `--selected-bg`, `--focus`, …) are the only names components and screens use.

Switching theme only swaps the semantic layer, so **every component gets dark mode automatically**.

### The design system page (`/ds`)

It isn't a static style guide. It loads the **same files the app uses**, so it can't drift:

- Each component is rendered live, with its usage signature and notes.
- The colour, type, spacing and icon specimens are generated from the tokens.
- A **contrast table** is computed in the browser for every text/background pair, in both themes.
- A **live audit** fetches `app.js`, `scan.js`, `shots.js`, `ui.js`, `components.css` and `index.html` and fails if any raw colour or `--mm-*` primitive appears outside `tokens.css`.

<img src="docs/screens/design-system.jpg" width="820" alt="Design system page: rules, navigation of components and live audit">

---

## Design system v1.0

**85 tokens · 32 components · 28 icons · 14 rules · 2 themes** (December 2026, counted on [`/ds`](https://olesyalevytskaua-ops.github.io/misemio/ds/) and in `tokens.css`)

### Palette: 60 / 25 / 10 / 5

| | Light ("Option B") | Dark ("Option C") |
|---|---|---|
| Background (60%) | Paper `#F6F3ED` | Deep Sage `#314E41` |
| Surfaces (25%) | Sage Pale `#E5E9DE` | Deep Sage 3 `#2A4338` |
| Actions (10%) | Deep Sage `#314E41` | Chartreuse `#D3DE66` |
| Details (5%) | Clay `#D7C4AF` | Fern `#5F7A6B` |
| Text | Ink `#1F1B18` · Moss `#556B57` | Paper · Hairline `#C9D4C0` |

Food photography brings the warm colour, so the UI itself uses **no pink, red or orange**. Sage `#A4B79F` is a surface only, never text (1.9:1 on paper).

### Type

- **Cormorant Garamond italic**: the display face, used for *one* 44px "serif moment" per screen plus editorial titles
- **DM Sans**: reading and controls (15 / 13, and 16 in fields so iPhones do not zoom the page)
- **DM Mono, uppercase, tracked 0.16em**: labels, buttons and tabs

### Shape, space, motion

Square corners everywhere (round only for the monogram, dots and toggles) · 4-pt spacing scale, 24px gutter · 44px minimum targets, 60px primary controls · 430px column · motion at 120 / 240 / 420ms (1400ms for the splash background only), which drops to 0 with `prefers-reduced-motion`.

Screens move like pages: a recipe comes in from the right, the way back from the left, tabs rise from below, one element after another. Sheets and toasts leave by the path they came, faster. Only what is new moves, so choosing a filter never replays the sheet.

### Components (`MM.*`)

`button` · `fileButton` · `iconButton` · `chip` / `chips` · `tag` · `segmented` · `stepper` · `toggle` · `check` · `timer` · `searchField` · `textField` · `textArea` · `photo` (letter + sprig placeholder) · `preview` · `thumb` · `monogram` · `topbar` · `section` · `listRow` / `list` · `indexRow` · `stats` · `dataRow` · `progress` · `empty` · `tabbar` · `rail` · `sheet` / `option` · `toast` (undo) · `actionbar` · `splash`

### The rules every screen is checked against

1. **Tokens only.** Raw values live in `tokens.css`; nothing else uses primitives.
2. **Compose, don't restyle.** A missing component is added to `/ds` first (preview, usage, notes), then used.
3. **One serif moment per screen**: exactly one `MM.display()` at 44px.
4. **Colour hierarchy 60/25/10/5**, with no pink, red or orange in the UI.
5. **Sage is never text.**
6. **Accent (chartreuse) at most once per light screen**; it becomes the primary action in dark mode.
7. **Square corners.**
8. **44px targets, named icon buttons, visible focus.**
9. **Contrast AA minimum, AAA for body text**, in both themes.
10. **Undo, not confirm.**
11. **Explain defaults.**
12. **No guilt, no streaks.** Progress is shown only for the task in hand.
13. **Your recipes are yours.** Export is always available in Me.
14. **Respect reduced motion.**

The full spec is in [`docs/design-system.md`](docs/design-system.md).

---

## Process and decision log

The work was done in small, checked steps. Each change goes through the design system first and then gets verified in the browser.

| Step | What happened |
|---|---|
| **Design system v1.0** | Defined primitives, semantic tokens, type, spacing and the first 25 components; built `/ds` with live rendering, a contrast table and a code audit. |
| **Audit against the rules** | Swept 11 routes in both themes for serif moments, accent usage, corner radius, target size, accessible names and contrast. Found three deviations. |
| **Fix: Search** | Had no serif moment. Added one `MM.display('Search')`. |
| **Fix: Cook mode** | Used a hand-built 32px display. Moved to `MM.display()` at 44px inside an `aria-live` region, so each new step is announced. |
| **Fix: dark surfaces** | Body text on `--surface` was 6.89:1 (AA only). Moved dark `--surface` to Deep Sage 3, giving **9.68:1 (AAA)**. |
| **Decision: Collections layout** | Compared three options (list with covers, index without photos, peek). Chose **Option 2, an index without photos**: it's the fastest to scan and the most editorial. Added `MM.indexRow` to the design system first, then rebuilt the screen. The number doubles as the drag handle. |
| **Feedback round (artifact comments)** | Cook mode shows only the current step, plus a new `MM.timer` for any step that names a time. On Library you scroll to the next pick, and shuffle is gone. |
| **Splash screen** | Light and dark backgrounds became tokens (`--splash-bg`), with the logotype size (`--type-wordmark`) and a hero motion duration (`--dur-hero`). Added `MM.splash` to `/ds` with a replayable preview, then showed it when the app opens. Every timing is a motion token, so reduced motion shows it instantly. |
| **Writing your own recipes** | The recipe form became complete and works from the keyboard. Timers read step times in English and Ukrainian, and keep the screen awake while they run. |
| **Ready for a phone** | Edit and delete, amounts that scale, backup and restore, install to the home screen and an offline copy. The sign-in screens were added as a preview. |
| **Scan and save first** | Photos and pasted text are read on the device. A link or a photo alone is enough to save; everything else can come later. `MM.fileButton` and `MM.thumb` brought the system to 32 components. |
| **Motion** | Screens, sheets, toasts, today's pick and cook-mode steps got an entrance and an exit from the existing motion tokens. Fixed sheets that replayed their entrance on every tap. |

Every step ends with the `/ds` live audit showing **PASS** for every file.

---

## Accessibility

- AAA contrast for body text in light and dark, AA for all secondary text, checked live on `/ds`
- 44 × 44px minimum targets; chips extend their hit area invisibly
- Every icon button has an accessible name; focus is always visible (`--focus`)
- Drag-to-reorder has a keyboard equivalent (↑ ↓ on the focused number)
- Cook mode steps are announced with `aria-live`
- All motion tokens go to 0 under `prefers-reduced-motion`

---

## Run it

### Online

The app is deployed with GitHub Pages, so you can open it in any browser with nothing to install:

- App: <https://olesyalevytskaua-ops.github.io/misemio/>
- Design system: <https://olesyalevytskaua-ops.github.io/misemio/ds/>

Every push to `main` redeploys the site.

### On your phone

- **iPhone:** open the app link in Safari → Share → **Add to Home Screen**.
- **Android:** open it in Chrome → menu → **Add to Home screen** or **Install app**.

Add it before you write any recipes, then always open it from the icon: on iPhone the home screen app keeps its own storage, separate from Safari. After the first visit it also opens without a connection.

### Locally

No install is needed. From the project folder:

```bash
python3 -m http.server 8000
```

- App: <http://localhost:8000>
- Design system: <http://localhost:8000/ds/>

Any static server works (for example `npx serve .`). Opening `index.html` directly from disk won't work, because `/ds` fetches the source files for its live audit.

After any change, open `/ds` and check that the **Live audit** shows PASS everywhere.

---

## Status

**In development, ready for hands-on testing on a phone.** You can write, edit, delete, file, plan, shop for and cook your own recipes. They are saved in the browser on your device, with a backup file you can export and restore.

Not there yet: accounts and sync (the sign-in screens are a preview and send nothing), dish photos on the library and recipe covers, and reading a recipe straight from a link. Scanning works best on clear printed text; amounts, fractions above all, need a check. The library starts with eight sample recipes, which you can remove in **Me**.
