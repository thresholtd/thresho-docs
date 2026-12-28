---
title: Give a page a new look
---

Write the page once, then change the design with CSS. The page code stays the same, and so does everything it sells.

![The product page as an elegant boutique: the photo in an arch, a thin serif headline and soft green colors](/images/look-atelier.webp)

You start from the `clothing-store` example in the [authoring pack](/guides/quickstart/). The pictures show that example with sample products.

## 1. Write the page once

Replace the contents of `src/pages/Detail.tsx`. Each part of the page has its own element or class name, so CSS can reach it:

```tsx title="src/pages/Detail.tsx"
import { Product } from '@thresho/site-sdk';
import Shell from '../components/Shell';

export default function Detail() {
  return <Shell>
    <article className="cs-detail">
      <div className="cs-gallery"><Product.GalleryImage /></div>
      <section className="cs-buy">
        <h1><Product.Name /></h1>
        <Product.Price className="cs-buy-price" />
        <Product.PurchaseTerms />
        <Product.Options />
        <Product.Availability />
        <Product.QuickAdd className="cs-quick-add" />
        <Product.Description className="cs-buy-description" />
      </section>
    </article>
  </Shell>;
}
```

## 2. Start plain

Add this to the end of `src/styles/site.css`. It gives the choices more room:

```css title="src/styles/site.css"
.cs-detail { padding-top: 24px; }
.cs-buy fieldset button { margin: 0 6px 6px 0; padding: 12px 20px; font-size: 14px; }
.cs-quick-add { padding: 8px 0 0; }
```

![The product page with a white background, a plain bold headline and dark round buttons](/images/look-classic.webp)

## 3. Make it loud

Replace what you added with this. The colors are variables, so a few lines change the whole site:

```css title="src/styles/site.css"
.cs-shell {
  --cs-canvas: #0b0d10;
  --cs-ink: #f4f5f2;
  --cs-secondary: #a7adb3;
  --cs-action: #d7ff3e;
  --cs-frost: rgba(11, 13, 16, .6);
  --cs-rule: #343a41;
  font-family: "Avenir Next", Avenir, sans-serif;
}
.cs-band { background: #d7ff3e; color: #0b0d10; }
.cs-detail { padding-top: 24px; }
.cs-buy h1 {
  color: #d7ff3e;
  font-family: "Avenir Next Condensed", "Arial Narrow", sans-serif;
  font-size: clamp(72px, 11.5vw, 148px);
  font-weight: 800;
  line-height: .8;
  letter-spacing: -.03em;
  text-transform: uppercase;
}
.cs-buy-price { font-size: 28px; }
.cs-buy fieldset { max-width: 350px; margin: 10px 0; }
.cs-buy button {
  min-height: 34px;
  margin: 0 2px 4px 0;
  padding: 8px 12px;
  border-radius: 0;
  background: #20252b;
  color: #f4f5f2;
  font: 600 13px/1 "Avenir Next", Avenir, sans-serif;
}
.cs-quick-add { padding: 8px 0 0; }
.cs-quick-add button {
  width: min(100%, 350px);
  min-height: 48px;
  background: #d7ff3e;
  color: #0b0d10;
  font-size: 17px;
  font-weight: 800;
}
@media (min-width: 1024px) {
  .cs-detail { position: relative; display: block; height: 760px; margin-top: -52px; padding: 0; overflow: hidden; }
  .cs-gallery { position: absolute; inset: 0 0 0 34%; }
  .cs-gallery img { height: 100%; object-fit: cover; object-position: 50% 8%; }
  .cs-buy { position: relative; top: 0; height: 100%; padding: 78px 24px 24px; }
  .cs-buy h1 { max-width: 8ch; }
  .cs-buy-description { position: absolute; top: 84px; right: 24px; max-width: 21ch; margin: 0; color: #0b0d10; font-size: 16px; font-weight: 600; }
}
```

![The same product page in black and lime, with a huge headline that runs over a large photo](/images/look-night.webp)

On a wide screen, the photo fills the page and the headline runs over it. On a phone, the parts stay in one column.

## 4. Make it quiet

The same page can also be calm. Replace the styles again:

```css title="src/styles/site.css"
.cs-shell {
  --cs-canvas: #dfe6dc;
  --cs-ink: #1d3a2c;
  --cs-secondary: #4b6355;
  --cs-action: #1d3a2c;
  --cs-frost: transparent;
  --cs-rule: #a9baa9;
  font-family: Optima, Candara, sans-serif;
}
.cs-band { background: #1d3a2c; color: #dfe6dc; font-weight: 400; }
.cs-capsule { padding: 0 8px; font-size: 16px; font-weight: 400; text-transform: none; }
.cs-detail { padding-top: 24px; }
.cs-gallery { overflow: hidden; border-radius: 999px 999px 0 0; }
.cs-buy { text-align: center; }
.cs-buy h1 {
  font-family: Didot, "Bodoni 72", serif;
  font-size: clamp(48px, 6.5vw, 84px);
  font-weight: 400;
  line-height: .98;
  letter-spacing: -.02em;
}
.cs-buy-price { font-size: 22px; font-weight: 400; }
.cs-buy button {
  min-height: 36px;
  margin: 0 2px 6px;
  padding: 8px 14px;
  background: transparent;
  color: #1d3a2c;
  box-shadow: inset 0 0 0 1px #8ba08e;
  font: 400 15px/1 Optima, Candara, sans-serif;
}
.cs-quick-add button { min-height: 50px; padding: 14px 56px; background: #1d3a2c; color: #dfe6dc; font-size: 17px; }
.cs-buy-description { max-width: 36ch; margin-inline: auto; font-size: 15px; }
@media (min-width: 1024px) {
  .cs-detail { grid-template-columns: 1fr 1fr; gap: 72px; align-items: center; padding: 8px 72px 40px; }
  .cs-gallery { height: 660px; }
  .cs-gallery img { height: 100%; object-fit: cover; object-position: 50% 20%; }
  .cs-buy { position: static; align-self: center; }
}
```

The photo sits in an arch because the top corners of `.cs-gallery` are fully round. This is the design at the top of this guide.

These fonts come from the visitor's device, so the page looks a little different where a font is missing. To use the same font everywhere, add it to the package. See [Fonts and media](/guides/authoring/fonts-and-media/).

## Next

- [Styling rules and limits](/guides/authoring/styling/)
- [Build a product page](/guides/how-to/build-a-product-page/)
- [Change words and photos](/guides/how-to/change-words-and-photos/)
