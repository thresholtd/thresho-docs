import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import sidebar from './src/generated/sidebar.mjs';

export default defineConfig({
  site: 'https://docs.thresho.com',
  trailingSlash: 'always',
  output: 'static',
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [starlight({
    title: 'thresho docs',
    description: 'How to write a thresho site package: guides, elements, diagnostics and changes.',
    pagefind: true,
    routeMiddleware: ['./src/routeData.mjs'],
    social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/thresholtd/thresho-docs' }],
    sidebar,
  })],
});
