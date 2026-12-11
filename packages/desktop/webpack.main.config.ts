import path from 'node:path';
import type { Configuration } from 'webpack';

import { rules } from './webpack.rules';
import { plugins } from './webpack.plugins';

export const mainConfig: Configuration = {
  /**
   * This is the main entry point for your application, it's the first file
   * that runs in the main process.
   */
  entry: './electron/main.ts',
  // Put your normal webpack config below here
  module: {
    // Generators locate their templates via `new URL('../templates/x', import.meta.url)`; do not
    // let webpack treat that as an asset to bundle. The templates ship as app resources instead
    // (see forge.config.ts) and main.ts rewrites the set directories.
    parser: { javascript: { url: false } },
    rules: [
      {
        // Keep core's plugin loader a real runtime `import()` (user plugins live outside the bundle).
        test: /[\\/]core[\\/]dist[\\/]plugins[\\/]node-loader\.js$/,
        enforce: 'pre',
        use: path.resolve(__dirname, 'webpack.native-import-loader.js'),
      },
      ...rules,
    ],
  },
  plugins,
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css', '.json'],
  },
};
