import type { Diagnostic, GeneratedFile } from "./types.js";
import type { GenerateRequest, GenerateResult, ProjectConfig } from "./generate-options.js";

/**
 * The preload bridge between the Angular renderer and the Electron main process
 * (`window.structogen`). Pure types: safe to import from the browser bundle.
 * The engine runs in the main process only (decision P-009).
 */

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface OpenDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: FileFilter[];
  properties?: Array<"openFile" | "openDirectory" | "multiSelections" | "createDirectory">;
}

export interface SaveDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: FileFilter[];
}

export type AppPlatform = "windows" | "mac" | "linux";

export interface AppInfo {
  version: string;
  platform: AppPlatform;
}

export type TemplateLayerKind = "project" | "user" | "plugin";

export interface TargetSummary {
  name: string;
  templateSet: string;
  /** Absolute output directory. */
  outputDir: string;
  options: Record<string, unknown>;
}

export interface ProjectInfo {
  /** Absolute path of structogen.json. */
  projectFile: string;
  /** Absolute project directory. */
  projectDir: string;
  config: ProjectConfig;
  /** Absolute paths of the schema files the globs match now. */
  schemaFiles: string[];
  targets: TargetSummary[];
  /** Absolute paths of the project template layers (first = where edits are saved). */
  templateDirs: string[];
  diagnostics: Diagnostic[];
}

export interface TemplateSetSummary {
  name: string;
  displayName?: string;
  /** Layers holding files of this set, highest first. */
  layers: TemplateLayerKind[];
}

export interface TemplateSetDetails {
  name: string;
  /** Fully merged manifest (as JSON). */
  manifest: Record<string, unknown>;
  /** Template name (no extension) -> source. */
  templates: Record<string, string>;
  /** Template name, plus 'template-set.json' -> the layer the effective file comes from. */
  origins: Record<string, TemplateLayerKind>;
  diagnostics: Diagnostic[];
}

export interface EjectResult {
  written: string[];
  skipped: string[];
}

export interface PluginSummary {
  name: string;
  /** 'builtin' | 'project' (explicit or node_modules) | 'user' (~/.structogen/plugins). */
  origin: "builtin" | "project" | "user";
  templateSets: string[];
}

export interface StructogenApi {
  // generic
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  send(channel: string, ...args: unknown[]): void;
  getAppInfo(): Promise<AppInfo>;

  // dialogs
  showOpenDialog(options: OpenDialogOptions): Promise<string[] | null>;
  showSaveDialog(options: SaveDialogOptions): Promise<string | null>;

  // files
  readFile(filePath: string): Promise<string>;
  writeFile(filePath: string, content: string): Promise<void>;
  pathExists(filePath: string): Promise<boolean>;
  readDir(dirPath: string): Promise<string[]>;

  // projects
  /** Writes a new structogen.json (+ an example schema when the folder has none). Returns the project. */
  createProject(projectDir: string, targets: string[]): Promise<ProjectInfo>;
  loadProject(projectFile: string): Promise<ProjectInfo>;
  saveProject(projectFile: string, config: ProjectConfig): Promise<ProjectInfo>;

  // engine
  /** Renders without writing; result.files holds every file. */
  preview(request: GenerateRequest): Promise<GenerateResult>;
  generate(request: GenerateRequest): Promise<GenerateResult>;
  validate(request: GenerateRequest): Promise<Diagnostic[]>;

  // templates
  listTemplateSets(projectFile?: string): Promise<TemplateSetSummary[]>;
  getTemplateSet(name: string, projectFile?: string): Promise<TemplateSetDetails>;
  /** Saves one template into the project's first template dir: <dir>/<set>/<template>.liquid. */
  saveProjectTemplate(projectFile: string, set: string, template: string, content: string): Promise<void>;
  /** Deletes the project-layer copy so the lower layer's file applies again. */
  revertProjectTemplate(projectFile: string, set: string, template: string): Promise<void>;
  ejectTemplates(projectFile: string, set: string, templates?: string[], force?: boolean): Promise<EjectResult>;
  listPlugins(projectFile?: string): Promise<PluginSummary[]>;

  // window
  minimizeWindow(): void;
  toggleMaximize(): void;
  closeWindow(): void;
  onMaximizeChange(callback: (isMaximized: boolean) => void): () => void;
}

/** IPC channel names; main.ts and preload.ts must use exactly these. */
export const IPC_CHANNELS = {
  appInfo: "app:getInfo",
  dialogOpen: "dialog:open",
  dialogSave: "dialog:save",
  readFile: "fs:readFile",
  writeFile: "fs:writeFile",
  pathExists: "fs:pathExists",
  readDir: "fs:readDir",
  isDirectory: "fs:isDirectory",
  createProject: "project:create",
  loadProject: "project:load",
  saveProject: "project:save",
  preview: "core:preview",
  generate: "core:generate",
  validate: "core:validate",
  listTemplateSets: "templates:list",
  getTemplateSet: "templates:get",
  saveProjectTemplate: "templates:saveProject",
  revertProjectTemplate: "templates:revertProject",
  ejectTemplates: "templates:eject",
  listPlugins: "plugins:list",
  windowMinimize: "window:minimize",
  windowToggleMaximize: "window:toggleMaximize",
  windowClose: "window:close",
  windowMaximizeChanged: "window:maximizeChanged",
} as const;

export type { GeneratedFile };
