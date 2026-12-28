---
title: Fix a failed check
---

A check tells you what is wrong, in which file, and on which line. This guide breaks a page on purpose, then fixes it.

![A check message: event handlers are not allowed in source components, in Detail.tsx on line 16](/images/check-message.webp)

## 1. Break the page

Add a button of your own with a click handler, as you would in React:

```tsx title="src/pages/Detail.tsx" del={16}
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
        <button onClick={() => alert('Added')}>Add</button>
      </section>
    </article>
  </Shell>;
}
```

## 2. Read the first message

```text title="Check result"
UNSUPPORTED_SOURCE  event handlers are not allowed in source components
                    src/pages/Detail.tsx, line 16, column 17
UNSUPPORTED_SOURCE  function calls are not allowed in source components
                    src/pages/Detail.tsx, line 16, column 32
UNSUPPORTED_SOURCE  unsupported attribute onClick
                    src/pages/Detail.tsx, line 16, column 9
```

There are 3 messages, but they all point to line 16. Fix the first one, and the others often go away.

## 3. Look up the code

Each code has an entry with its cause and its fix. This one is [UNSUPPORTED_SOURCE](/reference/diagnostics/#unsupported-source).

A package describes the page. It does not run your own JavaScript in the customer's browser. For each action there is an SDK element.

## 4. Fix it and check again

Delete the marked line, line 16. `Product.QuickAdd` above it already adds the product to the cart. Check again, and the page passes.

## Three more things that often fail

- **Brackets around the page.** Write `return <Shell>`, not `return (<Shell>`. A component returns its markup directly.
- **A missing required part.** The message names it. See [Required controls per role](/guides/authoring/required-controls-per-role/).
- **A path that ends with a slash.** Write `/shop`, not `/shop/`.

## Next

- [All diagnostics](/reference/diagnostics/)
- [The validation loop](/guides/authoring/the-validation-loop/)
