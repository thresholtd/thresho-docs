import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import { buildTocItems, extractRenderedHeadings } from '../scripts/toc.mjs';

export const onRequest = defineRouteMiddleware(context => {
  const route = context.locals.starlightRoute;
  const { toc, entry } = route;
  if (!toc || !entry.rendered?.html || !toc.items.length) return;
  const headings = extractRenderedHeadings(
    entry.rendered.html,
    route.headings,
    toc.minHeadingLevel,
    toc.maxHeadingLevel,
  );
  if (headings === route.headings) return;
  route.headings = headings;
  toc.items = buildTocItems(headings, toc.items[0]);
});
