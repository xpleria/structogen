import type { Diagnostic } from '@xpleria/structogen-common';

/** Normalizes Windows separators to '/'. */
export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/');
}

export function baseName(p: string): string {
  const parts = normalizePath(p).split('/').filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

export function dirName(p: string): string {
  const n = normalizePath(p);
  const i = n.lastIndexOf('/');
  return i <= 0 ? n.slice(0, i + 1) || '/' : n.slice(0, i);
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.join('/')).replace(/(?<!^|:)\/{2,}/g, '/');
}

/** Strips trailing '/' characters. A loop, not /\/+$/, which backtracks polynomially (CodeQL js/polynomial-redos). */
export function trimTrailingSlashes(p: string): string {
  let end = p.length;
  while (end > 0 && p.charCodeAt(end - 1) === 47 /* '/' */) end--;
  return p.slice(0, end);
}

/** Path of `file` relative to `dir` when it lies inside; otherwise `file` unchanged. */
export function relativeTo(dir: string, file: string): string {
  const d = trimTrailingSlashes(normalizePath(dir)) + '/';
  const f = normalizePath(file);
  return f.startsWith(d) ? f.slice(d.length) : f;
}

// ---- diagnostics -------------------------------------------------------

export interface DiagnosticView {
  severity: Diagnostic['severity'];
  icon: string;
  code: string;
  location: string;
  message: string;
}

const ICONS: Record<Diagnostic['severity'], string> = { error: '✖', warning: '⚠', info: 'ℹ' };

export function severityIcon(severity: Diagnostic['severity']): string {
  return ICONS[severity];
}

/** `source:line:col`, `source:line`, `source#pointer`, or ''. */
export function formatLocation(d: Diagnostic): string {
  if (!d.source) return d.pointer ?? '';
  let loc = d.source;
  if (d.line !== undefined) {
    loc += `:${d.line}`;
    if (d.column !== undefined) loc += `:${d.column}`;
  } else if (d.pointer) {
    loc += `#${d.pointer}`;
  }
  return loc;
}

export function formatDiagnostic(d: Diagnostic): DiagnosticView {
  return {
    severity: d.severity,
    icon: severityIcon(d.severity),
    code: d.code,
    location: formatLocation(d),
    message: d.message,
  };
}

const ORDER: Record<Diagnostic['severity'], number> = { error: 0, warning: 1, info: 2 };

/** Errors first, then warnings, then info; stable within a severity. */
export function sortDiagnostics(list: readonly Diagnostic[]): Diagnostic[] {
  return list
    .map((d, i) => ({ d, i }))
    .sort((a, b) => ORDER[a.d.severity] - ORDER[b.d.severity] || a.i - b.i)
    .map((x) => x.d);
}

// ---- file tree ---------------------------------------------------------

export interface TreeNode {
  name: string;
  /** Full path ('a/b' for folders, the file path for files). */
  path: string;
  isDir: boolean;
  children: TreeNode[];
}

export interface FlatNode {
  node: TreeNode;
  depth: number;
}

/** Builds a folder tree from file paths; folders first, then alphabetical. */
export function buildFileTree(paths: readonly string[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', isDir: true, children: [] };
  for (const raw of paths) {
    const segs = normalizePath(raw).split('/').filter(Boolean);
    let cur = root;
    segs.forEach((seg, i) => {
      const last = i === segs.length - 1;
      const path = segs.slice(0, i + 1).join('/');
      let child = cur.children.find((c) => c.name === seg && c.isDir === !last);
      if (!child) {
        child = { name: seg, path, isDir: !last, children: [] };
        cur.children.push(child);
      }
      cur = child;
    });
  }
  const sort = (n: TreeNode): void => {
    n.children.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
    n.children.forEach(sort);
  };
  sort(root);
  return collapseSingleChildFolders(root.children);
}

/** Merges chains of single-child folders: a/b/c -> one node 'a/b/c'. */
function collapseSingleChildFolders(nodes: TreeNode[]): TreeNode[] {
  return nodes.map((n) => {
    let node = n;
    while (node.isDir && node.children.length === 1 && node.children[0]!.isDir) {
      const only = node.children[0]!;
      node = { ...only, name: `${node.name}/${only.name}` };
    }
    return { ...node, children: collapseSingleChildFolders(node.children) };
  });
}

/** Depth-first flat list honoring collapsed folder paths. */
export function flattenTree(nodes: readonly TreeNode[], collapsed: ReadonlySet<string>, depth = 0): FlatNode[] {
  const out: FlatNode[] = [];
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.isDir && !collapsed.has(node.path)) out.push(...flattenTree(node.children, collapsed, depth + 1));
  }
  return out;
}
