import type {
  Diagnostic,
  GeneratedFile,
  GenerateRequest,
  GenerateResult,
  PluginSummary,
  ProjectInfo,
  SchemaModel,
  TargetSummary,
  TemplateSetDetails,
  TemplateSetSummary,
  TypeDefinition,
} from "@xpleria/structogen-common";
import type { FileSystem } from "@xpleria/structogen-utils";
import {
  buildRenderContext,
  buildTypeViews,
  type RenderContext,
  type TypeView,
} from "../context/index.js";
import {
  isAbsolutePath,
  loadProject,
  normalizePath,
  relativePath,
  resolveSchemaFiles,
  resolvePath,
  toPosix,
  type LoadedProject,
} from "../project/index.js";
import type {
  PluginLogger,
  RegisteredPlugin,
  StructogenPlugin,
} from "../plugins/plugin-interface.js";
import { JsonSchemaParser } from "../schema/index.js";
import {
  ejectTemplateSet,
  finalizeOutput,
  TemplateRenderError,
  TemplateRenderer,
  TemplateSetError,
  TemplateSetResolver,
  type OutputSpec,
  type ResolvedTemplateSet,
  type TemplateLayer,
} from "../templates/index.js";
import { dedupeDiagnostics, formatDiagnostic, hasErrors } from "./diagnostics.js";
import { findStaleFiles, writeGeneratedFiles } from "./file-writer.js";
import { STRUCTOGEN_VERSION, type StructogenEngineOptions } from "./structogen-engine-options.js";

interface TargetPlan {
  name: string;
  templateSet: string;
  /** Absolute output dir ('/'-separated). */
  outputDirAbs: string;
  options: Record<string, unknown>;
}

interface Plan {
  project?: LoadedProject;
  /** Directory all result paths are relative to: the project dir, else baseDir. */
  root: string;
  outputRoot: string;
  schemaFiles: string[];
  targets: TargetPlan[];
  header: string | undefined;
}

type Mode = "generate" | "preview";

const noop = (): void => undefined;

export class StructogenEngine {
  private readonly fs: FileSystem;
  private readonly baseDir: string;
  private readonly plugins: RegisteredPlugin[];
  private readonly userTemplateDir: string | undefined;
  private readonly logger: PluginLogger;
  private readonly version: string;
  private initialized: Promise<Diagnostic[]> | undefined;

  constructor(options: StructogenEngineOptions) {
    this.fs = options.fileSystem;
    this.baseDir = resolvePath(options.baseDir);
    this.plugins = (options.plugins ?? []).map((p) =>
      "plugin" in p && "origin" in p ? (p as RegisteredPlugin) : { plugin: p as StructogenPlugin, origin: "builtin" },
    );
    this.userTemplateDir = options.userTemplateDir
      ? resolvePath(this.baseDir, options.userTemplateDir)
      : undefined;
    this.logger = {
      info: options.logger?.info?.bind(options.logger) ?? noop,
      warn: options.logger?.warn?.bind(options.logger) ?? noop,
      error: options.logger?.error?.bind(options.logger) ?? noop,
    };
    this.version = options.version ?? STRUCTOGEN_VERSION;
  }

  // ---------------------------------------------------------------- plugins

  /** Plugin data in registration order, shaped like PluginSummary. */
  listPlugins(): PluginSummary[] {
    return this.plugins.map(({ plugin, origin }) => ({
      name: plugin.name,
      origin,
      templateSets: (plugin.templateSets ?? []).map((s) => s.name),
    }));
  }

  private initializePlugins(): Promise<Diagnostic[]> {
    this.initialized ??= (async () => {
      const diagnostics: Diagnostic[] = [];
      for (const { plugin } of this.plugins) {
        if (!plugin.initialize) continue;
        try {
          await plugin.initialize({ logger: this.logger, version: this.version });
        } catch (e) {
          diagnostics.push({
            severity: "warning",
            code: "SG5003",
            message: `Plugin '${plugin.name}' failed to initialize: ${e instanceof Error ? e.message : String(e)}`,
            source: plugin.name,
          });
        }
      }
      return diagnostics;
    })();
    return this.initialized;
  }

