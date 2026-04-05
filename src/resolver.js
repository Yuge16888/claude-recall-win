import { existsSync } from "node:fs";

/**
 * Resolve an encoded Claude Code project directory name back to a real filesystem path.
 *
 * Claude Code encodes project paths by replacing `/` with `-`:
 *   /Users/fuxianda/VMWokrSpace/e2b-infra  →  -Users-fuxianda-VMWokrSpace-e2b-infra
 *
 * The challenge is that directory names themselves may contain hyphens,
 * so we use a greedy algorithm: try the longest possible segment first,
 * check if it exists on disk, and fall back to shorter segments.
 */
export function resolvePath(encoded) {
  // Strip leading dash
  if (encoded.startsWith("-")) {
    encoded = encoded.slice(1);
  }

  // Windows drive letter handling: D-... means D:/...
  const isWindows = process.platform === 'win32';
  let drivePrefix = '';
  if (isWindows && encoded.length >= 2 && encoded[1] === '-') {
    drivePrefix = encoded[0] + ':/';
    encoded = encoded.slice(2); // Remove "D-"
  }

  const parts = encoded.split("-");
  let current = drivePrefix || "/";
  let i = 0;

  while (i < parts.length) {
    let found = false;
    const remaining = parts.length - i;

    // Greedy: try longest candidate first
    for (let tryLen = remaining; tryLen >= 1; tryLen--) {
      const candidate = parts.slice(i, i + tryLen).join("-");
      const testPath = current + candidate;

      if (existsSync(testPath)) {
        current = testPath + "/";
        i += tryLen;
        found = true;
        break;
      }
    }

    if (!found) {
      // No match — use single segment as path component
      current += parts[i] + "/";
      i++;
    }
  }

  // Remove trailing slash
  return current.replace(/\/+$/, "");
}
