import { readdirSync, readFileSync, statSync, existsSync, openSync, readSync, closeSync } from "node:fs";
import { join, basename } from "node:path";
import { homedir } from "node:os";
import { resolvePath } from "./resolver.js";
import { extractSummary } from "./parser.js";

const CLAUDE_DIR = join(homedir(), ".claude", "projects");

/**
 * Scan all Claude Code sessions across all projects.
 * Uses sessions-index.json when available (fast path),
 * falls back to JSONL parsing for older projects.
 */
export async function scanSessions({ keyword, project, limit } = {}) {
  let projectDirs;
  try {
    projectDirs = readdirSync(CLAUDE_DIR, { withFileTypes: true }).filter(
      (d) => d.isDirectory()
    );
  } catch {
    return [];
  }

  const sessions = [];

  for (const dir of projectDirs) {
    const projectEncoded = dir.name;
    const projectPath = join(CLAUDE_DIR, projectEncoded);
    const indexFile = join(projectPath, "sessions-index.json");

    // Fast path: use sessions-index.json
    if (existsSync(indexFile)) {
      try {
        const index = JSON.parse(readFileSync(indexFile, "utf8"));
        for (const entry of index.entries || []) {
          const workDir = entry.projectPath || resolvePath(projectEncoded);

          if (project) {
            const pl = project.toLowerCase();
            if (
              !workDir.toLowerCase().includes(pl) &&
              !projectEncoded.toLowerCase().includes(pl)
            ) {
              continue;
            }
          }

          sessions.push({
            sessionId: entry.sessionId,
            projectEncoded,
            workDir,
            filePath: entry.fullPath,
            modifiedAt: new Date(entry.modified || entry.fileMtime),
            summary:
              [entry.firstPrompt, entry.summary].filter(Boolean).join(" — ") ||
              "",
            messageCount: entry.messageCount || 0,
            gitBranch: entry.gitBranch || "",
            fromIndex: true,
          });
        }
      } catch {
        // Fall through to JSONL scan
      }
    }

    // Scan JSONL files not covered by index
    const indexedIds = new Set(
      sessions
        .filter((s) => s.projectEncoded === projectEncoded && s.fromIndex)
        .map((s) => s.sessionId)
    );

    let files;
    try {
      files = readdirSync(projectPath)
        .filter((f) => f.endsWith(".jsonl"))
        .map((f) => join(projectPath, f));
    } catch {
      continue;
    }

    const workDir = resolvePath(projectEncoded);

    if (project) {
      const pl = project.toLowerCase();
      if (
        !projectEncoded.toLowerCase().includes(pl) &&
        !workDir.toLowerCase().includes(pl)
      ) {
        continue;
      }
    }

    for (const file of files) {
      try {
        const sessionId = basename(file, ".jsonl");
        if (indexedIds.has(sessionId)) continue;
        if (file.includes("/subagents/")) continue;

        const stat = statSync(file);

        // Try to read workDir from session file
        let sessionWorkDir = workDir;
        try {
          const fd = openSync(file, "r");
          const buf = Buffer.alloc(8192);
          const bytesRead = readSync(fd, buf, 0, buf.length, 0);
          closeSync(fd);

          const text = buf.toString("utf8", 0, bytesRead);
          for (const line of text.split("\n")) {
            try {
              const data = JSON.parse(line);
              if (data.cwd) {
                sessionWorkDir = data.cwd;
                break;
              }
            } catch {}
          }
        } catch {}

        sessions.push({
          sessionId,
          projectEncoded,
          workDir: sessionWorkDir,
          filePath: file,
          modifiedAt: stat.mtime,
          fromIndex: false,
        });
      } catch {
        // skip
      }
    }
  }

  // Sort by modification time, newest first
  sessions.sort((a, b) => b.modifiedAt - a.modifiedAt);

  // Extract summaries for sessions that don't have one (JSONL fallback)
  const needsSummary = sessions.filter((s) => !s.fromIndex);
  if (needsSummary.length > 0) {
    await Promise.all(
      needsSummary.map(async (s) => {
        s.summary = await extractSummary(s.filePath);
      })
    );
  }

  // Filter by keyword
  let result = sessions;
  if (keyword) {
    const kw = keyword.toLowerCase();
    result = sessions.filter(
      (s) =>
        (s.summary || "").toLowerCase().includes(kw) ||
        s.workDir.toLowerCase().includes(kw) ||
        s.projectEncoded.toLowerCase().includes(kw) ||
        s.sessionId.toLowerCase().includes(kw) ||
        (s.gitBranch || "").toLowerCase().includes(kw)
    );

    // Deep search: grep JSONL files for keyword matches not found in metadata
    const matchedIds = new Set(result.map((s) => s.sessionId));
    const unmatched = sessions.filter((s) => !matchedIds.has(s.sessionId));

    for (const s of unmatched) {
      try {
        // Read first 2MB for performance
        const fd = openSync(s.filePath, "r");
        const buf = Buffer.alloc(2 * 1024 * 1024);
        const bytesRead = readSync(fd, buf, 0, buf.length, 0);
        closeSync(fd);

        const text = buf.toString("utf8", 0, bytesRead);
        if (text.toLowerCase().includes(kw)) {
          s.deepMatch = true;
          s.summary = "[deep match] " + (s.summary || "");
          result.push(s);
        }
      } catch {
        // skip unreadable files
      }
    }

    // Re-sort after adding deep matches
    result.sort((a, b) => b.modifiedAt - a.modifiedAt);
  }

  if (limit) {
    result = result.slice(0, limit);
  }

  return result;
}
