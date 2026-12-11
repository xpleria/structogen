/**
 * Path helpers that work on '/'-separated strings and never consult the process
 * cwd or the host drive, so the engine behaves identically on Windows, POSIX and
 * on a MemoryFileSystem with paths like '/proj/a.json'.
 */

export function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

export function isAbsolutePath(p: string): boolean {
  return /^(\/|[A-Za-z]:\/)/.test(toPosix(p));
}

/** Normalizes '.', '..' and duplicate slashes. A leading root ('/' or 'C:/') is kept. */
export function normalizePath(p: string): string {
  const posix = toPosix(p);
  const rootMatch = /^(\/|[A-Za-z]:\/)/.exec(posix);
  const root = rootMatch ? rootMatch[1] : "";
  const out: string[] = [];
  for (const seg of posix.slice(root.length).split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.length > 0 && out[out.length - 1] !== "..") out.pop();
      else if (!root) out.push("..");
      continue;
    }
    out.push(seg);
  }
  const joined = out.join("/");
  return root ? root + joined : joined || ".";
}

/** Like path.resolve, but without cwd/drive injection: `base` must be absolute. */
export function resolvePath(base: string, ...segments: string[]): string {
  let current = toPosix(base);
  for (const seg of segments) {
    const s = toPosix(seg);
    current = isAbsolutePath(s) ? s : `${current}/${s}`;
  }
  return normalizePath(current);
}

/**
 * Relative '/'-path from directory `from` to `to` (both absolute, normalized here).
 * When the two paths have different roots (e.g. `C:/proj` and `D:/out` on Windows) no
 * relative path exists, so the normalized absolute `to` is returned; `resolvePath` keeps it as is.
 */
export function relativePath(from: string, to: string): string {
  const rootOf = (p: string) => (/^([A-Za-z]:\/|\/)/.exec(p)?.[1] ?? "").toLowerCase();
  const nf = normalizePath(from);
  const nt = normalizePath(to);
  if (rootOf(nf) !== rootOf(nt)) return nt;
  const a = nf.split("/").filter(Boolean);
  const b = nt.split("/").filter(Boolean);
  // Drive letters compare case-insensitively (c:/ and C:/ are the same root).
  let i = rootOf(nf).length > 1 ? 1 : 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rel = [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/");
  return rel;
}

export function dirnamePath(p: string): string {
  const n = normalizePath(p);
  const idx = n.lastIndexOf("/");
  if (idx < 0) return ".";
  if (idx === 0) return "/";
  if (/^[A-Za-z]:\/[^/]*$/.test(n)) return n.slice(0, 3);
  return n.slice(0, idx);
}
