import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import squirrelStartup from 'electron-squirrel-startup';
import { IPC_CHANNELS as C } from '@xpleria/structogen-common';
import csharp from '@xpleria/structogen-generator-csharp';
import typescript from '@xpleria/structogen-generator-typescript';
import javascript from '@xpleria/structogen-generator-javascript';
import python from '@xpleria/structogen-generator-python';
import java from '@xpleria/structogen-generator-java';
import cpp from '@xpleria/structogen-generator-cpp';

import { builtinTemplateLocator, createEngineFactory, relocateBuiltins } from './engine-factory';
import { createHandlers, type HandlerMap } from './ipc-handlers';
import { NodeFileSystem } from './node-file-system';

declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

let mainWindow: BrowserWindow | null = null;

if (squirrelStartup) {
  app.quit();
}

function createHandlerMap(): HandlerMap {
  const nodeFs = new NodeFileSystem();
  const userRoot = path.join(os.homedir(), '.structogen');
  const paths = { userPluginDir: path.join(userRoot, 'plugins'), userTemplateDir: path.join(userRoot, 'templates') };
  // The generators are bundled by webpack, so their import.meta.url-based template paths are
  // meaningless here: point every built-in set at real folders instead.
  const builtins = relocateBuiltins(
    [csharp, typescript, javascript, python, java, cpp],
    builtinTemplateLocator({
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      generatorsDir: path.resolve(app.getAppPath(), '..', 'generators'),
    }),
  );
  const appVersion = app.getVersion();
  return createHandlers({
    engineFactory: createEngineFactory({ fs: nodeFs, builtins, ...paths, version: appVersion }),
    fs: nodeFs,
    dialogs: {
      async open(options) {
        const result = mainWindow
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options);
        return result.canceled ? null : result.filePaths;
      },
      async save(options) {
        const result = mainWindow
          ? await dialog.showSaveDialog(mainWindow, options)
          : await dialog.showSaveDialog(options);
        return result.canceled ? null : result.filePath;
      },
    },
    paths,
    appVersion,
  });
}

function createWindow(handlers: HandlerMap): void {
  mainWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
    },
  });

  if (process.env['NODE_ENV'] === 'development') {
    // Dev: load Angular dev server
    mainWindow.loadURL('http://localhost:4200');
    mainWindow.webContents.openDevTools();
  } else {
    const rendererPath = app.isPackaged
      ? path.join(process.resourcesPath, 'renderer', 'index.html')
      : path.join(__dirname, '..', 'src', 'renderer', 'index.html');

    mainWindow.loadFile(rendererPath);
  }

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send(C.windowMaximizeChanged, true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send(C.windowMaximizeChanged, false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (process.env['STRUCTOGEN_SMOKE'] === '1') {
    runSmoke(mainWindow, handlers);
  }
}

/**
 * Smoke hook (STRUCTOGEN_SMOKE=1): once the window finished (or failed) loading, call the real
 * templates:list and plugins:list handlers, write {rendererLoaded, templateSets, plugins, error?}
 * as JSON to STRUCTOGEN_SMOKE_OUT and quit. Used to verify the packaged app.
 */
function runSmoke(win: BrowserWindow, handlers: HandlerMap): void {
  let done = false;
  const finish = async (rendererLoaded: boolean, loadError?: string): Promise<void> => {
    if (done) return;
    done = true;
    const out: Record<string, unknown> = { rendererLoaded, packaged: app.isPackaged };
    if (loadError) out['loadError'] = loadError;
    try {
      out['templateSets'] = await handlers[C.listTemplateSets]();
      out['plugins'] = await handlers[C.listPlugins]();
    } catch (e) {
      out['error'] = e instanceof Error ? e.message : String(e);
    }
    const target = process.env['STRUCTOGEN_SMOKE_OUT'];
    if (target) await fs.writeFile(target, JSON.stringify(out, null, 2), 'utf8');
    app.quit();
  };
  win.webContents.once('did-finish-load', () => void finish(true));
  win.webContents.once('did-fail-load', (_e, code, desc) => void finish(false, `${code} ${desc}`));
  setTimeout(() => void finish(false, 'timeout'), 12000);
}

function registerIpcHandlers(handlers: HandlerMap): void {
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, ...args) => handler(...args));
  }

  ipcMain.on(C.windowMinimize, () => {
    mainWindow?.minimize();
  });

  ipcMain.on(C.windowToggleMaximize, () => {
    if (!mainWindow) {
      return;
    }

    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return;
    }

    mainWindow.maximize();
  });

  ipcMain.on(C.windowClose, () => {
    mainWindow?.close();
  });
}

app.whenReady().then(() => {
  const handlers = createHandlerMap();
  registerIpcHandlers(handlers);
  createWindow(handlers);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(handlers);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
