import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import browserslist from 'browserslist';
import fs from 'fs';
import {browserslistToTargets, transform} from 'lightningcss';
import path from 'path';
import {defineConfig} from 'vite';

const LEGACY_BROWSERS = 'chrome >= 80, edge >= 80, firefox >= 78, safari >= 13.1';

/**
 * Unwraps CSS @layer blocks (unsupported in Chrome < 99 / Edge < 99 on older Windows 7 systems)
 * while preserving exact cascade order (properties -> theme -> base -> utilities).
 */
function unwrapCssLayers(css: string): string {
  const out: string[] = [];
  const stack: Array<{unwrap: boolean}> = [];
  let i = 0;
  const len = css.length;

  while (i < len) {
    const ch = css[i];

    // Preserve CSS comments verbatim
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) {
        out.push(css.slice(i));
        break;
      }
      out.push(css.slice(i, end + 2));
      i = end + 2;
      continue;
    }

    // Preserve string literals verbatim
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (css[j] === '\\') {
          j += 2;
          continue;
        }
        if (css[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      out.push(css.slice(i, j));
      i = j;
      continue;
    }

    // Detect @layer statement or block
    if (ch === '@' && css.slice(i, i + 6).toLowerCase() === '@layer' && /\s/.test(css[i + 6] || '')) {
      let j = i + 6;
      while (j < len && css[j] !== '{' && css[j] !== ';') {
        j++;
      }
      if (css[j] === ';') {
        // Drop standalone layer ordering declaration (e.g. `@layer components;`)
        i = j + 1;
        continue;
      }
      if (css[j] === '{') {
        // Unwrap block: skip `@layer <name> {` and its matching `}`
        stack.push({unwrap: true});
        i = j + 1;
        continue;
      }
    }

    if (ch === '{') {
      stack.push({unwrap: false});
      out.push(ch);
      i++;
      continue;
    }

    if (ch === '}') {
      const top = stack.pop();
      if (!top || !top.unwrap) {
        out.push(ch);
      }
      i++;
      continue;
    }

    out.push(ch);
    i++;
  }

  return out.join('');
}

function legacyCssCompatPlugin() {
  const targets = browserslistToTargets(browserslist(LEGACY_BROWSERS));
  return {
    name: 'legacy-win7-css-compat',
    apply: 'build' as const,
    enforce: 'post' as const,
    generateBundle(_options: unknown, bundle: Record<string, {type: string; fileName: string; source?: string | Uint8Array}>) {
      for (const asset of Object.values(bundle)) {
        if (asset.type !== 'asset' || !asset.fileName.endsWith('.css') || asset.source == null) {
          continue;
        }
        const rawBuf =
          typeof asset.source === 'string' ? Buffer.from(asset.source, 'utf8') : Buffer.from(asset.source);
        const transformed = transform({
          filename: asset.fileName,
          code: rawBuf,
          minify: true,
          targets,
        });
        let css = Buffer.from(transformed.code).toString('utf8');
        // Strip `in oklab` inside Tailwind v4 custom property `--tw-gradient-position`
        // so gradients render identically in Chrome 80-109 / Edge 80-109 on Windows 7.
        css = css.replace(/(--tw-gradient-position\s*:\s*[^;}]*?)\s+in\s+oklab\b/gi, '$1');
        // Unwrap `@layer` blocks for Chrome < 99 / Edge < 99 compatibility.
        css = unwrapCssLayers(css);
        asset.source = css;
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      legacyCssCompatPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      target: ['es2019', 'chrome80', 'edge80', 'firefox78', 'safari13.1'],
      cssTarget: ['chrome80', 'edge80', 'firefox78', 'safari13.1'],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
