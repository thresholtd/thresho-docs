---
title: Write a thresho site package
tableOfContents: false
hero:
  tagline: Build a complete storefront in TSX and CSS. thresho supplies the catalog, prices, stock, cart and checkout.
  actions:
    - text: Start with the Quickstart
      link: /guides/quickstart/
      variant: primary
    - text: Browse elements
      link: /reference/elements/assistant/
      variant: secondary
---

A site package is a manifest and source files that thresho compiles into a website. These docs are for developers, agencies and coding tools. You do not need an account to read them. thresho checks, previews and publishes a package in your workspace.

## What the source looks like

You write the markup and the styles. SDK elements put the live business data in place.

```tsx title="src/components/CareerRow.tsx"
import { Careers } from "@thresho/site-sdk";

export default function CareerRow() {
  return (
    <article className="career-row">
      <h2><Careers.Field field="headline" /></h2>
      <div className="career-meta">
        <Careers.Field field="department" />
        <Careers.Field field="location" />
      </div>
      <Careers.Link>View role</Careers.Link>
    </article>
  );
}
```

## Guides

- [Quickstart](/guides/quickstart/)\
  Copy an example, install the types and check your first package.
- [Replicate an existing site with the Site SDK](/guides/replicate-an-existing-site/)\
  Move a site you already have into a package.
- [Authoring guide](/guides/authoring/)\
  The manifest, routes, styling, fonts, media and limits.
- [Templates and overlays](/guides/templates-and-overlays/)\
  Decide what an editor can change, and what stays protected.

## Reference

- [Elements](/reference/elements/assistant/)\
  Every SDK component, with its props and type declaration.
- [Diagnostics](/reference/diagnostics/)\
  What each code means, why it appears and how to fix it.
- [Changelog](/reference/changelog/)\
  What changed in each SDK version.