  // ---------------------------------------------------------------- project

  async loadProject(projectFile: string): Promise<LoadedProject> {
    return loadProject(this.fs, resolvePath(this.baseDir, projectFile));
  }

  /** Everything the desktop shows about a project (maps 1:1 onto ProjectInfo). */
  async getProjectInfo(projectFile: string): Promise<ProjectInfo> {
    const project = await this.loadProject(projectFile);
    const { config, projectDir } = project;
    const outputRoot = resolvePath(projectDir, config.outputDir ?? "generated");
    const resolved = await resolveSchemaFiles(this.fs, projectDir, config.schemas, config.exclude, {
      outputDir: outputRoot,
    });
    const targets: TargetSummary[] = Object.entries(config.targets).map(([name, t]) => ({
      name,
      templateSet: t.templateSet ?? name,
      outputDir: t.outputDir ? resolvePath(projectDir, t.outputDir) : resolvePath(outputRoot, name),
      options: t.options ?? {},
    }));
    return {
      projectFile: project.projectFile,
      projectDir,
      config,
      schemaFiles: resolved.files,
      targets,
      templateDirs: (config.templateDirs ?? ["templates"]).map((d) => resolvePath(projectDir, d)),
      diagnostics: dedupeDiagnostics([...project.diagnostics, ...resolved.diagnostics]),
    };
  }

  // ---------------------------------------------------------- template sets

  private layers(project?: LoadedProject): TemplateLayer[] {
    const layers: TemplateLayer[] = [];
    if (project) {
      for (const dir of project.config.templateDirs ?? ["templates"])
        layers.push({ kind: "project", root: resolvePath(project.projectDir, dir) });
    }
    if (this.userTemplateDir) layers.push({ kind: "user", root: this.userTemplateDir });
    layers.push({ kind: "plugin", sets: this.plugins.flatMap((p) => p.plugin.templateSets ?? []) });
    return layers;
  }

  private resolver(project?: LoadedProject): TemplateSetResolver {
    // Earlier plugins win, so apply later ones first.
    const filters: Record<string, (...args: any[]) => unknown> = {};
    for (const { plugin } of [...this.plugins].reverse()) Object.assign(filters, plugin.filters);
    return new TemplateSetResolver(this.fs, this.layers(project), { filters });
  }

  private async optionalProject(projectFile?: string): Promise<LoadedProject | undefined> {
    return projectFile ? this.loadProject(projectFile) : undefined;
  }

  async listTemplateSets(projectFile?: string): Promise<TemplateSetSummary[]> {
    const project = await this.optionalProject(projectFile);
    const resolver = this.resolver(project);
    const out: TemplateSetSummary[] = [];
    for (const { name, layers } of await resolver.list()) {
      const summary: TemplateSetSummary = { name, layers };
      try {
        const set = await resolver.resolve(name);
        if (set.manifest.displayName) summary.displayName = set.manifest.displayName;
      } catch {
        /* broken sets stay listed; getTemplateSet reports why */
      }
      out.push(summary);
    }
    return out;
  }

  async getTemplateSet(name: string, projectFile?: string): Promise<TemplateSetDetails> {
    const project = await this.optionalProject(projectFile);
    await this.initializePlugins();
    try {
      const set = await this.resolver(project).resolve(name);
      return {
        name,
        manifest: JSON.parse(JSON.stringify(set.manifest)) as Record<string, unknown>,
        templates: { ...set.templates },
        origins: { ...set.origins },
        diagnostics: dedupeDiagnostics([...(project?.diagnostics ?? []), ...set.diagnostics]),
      };
    } catch (e) {
      if (!(e instanceof TemplateSetError)) throw e;
      return {
        name,
        manifest: {},
        templates: {},
        origins: {},
        diagnostics: dedupeDiagnostics([...(project?.diagnostics ?? []), ...e.diagnostics]),
      };
    }
  }

