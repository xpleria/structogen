import fs from 'node:fs';
import path from 'node:path';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { WebpackPlugin } from '@electron-forge/plugin-webpack';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

import { mainConfig } from './webpack.main.config';
import { rendererConfig } from './webpack.renderer.config';

function getPlatformIcon(): string {
  if (process.platform === 'darwin') {
    return '../../build/icons/structogen-mac.icns';
  }

  if (process.platform === 'win32') {
    return '../../build/icons/structogen-win-rcedit.ico';
  }

  return '../../build/icons/structogen-lin.png';
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    icon: getPlatformIcon(),
    extraResource: [
      './src/renderer',
      // Built-in template sets (staged by the prePackage hook): resources/templates/<set>/
      './.staging/templates',
    ],
  },
  hooks: {
    // The generators are bundled by webpack, so their template folders must ship as plain
    // resources. Flatten packages/generators/*/templates/<set> into .staging/templates/<set>.
    prePackage: async () => {
      const generatorsDir = path.resolve(__dirname, '..', 'generators');
      const staging = path.resolve(__dirname, '.staging', 'templates');
      fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging, { recursive: true });
      for (const gen of fs.readdirSync(generatorsDir)) {
        const templates = path.join(generatorsDir, gen, 'templates');
        if (!fs.existsSync(templates)) continue;
        for (const set of fs.readdirSync(templates)) {
          fs.cpSync(path.join(templates, set), path.join(staging, set), { recursive: true });
        }
      }
    },
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({
      setupIcon: '../../build/icons/structogen-win-rcedit.ico',
    }),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({
      options: {
        icon: '../../build/icons/structogen-lin.png',
      },
    }),
    new MakerDeb({
      options: {
        icon: '../../build/icons/structogen-lin.png',
      },
    }),
  ],
  plugins: [
    new AutoUnpackNativesPlugin({}),
    new WebpackPlugin({
      mainConfig,
      renderer: {
        config: rendererConfig,
        entryPoints: [
          {
            name: 'main_window',
            js: './src/renderer.ts',
            preload: {
              js: './electron/preload.ts',
            },
            // No html or js entry — Angular provides the HTML
          },
        ],
      },
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
