/**
 * Case conversion used by the schema parser (synthesized type names) and by the
 * template filters (design §4). Pure functions, no dependencies.
 */

export type CaseStyle = "pascal" | "camel" | "snake" | "kebab" | "constant" | "preserve";

/**
 * Splits an identifier-ish string into words.
 * Boundaries: any non-alphanumeric character, lower→upper case changes,
 * an upper-case run followed by an upper+lower pair (HTTPServer → HTTP, Server),
 * and letter↔digit changes.
 */
export function splitWords(input: string): string[] {
  const words: string[] = [];
  for (const chunk of input.split(/[^A-Za-z0-9]+/)) {
    if (!chunk) continue;
    const parts = chunk
      .replace(/([a-z])([A-Z])/g, "$1\u0000$2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1\u0000$2")
      .replace(/([A-Za-z])([0-9])/g, "$1\u0000$2")
      .replace(/([0-9])([A-Za-z])/g, "$1\u0000$2")
      .split("\u0000");
    for (const p of parts) if (p) words.push(p);
  }
  return words;
}

function isShortAcronym(word: string): boolean {
  return word.length <= 2 && /^[A-Z]+$/.test(word) && word.length > 1;
}

function capitalize(word: string): string {
  if (isShortAcronym(word)) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function guardLeadingDigit(result: string): string {
  return /^[0-9]/.test(result) ? `_${result}` : result;
}

export function pascalCase(input: string): string {
  return guardLeadingDigit(splitWords(input).map(capitalize).join(""));
}

export function camelCase(input: string): string {
  const words = splitWords(input);
  if (words.length === 0) return "";
  const [first, ...rest] = words;
  return guardLeadingDigit(first.toLowerCase() + rest.map(capitalize).join(""));
}

export function snakeCase(input: string): string {
  return guardLeadingDigit(splitWords(input).map((w) => w.toLowerCase()).join("_"));
}

export function kebabCase(input: string): string {
  return guardLeadingDigit(splitWords(input).map((w) => w.toLowerCase()).join("-"));
}

export function constantCase(input: string): string {
  return guardLeadingDigit(splitWords(input).map((w) => w.toUpperCase()).join("_"));
}

export function applyCase(input: string, style: CaseStyle): string {
  switch (style) {
    case "pascal":
      return pascalCase(input);
    case "camel":
      return camelCase(input);
    case "snake":
      return snakeCase(input);
    case "kebab":
      return kebabCase(input);
    case "constant":
      return constantCase(input);
    case "preserve":
      return input;
  }
}
