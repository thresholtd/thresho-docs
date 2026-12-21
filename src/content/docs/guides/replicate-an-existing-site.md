---
title: Replicate an existing site with the Site SDK
---

Move an existing custom website build or agency handoff into a clean, versioned format 2 site package connected to live catalog, cart, checkout, collection, careers, and form capabilities. This guide matches `@thresho/site-sdk` and authoring pack `2.13.0` (`site-source-compiler/12`, journey contract `presentation-retail-journey.v2`).

## When to use this path

- Use a vertical Template when you want to launch quickly on a maintained layout and customize it through [Templates and overlays](/guides/templates-and-overlays/).
- Use this migration path when you already have an approved custom site build or design handoff and want to rebuild its layout cleanly as a format 2 `@thresho/site-sdk` package without pasting raw computed-CSS snapshots.

## Prerequisites

1. Complete the setup in [Quickstart](/guides/quickstart/): download authoring pack `2.13.0` (`thresho-authoring-pack-2.13.0.zip`) and install `@thresho/site-sdk@2.13.0` as a dev dependency.
2. Extend `@thresho/site-sdk/tsconfig.json` in your `tsconfig.json`.
3. Associate `./node_modules/@thresho/site-sdk/schema/manifest.schema.json` with `thresho.site.json` in your editor settings. Do not add a `$schema` key to the manifest itself; the compiler rejects unknown manifest keys.
4. Read the pack's `schema/source.schema.json`, `rules/compiler-limits.json`, `rules/css-assets.json`, and [Routes, roles and journeys](/guides/authoring/routes-roles-and-journeys/) before converting pages.

`@thresho/site-sdk` contains declaration-only TypeScript types, JSON schemas, the component vocabulary, and the diagnostic catalog. It has no JavaScript runtime or React dependency. Local type checking gives fast feedback, while authoritative compilation, preview, and review run in your signed-in thresho workspace.

## Step-by-step workflow

### 1. Scaffold from an example and map routes

Copy one of the 2 reference examples in authoring pack `2.13.0` (`clothing-store` or `general`). Keep `thresho.site.json` at the package root and place TSX and CSS source files under `src/`.

Declare the required manifest keys:

- `kind`: `"thresho.website.source"`
- `formatVersion`: `2`
- `id`: lowercase identifier, 1 to 64 characters
- `name`: display name, 1 to 160 characters
- `journeys`: `["presentation-retail-journey.v2"]`
- `routes`: page definitions
- `content`: merchant-editable text values

Optional manifest keys are `locales` (1 to 8 unique tags, defaulting to `en`), `styles`, `fonts`, `media`, `forms`, `consent`, and `extension`.

Map each existing page to a route entry with `path`, `entry`, optional `capability` (`commerce.discovery`, `commerce.productPurchase`, `commerce.cart`, `content.collectionItem`, `careers.list`, or `careers.job`), and explicit `role` (`home`, `content`, `catalog`, `product`, `cart`, `checkout`, `confirmation`, `account`, or `notFound`):

- Declare a role on every route or on none. Packages without roles have no customer journey and cannot be submitted for review.
- Do not end any route path with a slash.
- Avoid protected first path segments (`account`, `api`, `auth`, `cart`, `checkout`, `classes`, `confirmation`, `email`, `events`, `feed.xml`, `internal`, `login`, `logout`, `newsletter`, `og-image`, `order`, `pay`, `portal`, `preview`, `review`, `robots.txt`, `sitemap.xml`, `stock-alerts`, and paths starting with `/:` or `__`) unless the route owns the matching role (`/cart`, `/checkout`, or `/confirmation`).
- Match your journey profile (`content`, `retail.catalog`, or `retail.transactional`). A `retail.transactional` package requires `home`, `catalog`, `product`, `cart`, and `checkout` routes, plain links to the cart route from `home`, `catalog`, and `product`, and the required controls listed in [Required controls per role](/guides/authoring/required-controls-per-role/).
- Add `seo.title` and `seo.description` content-field keys on every route with no role or with role `home`, `content`, `catalog`, or `product`. Omit `seo` on `cart`, `checkout`, `confirmation`, `account`, and `notFound`. Aim for 10 to 60 characters in `seo.title` and 50 to 160 characters in `seo.description`.

### 2. Map colors, typography, and spacing into design tokens and font slots

Convert your existing design system into plain, compiler-scoped CSS files under `src/` (up to 64 stylesheets). Put page-level backgrounds on `:root` rather than `html` or `body` selectors, and keep content constrained inside an inner wrapper.

Use the 6 registered CSS presentation tokens instead of duplicating hardcoded theme values:

| CSS token | Purpose |
| --- | --- |
| `--presentation-color-accent` | Accent color bound to the site palette |
| `--presentation-color-surface` | Surface color bound to the site palette |
| `--presentation-columns` | Column count (integer, 1 to 12) |
| `--presentation-gap` | Spacing gap (number, 0 to 96, unitless or `px`) |
| `--presentation-radius` | Corner radius (number, 0 to 32, unitless or `px`) |
| `--presentation-type-scale` | Type scale (number, 0.75 to 2, unitless, `em`, or `rem`) |

For elements that operators should adjust in the editor, add an explicit `nodeId` and use the 10 registered JSX design attributes (`data-design-columns`, `data-design-columns-tablet`, `data-design-columns-mobile`, `data-design-gap`, `data-design-image-ratio`, `data-design-typography`, `data-design-color`, `data-design-visibility`, `data-design-repeat`, `data-design-facet-search`). See [Design controls](/guides/authoring/design-controls/) and [Styling](/guides/authoring/styling/).

For typography, authoring pack `2.13.0` includes 2 built-in font families (`manrope` and `playfair-display`) plus `uploaded` custom font slots, up to 8 font slots total. The pack's `rules/css-assets.json` lists `woff2` and `ttf` as font formats. Do not link remote font stylesheets.

When declaring an uploaded font, include exactly these 8 portable fields:

- `slot`: lowercase slot name (cannot be `sans`, `serif`, or `mono`)
- `family`: `"uploaded"`
- `name`: 1 to 64 characters
- `sha256`: 64 lowercase hexadecimal characters matching the font file bytes
- `weight`: integer from 100 to 900 in steps of 100
- `style`: `"normal"` or `"italic"`
- `display`: `"swap"`
- `preload`: boolean

Never put `assetId` or `url` inside a font declaration; the workspace binds font assets and delivery URLs separately. Preserve the exact font bytes and SHA-256 digest when moving a package between sites. See [Fonts and media](/guides/authoring/fonts-and-media/).

### 3. Translate pages into `@thresho/site-sdk` components

Rebuild each page from the 78 components across 10 namespaces in `@thresho/site-sdk` `2.13.0` rather than importing arbitrary React code:

| Area | Namespaces and component counts |
| --- | --- |
| Commerce | [Catalog](/reference/elements/catalog/) (16), [Product](/reference/elements/product/) (20), [Cart](/reference/elements/cart/) (7), [Checkout](/reference/elements/checkout/) (9) |
| Structure and content | [Content](/reference/elements/content/) (3), [Presentation](/reference/elements/presentation/) (4), [Collection](/reference/elements/collection/) (7) |
| Engagement and hiring | [Form](/reference/elements/form/) (5), [Careers](/reference/elements/careers/) (6), [Assistant](/reference/elements/assistant/) (1) |

Key translation rules:

- Put merchant-editable text in `content` and render it with `<Content.Text field="..." />`. `Content.Text` discards authored children, so visible copy belongs in the manifest field.
- Use `Content.Link` (`scheme="tel"`, `"mailto"`, or `"https"`) and `Content.When` for optional rows that hide when empty.
- Declare logical `media` slots (`kind`: `image` or `video`; `backend`: `r2` or `stream`, up to 32 video slots; accepted image media types: `image/png`, `image/jpeg`, `image/webp`) and render them with `Presentation.Image` or `Presentation.Video`.
- Replace JavaScript navigation toggles with `Presentation.Menu` (up to 4 menus per route, requiring a literal `label` of 1 to 80 characters and at least one link).
- Replace JavaScript animation libraries with CSS motion (`@keyframes`, scroll-driven timelines, `@container`, `@layer`, filters) or the 5 built-in presets (`thresho-fade-in`, `thresho-rise`, `thresho-parallax`, `thresho-reveal`, `thresho-marquee`), which automatically receive a `prefers-reduced-motion: reduce` guard.
- Stay within the pack `2.13.0` [Limits](/guides/authoring/limits/): 65,536 bytes per source file, 524,288 expanded source bytes, 16,384 package markup nodes, 2,048 markup nodes per route, nesting depth 32 per route, 64 stylesheets, 10,000 code points per content value, 8 locales, 2,048 design descriptors, 1,048,576 ZIP compressed bytes, and 524,288 ZIP expanded bytes.

If you use a coding tool to accelerate translation, start from the prompt in [Instructions to give a code-writing tool](/guides/authoring/instructions-to-give-a-code-writing-tool/), supply your existing source build plus authoring pack `2.13.0`, and paste back diagnostics after each check.