  /**
   * Copies the merged set (or only `files`) into `<destRoot>/<set>/`. Existing files are
   * skipped unless `force`. Throws TemplateSetError when the set cannot be resolved or a
   * named file does not exist.
   */
  async ejectTemplates(
    set: string,
    destRoot: string,
    files?: string[],
    force?: boolean,
    projectFile?: string,
  ): Promise<{ written: string[]; skipped: string[] }> {
    const project = await this.optionalProject(projectFile);
    return ejectTemplateSet(this.fs, this.resolver(project), set, resolvePath(this.baseDir, destRoot), {
      files,
      force,
    });
  }

  // ------------------------------------------------------------ run planning

  private async plan(
    request: GenerateRequest,
    diagnostics: Diagnostic[],
    needTargets: boolean,
  ): Promise<Plan | undefined> {
    const project = request.projectFile ? await this.loadProject(request.projectFile) : undefined;
    if (project) diagnostics.push(...project.diagnostics);
    const config = project?.config;
    const root = project?.projectDir ?? this.baseDir;
    const outputRoot = request.outputDir
      ? resolvePath(this.baseDir, request.outputDir)
      : resolvePath(root, config?.outputDir ?? "generated");

    const fromRequest = (request.schemas?.length ?? 0) > 0;
    let globs: string[];
    let globRoot: string;
    let exclude: string[] = [];
    if (fromRequest) {
      globs = request.schemas!;
      globRoot = this.baseDir;
    } else if (config) {
      globs = config.schemas;
      globRoot = root;
      exclude = config.exclude ?? [];
    } else {
      diagnostics.push({ severity: "error", code: "SG4005", message: "No project file and no schema files given" });
      return undefined;
    }
    const schemas = await resolveSchemaFiles(this.fs, globRoot, globs, exclude, { outputDir: outputRoot });
    diagnostics.push(...schemas.diagnostics);

    const targets: TargetPlan[] = [];
    if (needTargets) {
      const requested = [...new Set(request.targets ?? [])];
      if (config) {
        const names = requested.length > 0 ? requested : Object.keys(config.targets);
        for (const name of names) {
          const t = config.targets[name];
          if (!t) {
            diagnostics.push({
              severity: "error",
              code: "SG4004",
              message: `Unknown target '${name}' (project defines: ${Object.keys(config.targets).join(", ") || "none"})`,
              source: project?.projectFile,
              pointer: `/targets/${name}`,
            });
            continue;
          }
          targets.push({
            name,
            templateSet: t.templateSet ?? name,
            outputDirAbs: t.outputDir ? resolvePath(root, t.outputDir) : resolvePath(outputRoot, name),
            options: t.options ?? {},
          });
        }
      } else {
        if (requested.length === 0)
          diagnostics.push({ severity: "error", code: "SG4005", message: "No project file and no targets (template set names) given" });
        for (const name of requested)
          targets.push({ name, templateSet: name, outputDirAbs: resolvePath(outputRoot, name), options: {} });
      }
    }
    return { project, root, outputRoot, schemaFiles: schemas.files, targets, header: config?.header };
  }

  private async parse(files: string[]): Promise<SchemaModel> {
    return new JsonSchemaParser({ fileSystem: this.fs }).parseFiles(files);
  }

  // --------------------------------------------------------------- operations

  /** Parses the schemas and returns project + schema diagnostics. */
  async validate(request: GenerateRequest): Promise<Diagnostic[]> {
    const diagnostics: Diagnostic[] = [];
    const plan = await this.plan(request, diagnostics, false);
    if (plan) diagnostics.push(...(await this.parse(plan.schemaFiles)).diagnostics);
    return dedupeDiagnostics(diagnostics);
  }

  generate(request: GenerateRequest, includeFiles = false): Promise<GenerateResult> {
    return this.run(request, "generate", includeFiles);
  }

  /** Same as generate, but nothing is written and `files` is always set. */
  preview(request: GenerateRequest): Promise<GenerateResult> {
    return this.run(request, "preview");
  }

