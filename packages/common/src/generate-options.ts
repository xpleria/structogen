import type { Diagnostic, GeneratedFile } from "./types.js";

/** Names of the built-in template sets. */
export type SupportedLanguage =
  | "csharp"
  | "cpp"
  | "java"
  | "typescript"
  | "javascript"
  | "python";

/** One entry of `targets` in structogen.json (design §9). */
export interface TargetConfig {
  /** Template set name; defaults to the target key. */
  templateSet?: string;
  /** Relative to the project file; defaults to `<outputDir>/<target>`. */
  outputDir?: string;
  /** Overrides the template set's `options`. */
  options?: Record<string, unknown>;
}

/** The structogen.json project file (design §9). */
export interface ProjectConfig {
  /** Picomatch globs or file paths, relative to the project file. */
  schemas: string[];
  exclude?: string[];
  /** Default "generated". */
  outputDir?: string;
  /** Project template layers; default ["templates"]. */
  templateDirs?: string[];
  /** Liquid template rendered into the `header` context variable. */
  header?: string;
  /** Module specifiers of plugins; disables automatic discovery when present. */
  plugins?: string[];
  targets: Record<string, TargetConfig>;
}

/** A generate/preview request (CLI flags, IPC payload). */
export interface GenerateRequest {
  /** Path of structogen.json. When absent, `schemas` and `targets` are required. */
  projectFile?: string;
  /** Schema files or globs; overrides the project's `schemas`. */
  schemas?: string[];
  /** Overrides the project's `outputDir`. */
  outputDir?: string;
  /** Target names to run; default all. Without a project file these are template set names. */
  targets?: string[];
  /** Render but do not write. */
  dryRun?: boolean;
  /** Compare with files on disk; report stale files; do not write. */
  check?: boolean;
}

export interface GenerateResult {
  success: boolean;
  /** Paths written (or that would be written), relative to the base dir. */
  outputFiles: string[];
  /** Rendered files (always set for dry-run/preview). */
  files?: GeneratedFile[];
  /** Check mode: paths whose content differs from disk or is missing. */
  staleFiles?: string[];
  diagnostics: Diagnostic[];
  /** Human-readable error lines (errors from diagnostics, formatted). */
  errors: string[];
}

/** @deprecated Use GenerateRequest. */
export type GenerateOptions = GenerateRequest;
