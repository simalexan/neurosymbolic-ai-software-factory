// The strict readers of a component's three JSON files, in the one place other tools import them from.
// factory.json is frozen; wrong.json and model.json are written by writer agents and may be absent.

export type { Result } from "./result.ts";
export { MANIFEST_FILE, REQUIRED_FROZEN, parseManifest, readManifest } from "./factory-json.ts";
export { MODEL_FILE, parseModelFile, readModelFile } from "./model-file.ts";
export { WRONG_FILE, parseWrongVersions, readWrongVersions } from "./wrong-versions.ts";
