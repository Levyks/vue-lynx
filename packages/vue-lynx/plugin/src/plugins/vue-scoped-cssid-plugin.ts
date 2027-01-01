// Copyright 2026 Xuan Huang (huxpro). All rights reserved.
// Licensed under the Apache License Version 2.0 that can be found in the
// LICENSE file in the root directory of this source tree.

import { scopeIdToCssId } from 'vue-lynx/internal/ops';

import { routeVueScopedCSS } from './vue-scoped-css-split.js';

const PLUGIN_NAME = 'lynx:vue-scoped-cssid';

function extractCssIdFromQuery(query: string): number | null {
  if (!query.includes('type=style') || !query.includes('scoped')) return null;
  if (query.includes('cssId=')) return null;
  const match = query.match(/[?&]id=([a-f0-9]+)/);
  if (!match) return null;
  return scopeIdToCssId(match[1]);
}

export class VueScopedCSSIdPlugin {
  // biome-ignore lint/suspicious/noExplicitAny: rspack/webpack compiler type mismatch
  apply(compiler: any): void {
    // biome-ignore lint/suspicious/noExplicitAny: rspack/webpack compilation type not importable
    compiler.hooks.compilation.tap(PLUGIN_NAME, (compilation: any) => {
      const NormalModule = compiler.webpack?.NormalModule;
      if (!NormalModule?.getCompilationHooks) return;

      NormalModule.getCompilationHooks(compilation).loader.tap(
        PLUGIN_NAME,
        // biome-ignore lint/suspicious/noExplicitAny: rspack/webpack loaderContext type not importable
        (loaderContext: any) => {
          const query: string = loaderContext.resourceQuery ?? '';
          const cssId = extractCssIdFromQuery(query);
          if (cssId === null) return;

          const newQuery = query + `&cssId=${cssId}`;
          try {
            Object.defineProperty(loaderContext, 'resourceQuery', {
              value: newQuery,
              writable: true,
              configurable: true,
            });
          } catch {
            loaderContext.resourceQuery = newQuery;
          }
        },
      );

      const Compilation = compiler.webpack?.Compilation;
      const RawSource = compiler.webpack?.sources?.RawSource;
      if (!Compilation || !RawSource || !compilation.hooks.processAssets) return;

      compilation.hooks.processAssets.tap(
        {
          name: PLUGIN_NAME,
          // LynxTemplatePlugin encodes CSS at OPTIMIZE_HASH. Route rules one
          // stage earlier, after CSS extraction/minification has completed.
          stage: Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_HASH - 1,
        },
        () => {
          for (const asset of compilation.getAssets()) {
            if (!asset.name.endsWith('.css')) continue;
            const source = asset.source.source().toString();
            const routed = routeVueScopedCSS(source);
            if (routed !== source) {
              compilation.updateAsset(asset.name, new RawSource(routed));
            }
          }
        },
      );
    });
  }
}