  private async run(request: GenerateRequest, mode: Mode, includeFiles = false): Promise<GenerateResult> {
    const diagnostics: Diagnostic[] = [...(await this.initializePlugins())];
    const dry = mode === "preview" || request.dryRun === true;
    const check = request.check === true;
    const keepFiles = dry || check || includeFiles;
    const finish = (files: GeneratedFile[], stale?: string[]): GenerateResult => {
      const unique = dedupeDiagnostics(diagnostics);
      const errors = unique.filter((d) => d.severity === "error").map(formatDiagnostic);
      const result: GenerateResult = {
        success: errors.length === 0 && (stale?.length ?? 0) === 0,
        outputFiles: files.map((f) => f.path),
        diagnostics: unique,
        errors,
      };
      if (keepFiles) result.files = files;
      if (stale) result.staleFiles = stale;
      return result;
    };

    const plan = await this.plan(request, diagnostics, true);
    if (!plan) return finish([]);
    if (hasErrors(diagnostics)) return finish([]);

    const model = await this.parse(plan.schemaFiles);
    diagnostics.push(...model.diagnostics);
    if (hasErrors(diagnostics)) return finish([]);

    const files: GeneratedFile[] = [];
    const resolver = this.resolver(plan.project);
    const claimed = new Map<string, string>();
    for (const target of plan.targets) {
      let set: ResolvedTemplateSet;
      try {
        set = await resolver.resolve(target.templateSet);
      } catch (e) {
        if (e instanceof TemplateSetError) diagnostics.push(...e.diagnostics);
        else diagnostics.push(unexpected(e, target.templateSet));
        continue;
      }
      diagnostics.push(...set.diagnostics);
      await this.renderTarget({ plan, target, set, model, files, claimed, diagnostics });
    }

    if (hasErrors(diagnostics)) return finish(files, check ? await findStaleFiles(this.fs, plan.root, files) : undefined);
    if (check) return finish(files, await findStaleFiles(this.fs, plan.root, files));
    if (!dry) await writeGeneratedFiles(this.fs, plan.root, files);
    return finish(files);
  }

  private async renderTarget(args: {
    plan: Plan;
    target: TargetPlan;
    set: ResolvedTemplateSet;
    model: SchemaModel;
    files: GeneratedFile[];
    claimed: Map<string, string>;
    diagnostics: Diagnostic[];
  }): Promise<void> {
    const { plan, target, set, model, files, claimed, diagnostics } = args;
    const { manifest } = set;
    const renderer = new TemplateRenderer(set);
    const root = plan.root;
    const outputDirRel = relativePath(root, target.outputDirAbs);
    const relativeSource = (source: string): string => relativePath(root, resolvePath(root, source));
    const sourceKey = (source: string): string => resolvePath(root, source);

    const rootTypes = new Map<string, string>();
    for (const t of model.types) {
      const key = sourceKey(t.source);
      if (t.isRoot && !rootTypes.has(key)) rootTypes.set(key, t.name);
    }
    const viewCache = new Map<boolean, TypeView[]>();
    const viewsFor = (optionalAsNullable: boolean): TypeView[] => {
      let views = viewCache.get(optionalAsNullable);
      if (!views) {
        views = buildTypeViews(model.types, { manifest, optionalAsNullable, relativeSource, diagnostics });
        viewCache.set(optionalAsNullable, views);
      }
      return views;
    };

    const baseOptions = { ...manifest.options, ...target.options };
    const targetInfo = { name: target.name, outputDir: outputDirRel };
    const context = (
      options: Record<string, unknown>,
      schema: { source: string; rootType: string },
      type: TypeView | undefined,
      types: TypeView[],
      header: string,
    ): RenderContext =>
      buildRenderContext({ version: this.version, manifest, options, target: targetInfo, schema, type, types, header });

    // Project header, rendered once per target with the base context.
    let header = "";
    if (plan.header) {
      try {
        header = await renderer.renderString(
          plan.header,
          context(baseOptions, { source: "", rootType: "" }, undefined, viewsFor(baseOptions.optionalAsNullable === true), ""),
          "header",
        );
      } catch (e) {
        diagnostics.push(toDiagnostic(e, set.name, "header"));
      }
    }

    for (const output of manifest.outputs ?? []) {
      const options = { ...baseOptions, ...output.options };
      const views = viewsFor(options.optionalAsNullable === true);
      const items = scopeItems(output, views, model.types, plan.schemaFiles, rootTypes, sourceKey, relativeSource);
      for (const item of items) {
        const label = `${set.name}/${output.template}`;
        try {
          const ctx = context(options, { source: item.source, rootType: item.rootType }, item.type, item.types, header);
          if (output.when && !(await renderer.evaluateCondition(output.when, ctx))) continue;
          const rendered = await renderer.renderString(output.path, ctx, `${output.template} (path)`);
          const relPath = checkOutputPath(rendered);
          if (relPath === undefined) {
            diagnostics.push({
              severity: "error",
              code: "SG3003",
              message: `Output path '${rendered.trim()}' of ${label} is empty, absolute or escapes the output directory`,
              pointer: label,
            });
            continue;
          }
          const finalPath = outputDirRel ? `${outputDirRel}/${relPath}` : relPath;
          const owner = claimed.get(finalPath);
          if (owner !== undefined) {
            diagnostics.push({
              severity: "error",
              code: "SG3004",
              message: `Output path collision: '${finalPath}' is produced by ${owner} and by ${label}`,
              pointer: label,
            });
            continue;
          }
          const content = finalizeOutput(await renderer.renderTemplate(output.template, ctx), manifest.newline ?? "lf");
          claimed.set(finalPath, label);
          files.push({
            path: finalPath,
            content,
            target: target.name,
            templateSet: set.name,
            template: output.template,
          });
        } catch (e) {
          diagnostics.push(toDiagnostic(e, set.name, output.template));
        }
      }
    }
  }
}