### 4. Validate locally, check in thresho, and import

1. Run a no-emit TypeScript check (`npx tsc --noEmit`) to catch unknown component names, invalid props, missing required props, and enum mismatches. TypeScript alone does not establish compiler acceptance; spreads, unknown hyphenated JSX attributes, route rules, and size limits are enforced by the compiler.
2. Validate your manifest and file map against `schema/source.schema.json` in the authoring pack for early structural feedback.
3. Run an authoritative check without saving in your signed-in thresho workspace (open **Import** and choose **Check without saving**), or send `POST /api/studio/sites/{siteId}/presentation/source-checks` on your operator host with your session `X-CSRF-Token` header and body `{"source": {"manifest": {...}, "files": {...}}}`.
4. Resolve every error diagnostic and review blocker using [Diagnostics](/reference/diagnostics/) (all 65 codes in pack `2.13.0`), then check again and compare the compile identity.
5. Import the package, bind uploaded fonts and media slots in the workspace, save site settings, inspect the preview, and submit for review. See [The validation loop](/guides/authoring/the-validation-loop/).

## Common migration pitfalls

- **External scripts, dynamic code, and CSP restrictions**: The compiler rejects arbitrary JavaScript, React hooks, event handlers, spreads, dynamic expressions, third-party imports (only `@thresho/site-sdk` and package-local modules are allowed), remote CSS or fonts, uploaded SVG, `data:` URLs, `javascript:` URLs, and external asset fetches ([`UNSUPPORTED_SOURCE`](/reference/diagnostics/#unsupported-source)). Replace interactive widgets with admitted SDK controls and CSS-only motion.
- **Image sizing, formats, and `alt` text**: Never embed image URLs, asset identities, or inline SVG assets in source ([`INVALID_MEDIA`](/reference/diagnostics/#invalid-media)). Bind `image/png`, `image/jpeg`, or `image/webp` assets to logical slots, provide a meaningful required `alt` prop on every `Presentation.Image`, and constrain aspect ratios with `data-design-image-ratio` (`1/1`, `4/5`, `3/2`, or `16/9`).
- **Hardcoded prices, stock, or policies**: Never copy static prices, inventory counts, tax notes, pickup copy, or return policies from the legacy site. Render live commerce data and required disclosures through `Product.Price`, `Product.Availability`, `Product.PurchaseTerms`, and the `Checkout.*` slots, and display merchant-managed return terms with `<Content.Text field="return_policy" />`. See [Content fields and disclosures](/guides/authoring/content-fields-and-disclosures/).
- **Hidden or overridden disclosures and consent banners**: Never apply `hidden`, `inert`, `aria-hidden`, `style`, or `data-design-visibility` to `Product.Price`, `Product.PurchaseTerms`, required `Checkout.*` slots, or their ancestors ([`DISCLOSURE_HIDDEN`](/reference/diagnostics/#disclosure-hidden)). Never select `data-thresho-disclosure` ([`DISCLOSURE_OVERRIDDEN`](/reference/diagnostics/#disclosure-overridden)) or target `data-thresho-consent` / `thresho-consent*` classes or IDs ([`CONSENT_OVERRIDDEN`](/reference/diagnostics/#consent-overridden)). Customize optional cookie banner heading (1 to 60 characters), intro (1 to 240 characters), and `privacyPath` through the manifest `consent` member.
- **Reserved selectors, IDs, and mismatched tokens**: Use `:root` instead of `html` or `body` selectors, never start an element `id` with `site-source-` ([`RESERVED_ELEMENT_ID`](/reference/diagnostics/#reserved-element-id)), and use each `--presentation-*` token only in properties its kind allows ([`TOKEN_SINK_REFUSED`](/reference/diagnostics/#token-sink-refused)).
- **Accessibility and touch targets**: Keep exactly one `<main>` element per route ([`ACCESSIBILITY_MAIN_REQUIRED`](/reference/diagnostics/#accessibility-main-required)), maintain readable text and accent contrast ([`ACCESSIBILITY_TEXT_CONTRAST`](/reference/diagnostics/#accessibility-text-contrast)), and give links, buttons, and `Presentation.Menu` toggles at least a 44px hit target ([`ACCESSIBILITY_TARGET_SIZE`](/reference/diagnostics/#accessibility-target-size)).
- **Form consent and disallowed fields**: Every form needs a consent label and a `privacyPath` pointing to a declared route on the same site, and cannot collect health, identity, or payment data.
- **Customer-facing brand copy**: Keep every customer-facing heading, body string, SEO title, SEO description, and footer notice branded to the operator's business, never `thresho`.
