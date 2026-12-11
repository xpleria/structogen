import type { StructogenPlugin } from "@xpleria/structogen-core";

/**
 * Built-in plugin for the javascript template set. Template sets are added by the
 * template-set work; until then the plugin registers none.
 */
export const plugin: StructogenPlugin = {
  name: "@xpleria/structogen-generator-javascript",
};

export default plugin;
