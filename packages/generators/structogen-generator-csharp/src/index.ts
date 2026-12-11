import { fileURLToPath } from "node:url";
import type { StructogenPlugin } from "@xpleria/structogen-core";

/** Built-in plugin: registers the `csharp` template set that ships in `templates/csharp`. */
export const plugin: StructogenPlugin = {
  name: "@xpleria/structogen-generator-csharp",
  templateSets: [
    { name: "csharp", dir: fileURLToPath(new URL("../templates/csharp", import.meta.url)) },
  ],
};

export default plugin;
