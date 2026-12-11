import { fileURLToPath } from "node:url";
import type { StructogenPlugin } from "@xpleria/structogen-core";

/** Built-in plugin: registers the `typescript` template set that ships in `templates/typescript`. */
export const plugin: StructogenPlugin = {
  name: "@xpleria/structogen-generator-typescript",
  templateSets: [
    { name: "typescript", dir: fileURLToPath(new URL("../templates/typescript", import.meta.url)) },
  ],
};

export default plugin;
