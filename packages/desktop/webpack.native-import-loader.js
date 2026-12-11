/**
 * Webpack loader for @xpleria/structogen-core's plugin loader (dist/plugins/node-loader.js).
 *
 * It loads user/project plugins with a runtime `import(pathToFileURL(resolved).href)`. Webpack
 * would otherwise try to bundle that expression (and fail at runtime); `webpackIgnore: true`
 * keeps it a native dynamic import, which Electron's main process supports.
 */
module.exports = function keepNativeDynamicImport(source) {
  return String(source).replace(/\/\*\s*@vite-ignore\s*\*\//g, '/* webpackIgnore: true */ /* @vite-ignore */');
};
