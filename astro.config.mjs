import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import sidebar from './src/generated/sidebar.mjs';

const codeSurface = 'var(--docs-code)';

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
    customCss: ['./src/styles/theme.css'],
    components: {
      Hero: './src/components/Hero.astro',
      MarkdownContent: './src/components/MarkdownContent.astro',
      SiteTitle: './src/components/SiteTitle.astro',
    },
    head: [{
      tag: 'link',
      attrs: { rel: 'preload', href: '/fonts/manrope-latin-6.0.0.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' },
    }],
    expressiveCode: {
      defaultProps: { wrap: true },
      styleOverrides: {
        borderRadius: '14px',
        borderColor: 'var(--sl-color-hairline)',
        codeBackground: codeSurface,
        codePaddingInline: '1.25rem',
        codePaddingBlock: '1.125rem',
        frames: {
          shadowColor: 'transparent',
          editorBackground: codeSurface,
          terminalBackground: codeSurface,
          terminalTitlebarBackground: codeSurface,
          editorTabBarBackground: codeSurface,
          editorActiveTabBackground: codeSurface,
          editorActiveTabIndicatorTopColor: 'transparent',
          editorActiveTabIndicatorBottomColor: 'var(--docs-mark)',
        },
      },
    },
    social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/thresholtd/thresho-docs' }],
    sidebar,
  })],
});
