import { describe, expect, it } from 'vitest';

import { routeVueScopedCSS } from '../../../vue-lynx/plugin/src/plugins/vue-scoped-css-split.js';

const scope = '[data-v-abcd1234]';

/** What is left in the @cssId block, and what has been moved out of it. */
function route(css: string): { component: string; common: string } {
  const routed = routeVueScopedCSS(`@cssId "1" "Example.vue" {\n${css}\n}`);
  let depth = 0;
  const end = [...routed].findIndex((char) => {
    if (char === '{') depth++;
    return char === '}' && --depth === 0;
  });
  return { component: routed.slice(0, end + 1), common: routed.slice(end + 1) };
}

describe('Vue scoped CSS fragment routing', () => {
  it('keeps ordinary scoped rules in the component', () => {
    const css = `.a${scope} { color: red; } .b .c${scope}:active { top: 0; }`;
    const { component, common } = route(css);

    expect(component).toContain('color: red');
    expect(component).toContain('top: 0');
    expect(common.trim()).toBe('');
  });

  it('moves :global, :slotted and :deep rules to common', () => {
    const { component, common } = route(`
      .ordinary${scope} { color: red; }
      .global { color: blue; }
      .slotted[data-v-abcd1234-s] { color: green; }
      .host${scope} .deep { color: teal; }
    `);

    expect(component).toContain('.ordinary');
    for (const name of ['.global', '.slotted', '.deep']) {
      expect(component).not.toContain(name);
      expect(common).toContain(name);
    }
  });

  it('splits a list of selectors', () => {
    const { component, common } = route(`.a${scope}, .b { color: red; }`);

    expect(component).toContain(`.a${scope}`);
    expect(component).not.toContain('.b');
    expect(common).toMatch(/^\.b \{/);
  });

  it('keeps keyframes whole', () => {
    const css = '@keyframes in-abcd1234 { from { top: 0; } to { top: 1px; } }';
    const { component, common } = route(css);

    expect(component).toContain(css);
    expect(common).toBe('');
  });

  it('leaves CSS outside of @cssId blocks alone', () => {
    const css = '.plain { color: red; }';

    expect(routeVueScopedCSS(css)).toBe(css);
  });
});
