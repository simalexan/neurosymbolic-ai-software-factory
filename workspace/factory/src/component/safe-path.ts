// A path the tooling is willing to hash, list or copy: relative, forward slashes, plain ASCII
// segments. No "..", no leading dot or dash, no space, no backslash. Every file a component may
// hold fits this form, and a line of frozen.sha256 with such a path needs no escaping for shasum.

const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const MAX_PATH_LENGTH = 200;

export function isSafeRelativePath(path: string): boolean {
  return path.length > 0 && path.length <= MAX_PATH_LENGTH && path.split("/").every((segment) => SEGMENT.test(segment));
}
