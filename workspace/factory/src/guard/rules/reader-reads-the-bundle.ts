// factory-reader: Read, Grep and Glob only inside <transient>/readback/. The reader must never
// see the person's wording, and nothing but this rule and its tool list keeps it from goals.md.
//
// Exact for the input Claude Code reports: the path must lie inside the folder as written, with
// links resolved, and as the kernel walks it. A link out of the folder is refused.
import { pathForms, everyInside } from "../path-forms.ts";
import { allow, deny } from "../rulings.ts";
import { readRoot } from "../tool-paths.ts";
import type { Rule } from "../types.ts";

export const readerReadsTheBundle: Rule = {
  id: "reader-reads-the-bundle",
  about: "factory-reader: Read, Grep and Glob are allowed inside <transient>/readback/ and denied everywhere else",
  decide: (request, world) => {
    if (request.role !== "factory-reader" || request.kind !== "read") return null;
    const root = readRoot(request);
    if (root !== null && everyInside(root, pathForms("/", world.readback))) return allow("The reader reads its bundle.");
    return deny(`Read only the bundle under \`${world.readback}/\`, by its full path. Open no other file: one look at the person's wording ends your use as a reader.`);
  },
};
