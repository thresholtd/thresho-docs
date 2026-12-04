---
title: Templates and overlays
---

A Template is a site package with versions. A site installs one version.

Changes that you make in the editor are an overlay. thresho keeps the overlay apart from the Template source and applies it when it compiles the site.

The `extension` member of the manifest says what an overlay can change. Anything that it does not name is protected.

| Member | What it opens |
| --- | --- |
| `contentKeys` | text fields |
| `imageSlots` | images |
| `tokens` | design values |
| `anchors` | layout properties of one element |
| `regions` | places for added blocks |
| `routeKits` | page types to add |
| `sectionKits` | sections to add |

A new Template version reaches a site as an upgrade. The overlay is applied to the new version. If a change no longer fits, the overlay diagnostics name it.
