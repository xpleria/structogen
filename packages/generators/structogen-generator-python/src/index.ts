import { fileURLToPath } from "node:url";
import type { StructogenPlugin } from "@xpleria/structogen-core";

/** Built-in plugin providing the `python` template set. */
export const plugin: StructogenPlugin = {
  name: "@xpleria/structogen-generator-python",
  templateSets: [
    { name: "python", dir: fileURLToPath(new URL("../templates/python", import.meta.url)) },
  ],
};

export default plugin;
