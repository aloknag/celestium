// With the GPU sky the default (src/lib/glDefault.ts), the first view asks at once for the GPU chunk, the texture
// manifest and the Earth map, instead of one round trip after another (docs/perf/wave-a-results.md, section 4). A short
// script at the top of <head> does it, so a ?gl=0 visit, which draws no GPU sky, asks for none of it. The chunk and its
// stylesheet are preload links; the manifest and the map are fetched there and handed to the renderer (src/gl/assets.ts):
// Chrome rejects a fetch() that joins a script-added preload still downloading (9 of 12 loads on a throttled link).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

type Link = [rel: 'modulepreload' | 'preload', href: string, as?: 'style'];

export function gpuPreload(): Plugin {
    let base = '/', root = '.';
    return {
        name: 'celestium:gpu-preload',
        apply: 'build',
        configResolved(config) {
            base = config.base;
            root = config.root;
        },
        transformIndexHtml: {
            order: 'post',
            handler(html, ctx) {
                const chunks = Object.values(ctx.bundle ?? {}).filter(o => o.type === 'chunk');
                const gpu = chunks.find(c => c.facadeModuleId?.replace(/\\/g, '/').endsWith('/src/gl/index.ts'));
                if (!gpu) throw new Error('gpu-preload: no chunk for src/gl/index.ts');
                const scripts = new Set<string>(), styles = new Set<string>();
                const take = (file: string) => {
                    const chunk = chunks.find(c => c.fileName === file);
                    if (!chunk || chunk.isEntry || scripts.has(file)) return;     // the page loads its entry itself
                    scripts.add(file);
                    chunk.viteMetadata?.importedCss.forEach(css => styles.add(css));
                    chunk.imports.forEach(take);
                };
                take(gpu.fileName);
                const manifest = JSON.parse(readFileSync(resolve(root, 'public/tex/manifest.json'), 'utf8')) as { maps: { earthDay: { file: string } } };
                const links: Link[] = [
                    ...[...scripts].map((f): Link => ['modulepreload', base + f]),
                    ...[...styles].map((f): Link => ['preload', base + f, 'style']),
                ];
                const early = [`${base}tex/manifest.json`, `${base}tex/${manifest.maps.earthDay.file}`];
                // crossorigin matches what module scripts and Vite's own stylesheet links ask for, so each link is used.
                const script = `<script>if(!/[?&]gl=0(&|$)/.test(location.search)){for(const [rel,href,as] of ${JSON.stringify(links)}){const l=document.createElement('link');l.rel=rel;l.href=href;l.crossOrigin='';if(as)l.as=as;document.head.appendChild(l)}window.__gpuEarly={};for(const u of ${JSON.stringify(early)}){const a=new URL(u,location.href).href;(window.__gpuEarly[a]=fetch(a)).catch(()=>{})}}</script>`;
                const out = html.replace(/<meta charset="[^"]*"\s*\/?>/i, meta => `${meta}\n    ${script}`);
                if (out === html) throw new Error('gpu-preload: no <meta charset> to follow');
                return out;
            },
        },
    };
}
