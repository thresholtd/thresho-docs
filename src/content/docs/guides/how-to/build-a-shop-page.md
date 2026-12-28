---
title: Build a shop page
---

List every product in a grid, then let customers search and browse by category. You design one card. thresho repeats it.

![A shop page with four products in a grid, each with a photo, a name and a price](/images/shop-grid.webp)

You start from the `clothing-store` example in the [authoring pack](/guides/quickstart/). The pictures show that example with sample products.

## 1. Design one card

```tsx title="src/components/Card.tsx"
import { Product } from '@thresho/site-sdk';

export default function Card() {
  return <article className="cs-card">
    <div className="cs-card-media"><Product.Link><Product.Image /></Product.Link></div>
    <div className="cs-card-row">
      <h2><Product.Link><Product.Name /></Product.Link></h2>
      <Product.Price />
    </div>
  </article>;
}
```

This is ordinary markup with your own class names. Each `Product` element reads the product that the card stands for.

## 2. Repeat it for every product

```tsx title="src/pages/Catalog.tsx" {9}
import { Catalog } from '@thresho/site-sdk';
import Card from '../components/Card';
import Shell from '../components/Shell';

export default function CatalogPage() {
  return <Shell>
    <Catalog.Root>
      <header className="cs-heading"><h1>Shop all</h1></header>
      <Catalog.Products className="cs-grid" item={Card} />
      <Catalog.Status />
    </Catalog.Root>
  </Shell>;
}
```

`Catalog.Products` takes your card as `item`. `Catalog.Status` tells customers when products are loading or when there is nothing to show.

## 3. Add search and categories

```tsx title="src/pages/Catalog.tsx" {10,12}
import { Catalog } from '@thresho/site-sdk';
import Card from '../components/Card';
import Shell from '../components/Shell';

export default function CatalogPage() {
  return <Shell>
    <Catalog.Root>
      <header className="cs-heading">
        <h1>Shop all</h1>
        <Catalog.Search className="catalog-search" label="Search clothing" />
      </header>
      <Catalog.Categories className="catalog-categories" label="Browse categories" />
      <Catalog.Products className="cs-grid" item={Card} />
      <Catalog.Status />
    </Catalog.Root>
  </Shell>;
}
```

The categories come from the store. You do not list them in the source.

![The shop page with a search field and buttons for Outerwear, Knitwear, Trousers and Accessories](/images/shop-filters.webp)

## 4. Try it

Choose **Knitwear**. The grid now shows only the 3 knitted products:

![The shop page after choosing Knitwear, with a sweater, a polo and a cardigan](/images/shop-knitwear.webp)

You did not write any code for this. `Catalog.Root` connects the parts inside it.

## Next

- [Build a product page](/guides/how-to/build-a-product-page/)
- [All Catalog elements](/reference/elements/catalog/)
