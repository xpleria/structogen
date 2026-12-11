import { fileURLToPath } from "node:url";
import type { StructogenPlugin } from "@xpleria/structogen-core";

/** Built-in plugin: registers the `javascript` template set that ships in `templates/javascript`. */
export const plugin: StructogenPlugin = {
  name: "@xpleria/structogen-generator-javascript",
  templateSets: [
    { name: "javascript", dir: fileURLToPath(new URL("../templates/javascript", import.meta.url)) },
  ],
};

export default plugin;
