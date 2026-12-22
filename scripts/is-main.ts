import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * This function tells if a module is the program that Node started, and not a module that another file imported.
 * It compares the real paths, thus a link does not hide the match.
 */
export const isMain = (metaUrl: string, argv: readonly string[] = process.argv): boolean => {
  const started = argv[1];
  if (started === undefined) return false;
  try {
    return realpathSync(started) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
};