interface ScopeItem {
  type?: TypeView;
  types: TypeView[];
  source: string;
  rootType: string;
}

function scopeItems(
  output: OutputSpec,
  views: TypeView[],
  defs: TypeDefinition[],
  schemaFiles: string[],
  rootTypes: Map<string, string>,
  sourceKey: (s: string) => string,
  relativeSource: (s: string) => string,
): ScopeItem[] {
  switch (output.for) {
    case "once":
      return [{ types: views, source: "", rootType: "" }];
    case "schema": {
      const items: ScopeItem[] = [];
      for (const file of schemaFiles) {
        const types = views.filter((_, i) => sourceKey(defs[i].source) === file);
        if (types.length === 0) continue;
        items.push({ types, source: relativeSource(file), rootType: rootTypes.get(file) ?? "" });
      }
      return items;
    }
    default: {
      const items: ScopeItem[] = [];
      views.forEach((view, i) => {
        if (output.for !== "type" && view.kind !== output.for) return;
        items.push({
          type: view,
          types: views,
          source: view.source,
          rootType: rootTypes.get(sourceKey(defs[i].source)) ?? "",
        });
      });
      return items;
    }
  }
}

/** Normalized relative '/' path, or undefined when empty, absolute or escaping the output dir. */
function checkOutputPath(rendered: string): string | undefined {
  const raw = toPosix(rendered.trim());
  if (!raw || isAbsolutePath(raw) || raw.startsWith("/") || /^[A-Za-z]:/.test(raw)) return undefined;
  const normalized = normalizePath(raw);
  if (normalized === "." || normalized === ".." || normalized.startsWith("../")) return undefined;
  return normalized;
}

function toDiagnostic(e: unknown, set: string, template: string): Diagnostic {
  if (e instanceof TemplateRenderError) return e.diagnostic;
  if (e instanceof TemplateSetError && e.diagnostics[0]) return e.diagnostics[0];
  return unexpected(e, `${set}/${template}`);
}

function unexpected(e: unknown, where: string): Diagnostic {
  return {
    severity: "error",
    code: "SG3001",
    message: `${where}: ${e instanceof Error ? e.message : String(e)}`,
    pointer: where,
  };
}
