---
title: Change words and photos
---

Keep words and photos out of the layout, so the store owner can change them without touching code. Here the same page gets a new message.

![The home page with the headline Volume One](/images/home-volume-one.webp)

![The same home page with the headline Rain ready](/images/home-rain-ready.webp)

You start from the `clothing-store` example in the [authoring pack](/guides/quickstart/).

## 1. Find the field in the page

The headline in `src/pages/Home.tsx` has no text of its own. It names a field:

```tsx title="src/pages/Home.tsx"
<h1><Content.Text field="title" /></h1>
<p><Content.Text field="introduction" /></p>
```

## 2. Change the text in the manifest

The words are in `content` in `thresho.site.json`. Change `Volume One.` to the new headline:

```json title="thresho.site.json" {2,3}
"content": {
  "title": "Rain ready.",
  "introduction": "Waxed cotton and heavy wool for wet mornings."
}
```

The layout stays the same. Only the words change.

## 3. Name a place for a photo

Photos work the same way. The manifest declares a slot:

```json title="thresho.site.json"
"media": [
  { "slot": "hero-womenswear", "kind": "image", "backend": "r2" }
]
```

The page shows the photo that belongs to that slot:

```tsx title="src/pages/Home.tsx"
<Presentation.Image
  className="cs-img"
  slot="hero-womenswear"
  alt="A woman in a long charcoal wool overcoat over a cream knit."
/>
```

You choose the photo itself in your thresho workspace, after you import the package. Always write an `alt` text that says what the photo shows.

## Next

- [Content elements](/reference/elements/content/)
- [Fonts and media](/guides/authoring/fonts-and-media/)
- [Decide what an editor can change](/guides/templates-and-overlays/)
