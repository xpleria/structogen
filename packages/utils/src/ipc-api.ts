// The preload bridge types live in @xpleria/structogen-common (browser-safe); re-exported here
// for the Electron side.
export type {
  FileFilter,
  OpenDialogOptions,
  SaveDialogOptions,
  AppInfo,
  StructogenApi,
  ProjectInfo,
  TargetSummary,
  TemplateSetSummary,
  TemplateSetDetails,
  TemplateLayerKind,
  EjectResult,
  PluginSummary,
} from "@xpleria/structogen-common";
export { IPC_CHANNELS } from "@xpleria/structogen-common";

export type { SupportedLanguage, GenerateOptions, GenerateRequest, GenerateResult } from "@xpleria/structogen-common";

import type { StructogenApi } from "@xpleria/structogen-common";

declare global {
  interface Window {
    structogen: StructogenApi;
  }
}
