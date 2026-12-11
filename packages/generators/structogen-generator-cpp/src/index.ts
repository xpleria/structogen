import { fileURLToPath } from "node:url";
import type { StructogenPlugin } from "@xpleria/structogen-core";

/** Built-in plugin providing the `cpp` template set. */
export const plugin: StructogenPlugin = {
  name: "@xpleria/structogen-generator-cpp",
  templateSets: [
    { name: "cpp", dir: fileURLToPath(new URL("../templates/cpp", import.meta.url)) },
  ],
};

export default plugin;
