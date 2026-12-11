import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { IPC_CHANNELS as C, type StructogenApi } from '@xpleria/structogen-utils';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: StructogenApi = {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  send: (channel, ...args) => ipcRenderer.send(channel, ...args),
  getAppInfo: () => invoke(C.appInfo),

  showOpenDialog: (options) => invoke(C.dialogOpen, options),
  showSaveDialog: (options) => invoke(C.dialogSave, options),

  readFile: (filePath) => invoke(C.readFile, filePath),
  writeFile: (filePath, content) => invoke(C.writeFile, filePath, content),
  pathExists: (filePath) => invoke(C.pathExists, filePath),
  readDir: (dirPath) => invoke(C.readDir, dirPath),

  createProject: (projectDir, targets) => invoke(C.createProject, projectDir, targets),
  loadProject: (projectFile) => invoke(C.loadProject, projectFile),
  saveProject: (projectFile, config) => invoke(C.saveProject, projectFile, config),

  preview: (request) => invoke(C.preview, request),
  generate: (request) => invoke(C.generate, request),
  validate: (request) => invoke(C.validate, request),

  listTemplateSets: (projectFile) => invoke(C.listTemplateSets, projectFile),
  getTemplateSet: (name, projectFile) => invoke(C.getTemplateSet, name, projectFile),
  saveProjectTemplate: (projectFile, set, template, content) =>
    invoke(C.saveProjectTemplate, projectFile, set, template, content),
  revertProjectTemplate: (projectFile, set, template) =>
    invoke(C.revertProjectTemplate, projectFile, set, template),
  ejectTemplates: (projectFile, set, templates, force) =>
    invoke(C.ejectTemplates, projectFile, set, templates, force),
  listPlugins: (projectFile) => invoke(C.listPlugins, projectFile),

  minimizeWindow: () => ipcRenderer.send(C.windowMinimize),
  toggleMaximize: () => ipcRenderer.send(C.windowToggleMaximize),
  closeWindow: () => ipcRenderer.send(C.windowClose),
  onMaximizeChange: (callback) => {
    const handler = (_event: IpcRendererEvent, isMaximized: boolean) => callback(isMaximized);
    ipcRenderer.on(C.windowMaximizeChanged, handler);
    return () => {
      ipcRenderer.removeListener(C.windowMaximizeChanged, handler);
    };
  },
};

contextBridge.exposeInMainWorld('structogen', api);
