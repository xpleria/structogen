import type { Diagnostic } from "@xpleria/structogen-common";

export function hasErrors(diagnostics: Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === "error");
}

/** '<code> <source>:<line>:<col> <message>'; the location part is omitted when unknown. */
export function formatDiagnostic(d: Diagnostic): string {
  let location = d.source ?? d.pointer ?? "";
  if (location && d.line !== undefined) {
    location += `:${d.line}`;
    if (d.column !== undefined) location += `:${d.column}`;
  }
  return location ? `${d.code} ${location} ${d.message}` : `${d.code} ${d.message}`;
}

/** Removes exact duplicates while keeping order. */
export function dedupeDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  const seen = new Set<string>();
  const out: Diagnostic[] = [];
  for (const d of diagnostics) {
    const key = JSON.stringify([d.severity, d.code, d.message, d.source, d.pointer, d.line, d.column]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
