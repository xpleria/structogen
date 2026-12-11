import { fileURLToPath } from "node:url";
import type { StructogenPlugin } from "@xpleria/structogen-core";

/** Built-in plugin providing the `java` template set. */
export const plugin: StructogenPlugin = {
  name: "@xpleria/structogen-generator-java",
  templateSets: [
    { name: "java", dir: fileURLToPath(new URL("../templates/java", import.meta.url)) },
  ],
};

export default plugin;
