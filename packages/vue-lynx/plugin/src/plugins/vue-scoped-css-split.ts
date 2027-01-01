// Copyright 2026 Xuan Huang (huxpro). All rights reserved.
// Licensed under the Apache License Version 2.0 that can be found in the
// LICENSE file in the root directory of this source tree.

interface VueScopedCSSFragments {
  component: string;
  common: string;
}

const RULE_LIST_AT_RULES = new Set([
  'container',
  'document',
  'layer',
  'media',
  'scope',
  'starting-style',
  'supports',
]);

interface Terminator {
  index: number;
  kind: '{' | ';';
}

function findTerminator(css: string, start: number): Terminator | null {
  let quote = '';
  let parentheses = 0;
  let brackets = 0;

  for (let i = start; i < css.length; i++) {
    const char = css[i];
    const next = css[i + 1];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '/' && next === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 1;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '(') parentheses++;
    else if (char === ')') parentheses--;
    else if (char === '[') brackets++;
    else if (char === ']') brackets--;
    else if (parentheses === 0 && brackets === 0) {
      if (char === '{' || char === ';') return { index: i, kind: char };
    }
  }
  return null;
}

function findClosingBrace(css: string, open: number): number {
  let depth = 1;
  let quote = '';
  for (let i = open + 1; i < css.length; i++) {
    const char = css[i];
    const next = css[i + 1];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '/' && next === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 1;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return i;
  }
  return css.length - 1;
}

function splitSelectors(selectorList: string): string[] {
  const selectors: string[] = [];
  let start = 0;
  let quote = '';
  let parentheses = 0;
  let brackets = 0;
  for (let i = 0; i < selectorList.length; i++) {
    const char = selectorList[i];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(') parentheses++;
    else if (char === ')') parentheses--;
    else if (char === '[') brackets++;
    else if (char === ']') brackets--;
    else if (char === ',' && parentheses === 0 && brackets === 0) {
      selectors.push(selectorList.slice(start, i).trim());
      start = i + 1;
    }
  }
  selectors.push(selectorList.slice(start).trim());
  return selectors.filter(Boolean);
}

/**
 * Whether the native fragment of the component can hold a selector. It is only
 * used for the elements of the component itself, so it cannot be one that Vue
 * compiled from
 * - `:global()`, which has no scope attribute left,
 * - `:slotted()`, whose scope attribute ends in `-s`,
 * - `:deep()`, which goes on after the scope attribute.
 */
function belongsToComponent(selector: string): boolean {
  const scopes = [...selector.matchAll(/\[data-v-[a-zA-Z0-9]+(-s)?\]/g)];
  const last = scopes.at(-1);
  if (!last || scopes.some((scope) => scope[1])) return false;
  return !/[\s>+~]/.test(selector.slice(last.index + last[0].length).trimEnd());
}

function splitRuleList(css: string): VueScopedCSSFragments {
  let component = '';
  let common = '';
  let cursor = 0;

  while (cursor < css.length) {
    const triviaStart = cursor;
    while (cursor < css.length) {
      if (/\s/.test(css[cursor])) {
        cursor++;
        continue;
      }
      if (css[cursor] === '/' && css[cursor + 1] === '*') {
        const end = css.indexOf('*/', cursor + 2);
        cursor = end === -1 ? css.length : end + 2;
        continue;
      }
      break;
    }
    const trivia = css.slice(triviaStart, cursor);
    if (cursor >= css.length) {
      component += trivia;
      break;
    }

    const terminator = findTerminator(css, cursor);
    if (!terminator) {
      component += trivia + css.slice(cursor);
      break;
    }
    if (terminator.kind === ';') {
      component += trivia + css.slice(cursor, terminator.index + 1);
      cursor = terminator.index + 1;
      continue;
    }

    const header = css.slice(cursor, terminator.index);
    const close = findClosingBrace(css, terminator.index);
    const body = css.slice(terminator.index + 1, close);
    const end = Math.min(close + 1, css.length);
    const trimmedHeader = header.trim();

    if (trimmedHeader.startsWith('@')) {
      const name = /^@([\w-]+)/.exec(trimmedHeader)?.[1]?.toLowerCase();
      if (name && RULE_LIST_AT_RULES.has(name)) {
        const nested = splitRuleList(body);
        if (nested.component.trim()) {
          component += `${trivia}${header}{${nested.component}}`;
        }
        if (nested.common.trim()) {
          common += `${nested.component.trim() ? '' : trivia}${header}{${nested.common}}`;
        }
      } else {
        component += trivia + css.slice(cursor, end);
      }
      cursor = end;
      continue;
    }

    const selectors = splitSelectors(header);
    const componentSelectors = selectors.filter(belongsToComponent);
    const commonSelectors = selectors.filter(selector =>
      !belongsToComponent(selector)
    );
    if (componentSelectors.length > 0) {
      component += `${trivia}${componentSelectors.join(', ')} {${body}}`;
    }
    if (commonSelectors.length > 0) {
      common += `${componentSelectors.length > 0 ? '' : trivia}${commonSelectors.join(', ')} {${body}}`;
    }
    cursor = end;
  }

  return { component, common };
}

/**
 * Lift the rules that are not only for a component out of its `@cssId` block.
 * Lynx's debundler takes rules outside of those blocks for common CSS
 * (fragment 0), which the fragment of every component imports.
 */
export function routeVueScopedCSS(css: string): string {
  let output = '';
  let cursor = 0;

  while (cursor < css.length) {
    const terminator = findTerminator(css, cursor);
    if (!terminator) break;
    if (terminator.kind === ';') {
      output += css.slice(cursor, terminator.index + 1);
      cursor = terminator.index + 1;
      continue;
    }

    const close = findClosingBrace(css, terminator.index);
    const header = css.slice(cursor, terminator.index);
    if (/@cssid\b/i.test(header)) {
      const body = css.slice(terminator.index + 1, close);
      const { component, common } = splitRuleList(body);
      output += `${header}{${component}}${common}`;
    } else {
      output += css.slice(cursor, close + 1);
    }
    cursor = close + 1;
  }

  return output + css.slice(cursor);
}
