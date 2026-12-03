import { resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import siteConfig from './site.config.json';
import {
  buildJsonLd,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
  buildStaticFallbackHtml,
  readPortraitManifest,
} from './scripts/aiReadable';
import { buildOgPng, pageDescription, pageTitle, readPayload } from './scripts/ogImage';

const DATA_PATH = resolve(__dirname, 'public/data/leaderboard.json');
const PORTRAIT_MANIFEST_PATH = resolve(__dirname, 'public/portraits/manifest.json');
const FONT_DIR = resolve(__dirname, 'scripts/fonts');

/** Social link previews (manual §10b): meta tags in index.html and og.png, both from leaderboard.json. */
function socialPreview(): Plugin {
  const siteUrl = siteConfig.siteUrl.replace(/\/$/, '');
  const abs = (path: string) => (siteUrl ? `${siteUrl}/${path}` : `./${path}`);
  let isBuild = false;
  return {
    name: 'mpb-social-preview',
    configResolved(config) {
      isBuild = config.command === 'build';
      if (isBuild && !siteUrl) {
        config.logger.warn(
          '\n[mpb] site.config.json has no siteUrl: link previews will use relative URLs, which X and LinkedIn ignore. Set it before launch.\n'
        );
      }
    },
    transformIndexHtml(html) {
      const data = readPayload(DATA_PATH);
      const title = `${pageTitle(data)} · Model Personality Bench`;
      const description = pageDescription(data);
      const meta = (attr: 'name' | 'property', key: string, content: string) => ({
        tag: 'meta',
        attrs: { [attr]: key, content },
        injectTo: 'head' as const,
      });
      const outHtml = isBuild
        ? html.replace('<div id="root"></div>', `<div id="root">${buildStaticFallbackHtml(data, siteUrl)}</div>`)
        : html;
      return {
        html: outHtml,
        tags: [
          { tag: 'title', children: title, injectTo: 'head' as const },
          meta('name', 'description', description),
          meta('name', 'author', 'David Barthwell'),
          meta('name', 'robots', 'index, follow, max-image-preview:large, max-snippet:-1'),
          ...(siteUrl ? [{ tag: 'link', attrs: { rel: 'canonical', href: `${siteUrl}/` }, injectTo: 'head' as const }] : []),
          {
            tag: 'link',
            attrs: { rel: 'alternate', type: 'text/markdown', href: abs('llms.txt'), title: 'LLM-readable summary (llms.txt)' },
            injectTo: 'head' as const,
          },
          {
            tag: 'link',
            attrs: { rel: 'alternate', type: 'text/markdown', href: abs('llms-full.txt'), title: 'Complete benchmark report in Markdown' },
            injectTo: 'head' as const,
          },
          {
            tag: 'link',
            attrs: { rel: 'alternate', type: 'application/json', href: abs('data/leaderboard.json'), title: 'Leaderboard JSON' },
            injectTo: 'head' as const,
          },
          meta('property', 'og:type', 'website'),
          meta('property', 'og:title', pageTitle(data)),
          meta('property', 'og:description', description),
          meta('property', 'og:image', abs('og.png')),
          meta('property', 'og:image:width', '1200'),
          meta('property', 'og:image:height', '630'),
          meta('property', 'og:image:alt', `Heatmap of ${data.models.length} AI models across ${data.axes.length} behavioral measures`),
          ...(siteUrl ? [meta('property', 'og:url', `${siteUrl}/`)] : []),
          meta('name', 'twitter:card', 'summary_large_image'),
          meta('name', 'twitter:title', pageTitle(data)),
          meta('name', 'twitter:description', description),
          meta('name', 'twitter:image', abs('og.png')),
          {
            tag: 'script',
            attrs: { type: 'application/ld+json' },
            children: buildJsonLd(data, siteUrl),
            injectTo: 'head' as const,
          },
        ],
      };
    },
    generateBundle() {
      const data = readPayload(DATA_PATH);
      const manifest = readPortraitManifest(PORTRAIT_MANIFEST_PATH);
      const address = (siteUrl || 'Model Personality Bench').replace(/^https?:\/\//, '');
      const lastmod = data.run_metadata?.generated_at ?? new Date().toISOString().slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'og.png', source: buildOgPng(data, address, FONT_DIR) });
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: buildLlmsTxt(data, siteUrl) });
      this.emitFile({ type: 'asset', fileName: 'llms-full.txt', source: buildLlmsFullTxt(data, manifest, siteUrl) });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: buildRobotsTxt(siteUrl) });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: buildSitemapXml(siteUrl, lastmod) });
    },
  };
}

/** Dev only: re-run the portrait resizer whenever a self-portrait lands in public/portraits (SELF_PORTRAIT_SPEC.md). */
function portraitSizesWatcher(): Plugin {
  return {
    name: 'mpb-portrait-sizes',
    apply: 'serve',
    configureServer(server) {
      const dir = resolve(__dirname, 'public/portraits');
      server.watcher.add(dir);
      const run = (file: string) => {
        if (!file.startsWith(dir) || /[\\/](thumb|md)[\\/]/.test(file) || !/\.(jpe?g|png|webp)$/i.test(file)) return;
        execFile('node', [resolve(__dirname, 'scripts/portraitSizes.mjs')], (err, stdout, stderr) => {
          if (err) server.config.logger.error(`[portraits] resize failed: ${stderr || err.message}`);
          else server.config.logger.info(stdout.trim());
        });
      };
      server.watcher.on('add', run);
      server.watcher.on('change', run);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), socialPreview(), portraitSizesWatcher()],
});
