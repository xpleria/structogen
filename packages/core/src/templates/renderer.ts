import { Liquid } from 'liquidjs';
import type { Diagnostic } from '@xpleria/structogen-common';
import type { ResolvedTemplateSet } from './resolver.js';
import { builtinFilters } from './filters.js';

export class TemplateRenderError extends Error {
  constructor(public diagnostic: Diagnostic) {
    super(diagnostic.message);
    this.name = 'TemplateRenderError';
  }
}
export class TemplateRenderer {
  private liquid: Liquid;
  constructor(
    private set: ResolvedTemplateSet,
    options: { extraFilters?: Record<string, (...args: any[]) => unknown> } = {},
  ) {
    const templates = Object.fromEntries(
      Object.entries(set.templates).map(([name, source]) => [`${name}.liquid`, source]),
    );
    this.liquid = new Liquid({
      templates,
      extname: '.liquid',
      strictFilters: true,
      strictVariables: false,
      jsTruthy: false,
      greedy: false,
    });
    for (const [name, filter] of Object.entries({
      ...builtinFilters(set.manifest),
      ...set.filters,
      ...options.extraFilters,
    }))
      this.liquid.registerFilter(name, filter);
  }
  private wrap(error: unknown, label: string): never {
    const e = error as { message?: string; token?: { getPosition?: () => number[] } };
    const position = e.token?.getPosition?.();
    throw new TemplateRenderError({
      severity: 'error',
      code: 'SG3001',
      message: `Template ${this.set.name}/${label}: ${e.message ?? String(error)}`,
      pointer: `${this.set.name}/${label}`,
      ...(position ? { line: position[0], column: position[1] } : {}),
    });
  }
  async renderTemplate(name: string, context: object): Promise<string> {
    try {
      return (await this.liquid.renderFile(name, context)) as string;
    } catch (e) {
      return this.wrap(e, name);
    }
  }
  async renderString(source: string, context: object, label = '<string>'): Promise<string> {
    try {
      return (await this.liquid.parseAndRender(source, context)) as string;
    } catch (e) {
      return this.wrap(e, label);
    }
  }
  async evaluateCondition(expression: string, context: object): Promise<boolean> {
    return (
      (await this.renderString(`{% if ${expression} %}1{% endif %}`, context, '<condition>')) ===
      '1'
    );
  }
}
export function finalizeOutput(text: string, newline: 'lf' | 'crlf'): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/(?:\n[\t ]*)+$/, '');
  if (!normalized) return '';
  const output = normalized + '\n';
  return newline === 'crlf' ? output.replace(/\n/g, '\r\n') : output;
}
