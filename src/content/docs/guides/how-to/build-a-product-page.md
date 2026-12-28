---
title: Build a product page
---

Show one product with its photo, price, choices and buy button. You write the layout. thresho fills in the live data.

![A finished product page: a waxed field jacket with its price, colors, sizes, stock and a Quick Add button](/images/product-page.webp)

You start from the `clothing-store` example in the [authoring pack](/guides/quickstart/). The pictures show that example with sample products.

## 1. Start with the photo and the name

Replace the contents of `src/pages/Detail.tsx`:

```tsx title="src/pages/Detail.tsx" {8,10}
import { Product } from '@thresho/site-sdk';
import Shell from '../components/Shell';

export default function Detail() {
  return <Shell>
    <nav className="cs-crumbs" aria-label="Breadcrumb"><a href="/shop">Shop all</a></nav>
    <article className="cs-detail">
      <div className="cs-gallery"><Product.GalleryImage /></div>
      <section className="cs-buy">
        <h1><Product.Name /></h1>
      </section>
    </article>
  </Shell>;
}
```

`Product.GalleryImage` and `Product.Name` know which product to show, because the route `/shop/:slug` has the role `product`.

## 2. Check it, and read what is missing

Check the source. thresho names each required part that the page does not have yet:

```text title="Check result"
DISCLOSURE_REQUIRED  The required disclosure product.price is missing.
DISCLOSURE_REQUIRED  The required disclosure product.purchaseTerms is missing.
INVALID_ROUTE        product route requires Product.QuickAdd
```

A store that takes orders must show the price, the purchase terms and a way to buy.

## 3. Add the price, the choices and the button

```tsx title="src/pages/Detail.tsx" {11-15}
import { Product } from '@thresho/site-sdk';
import Shell from '../components/Shell';

export default function Detail() {
  return <Shell>
    <nav className="cs-crumbs" aria-label="Breadcrumb"><a href="/shop">Shop all</a></nav>
    <article className="cs-detail">
      <div className="cs-gallery"><Product.GalleryImage /></div>
      <section className="cs-buy">
        <h1><Product.Name /></h1>
        <Product.Price className="cs-buy-price" />
        <Product.PurchaseTerms />
        <Product.Options />
        <Product.Availability />
        <Product.QuickAdd className="cs-quick-add" />
      </section>
    </article>
  </Shell>;
}
```

Check again. The page passes, and it now sells:

![The product page with price, color and size choices, the text In stock and a Quick Add button](/images/product-buy.webp)

`Product.Options` draws a button for each color and size. `Product.Availability` changes when a customer picks one.

## 4. Finish with the details

Import `Content`, then add the description and your return policy after the button:

```tsx title="src/pages/Detail.tsx"
<Product.Description className="cs-buy-description" />
<p><Content.Text field="return_policy" /></p>
```

The return policy is text that the store owner edits. It stays empty until they write one.

## Next

- [Build a shop page](/guides/how-to/build-a-shop-page/)
- [All Product elements](/reference/elements/product/)
- [Required controls per role](/guides/authoring/required-controls-per-role/)
