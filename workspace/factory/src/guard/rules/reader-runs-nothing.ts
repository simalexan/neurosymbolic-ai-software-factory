// factory-reader: every Bash, Edit and Write is refused. A reader that can run or write could
// fetch the person's wording, or leave a note for the next reader.
import { deny } from "../rulings.ts";
import type { Rule } from "../types.ts";

export const readerRunsNothing: Rule = {
  id: "reader-runs-nothing",
  about: "factory-reader: every Bash, Edit and Write is denied",
  decide: (request) => {
    if (request.role !== "factory-reader" || request.kind === "read") return null;
    return deny("Run nothing and write nothing: a reader only reads its bundle. Give your reading as your answer.");
  },
};
