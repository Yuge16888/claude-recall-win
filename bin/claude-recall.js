#!/usr/bin/env node

import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));
import { scanSessions } from "../src/scanner.js";
import { formatTable, formatJSON, formatFzf } from "../src/formatter.js";

// Parse CLI arguments
const args = process.argv.slice(2);
const flags = {
  list: false,
  json: false,
  fzfLines: false, // internal: output fzf-formatted lines for reload
  limit: 0,
  project: null,
  session: null,
  help: false,
  keyword: [],
};

for (let i = 0; i < args.length; i++) {
  switch (args[i]) {
    case "--list":
    case "-l":
      flags.list = true;
      break;
    case "--json":
    case "-j":
      flags.json = true;
      break;
    case "--fzf-lines":
      flags.fzfLines = true;
      break;
    case "--limit":
    case "-n":
      flags.limit = parseInt(args[++i], 10) || 50;
      break;
    case "--project":
    case "-p":
      flags.project = args[++i];
      break;
    case "--session":
    case "-s":
      flags.session = args[++i];
      break;
    case "--version":
    case "-v":
    case "-V":
      console.log(pkg.version);
      process.exit(0);
    case "--help":
    case "-h":
      flags.help = true;
      break;
    default:
      if (!args[i].startsWith("-")) {
        flags.keyword.push(args[i]);
      }
      break;
  }
}

if (flags.help) {
  console.log(`claude-recall - Search and resume Claude Code sessions

Usage:
  claude-recall [keyword]          Interactive search with fzf
  claude-recall -s <id>            Resume session by ID (exact or prefix match)
  claude-recall -l [keyword]       List sessions (no interaction)
  claude-recall -j [keyword]       Output as JSON
  claude-recall -p <project>       Filter by project name
  claude-recall -n <number>        Limit results (default: all)

Options:
  -s, --session    Find session by ID (exact or prefix match)
  -l, --list       List mode (no fzf)
  -j, --json       JSON output
  -p, --project    Filter by project name
  -n, --limit      Max number of sessions to scan
  -v, --version    Show version
  -h, --help       Show this help

Examples:
  claude-recall                    Browse all recent sessions
  claude-recall e2b                Search sessions mentioning "e2b"
  claude-recall -s abc123          Resume session starting with "abc123"
  claude-recall -l claudia         List sessions about "claudia"
  claude-recall -j --limit 10     Export 10 most recent sessions as JSON`);
  process.exit(0);
}

const keyword = flags.keyword.join(" ") || undefined;

// Scan sessions
const sessions = await scanSessions({
  keyword: flags.session ? undefined : keyword,
  project: flags.project,
  limit: flags.session ? 0 : flags.limit,
});

// Session ID matching mode
if (flags.session) {
  const sid = flags.session.toLowerCase();
  // Exact match first, then prefix match
  let matches = sessions.filter((s) => s.sessionId.toLowerCase() === sid);
  if (matches.length === 0) {
    matches = sessions.filter((s) => s.sessionId.toLowerCase().startsWith(sid));
  }

  if (matches.length === 0) {
    console.error(`No session matching ID "${flags.session}"`);
    process.exit(1);
  }

  if (matches.length === 1) {
    const s = matches[0];
    console.error(`\x1b[36mSession:\x1b[0m ${s.sessionId}`);
    console.error(`\x1b[36mWorkDir:\x1b[0m ${s.workDir}`);
    console.error(`\x1b[36mTime:   \x1b[0m ${formatTimeShort(s.modifiedAt)}`);
    if (s.summary) console.error(`\x1b[36mSummary:\x1b[0m ${s.summary.slice(0, 100)}`);
    console.error("");
    await resumeSession(s);
    process.exit(0);
  }

  // Multiple prefix matches — show them for disambiguation
  console.error(`Multiple sessions match "${flags.session}":\n`);
  matches.slice(0, 20).forEach((s, i) => {
    const time = formatTimeShort(s.modifiedAt);
    const dir = s.workDir.length > 40 ? "..." + s.workDir.slice(-37) : s.workDir;
    console.error(`  \x1b[33m${String(i + 1).padStart(3)}\x1b[0m  ${s.sessionId.slice(0, 12)}...  ${time}  ${dir}`);
  });
  console.error(`\nProvide a longer ID prefix to narrow the match.`);
  process.exit(1);
}

if (sessions.length === 0) {
  console.error(keyword ? `No sessions matching "${keyword}"` : "No sessions found");
  process.exit(1);
}

// JSON mode
if (flags.json) {
  console.log(formatJSON(sessions));
  process.exit(0);
}

// Internal: output fzf-formatted lines (used by fzf reload)
if (flags.fzfLines) {
  console.log(buildFzfLines(sessions, keyword));
  process.exit(0);
}

// List mode
if (flags.list) {
  console.log(formatTable(sessions));
  process.exit(0);
}

// Interactive mode: try fzf, fallback to built-in selector
const selected = await selectSession(sessions, keyword);
if (!selected) process.exit(0);

// Resume the session
await resumeSession(selected);

// ---

async function resumeSession(selected) {
  const isTTY = process.stdout.isTTY;

  // Fix Windows path: convert /D//Claude/code to D:\Claude\code
  let directory = selected.workDir;
  if (process.platform === 'win32' && directory.startsWith('/')) {
    directory = directory.replace(/^\/([A-Za-z])\/+/, '$1:\\').replace(/\//g, '\\');
  }

  if (!existsSync(directory)) {
    console.error(`\x1b[33m⚠️  Directory does not exist: ${selected.workDir}\x1b[0m`);
    if (isTTY) {
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      const answer = await new Promise((resolve) => {
        rl.question("Still try to resume? (y/N) ", resolve);
      });
      rl.close();
      if (answer.toLowerCase() !== "y") process.exit(0);
    } else {
      process.exit(1);
    }
  }

  if (isTTY) {
    // Direct resume: cd + spawn claude
    process.chdir(directory);
    const isWindows = process.platform === 'win32';
    // On Windows, use cmd.exe to run claude.cmd properly
    const child = isWindows
      ? spawn('cmd.exe', ['/c', 'claude', '--resume', selected.sessionId], {
          stdio: 'inherit',
          cwd: directory,
        })
      : spawn('claude', ['--resume', selected.sessionId], {
          stdio: 'inherit',
          cwd: directory,
        });
    child.on('close', (code) => process.exit(code || 0));
  } else {
    // Pipe mode: output command for shell wrapper
    console.log(`cd "${directory}" && claude --resume "${selected.sessionId}"`);
  }
}

async function selectSession(sessions, initialQuery) {
  if (hasFzf()) {
    return selectWithFzf(sessions, initialQuery);
  }
  return selectWithBuiltin(sessions);
}

function hasFzf() {
  try {
    execFileSync("which", ["fzf"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function buildFzfLines(sessions, kw) {
  return sessions
    .map((s) => {
      const data = Buffer.from(
        JSON.stringify({
          sessionId: s.sessionId,
          workDir: s.workDir,
          modifiedAt: formatTimeShort(s.modifiedAt),
          gitBranch: s.gitBranch || "",
          messageCount: s.messageCount || 0,
          summary: s.summary || "",
          filePath: s.filePath || "",
        })
      ).toString("base64");

      const time = formatTimeShort(s.modifiedAt);
      const dir = s.workDir.length > 42 ? "..." + s.workDir.slice(-39) : s.workDir;
      const summary = (s.summary || "").slice(0, 80);
      const searchHint = s.deepMatch && kw ? kw : "";
      return `${s.sessionId}│${data}│${searchHint}│${time} │ ${dir.padEnd(42)} │ ${summary}`;
    })
    .join("\n");
}

function selectWithFzf(sessions, initialQuery) {
  const previewScript = join(__dirname, "preview.js");
  const selfScript = join(__dirname, "claude-recall.js");

  const input = buildFzfLines(sessions, initialQuery);

  return new Promise((resolve) => {
    const reloadCmd = `node ${selfScript} --fzf-lines {q}`;
    const fzfArgs = [
      "--height=90%",
      "--border",
      "--header=  Time             │ Directory                                    │ Summary",
      "--no-sort",
      "--ansi",
      "--disabled",
      "--delimiter=│",
      "--with-nth=4..",
      `--preview=node ${previewScript} {2}`,
      "--preview-window=right:50%:wrap",
      `--bind=change:reload:${reloadCmd}`,
    ];
    if (initialQuery) {
      fzfArgs.push(`--query=${initialQuery}`);
    }

    const fzf = spawn("fzf", fzfArgs, {
      stdio: ["pipe", "pipe", "inherit"],
    });

    let output = "";
    fzf.stdout.on("data", (d) => (output += d.toString()));

    fzf.on("close", (code) => {
      if (code !== 0 || !output.trim()) {
        resolve(null);
        return;
      }
      const parts = output.trim().split("│");
      // Try to recover session from base64 data (works even after reload)
      try {
        const data = JSON.parse(Buffer.from(parts[1], "base64").toString());
        resolve({
          sessionId: data.sessionId,
          workDir: data.workDir,
          filePath: data.filePath,
          summary: data.summary,
        });
      } catch {
        resolve(null);
      }
    });

    fzf.stdin.write(input);
    fzf.stdin.end();
  });
}

async function selectWithBuiltin(sessions) {
  const rl = createInterface({ input: process.stdin, output: process.stderr });

  console.error("\nSelect a session:\n");
  const displayed = sessions.slice(0, 20);
  displayed.forEach((s, i) => {
    const time = formatTimeShort(s.modifiedAt);
    const sid = s.sessionId.slice(0, 10);
    const dir = s.workDir.length > 35 ? "..." + s.workDir.slice(-32) : s.workDir;
    const summary = (s.summary || "").slice(0, 50);
    console.error(`  \x1b[33m${String(i + 1).padStart(3)}\x1b[0m  ${time}  \x1b[32m${sid}\x1b[0m  \x1b[36m${dir.padEnd(35)}\x1b[0m  ${summary}`);
  });

  if (sessions.length > 20) {
    console.error(`\n  ... and ${sessions.length - 20} more (use fzf for full list)`);
  }

  const answer = await new Promise((resolve) => {
    rl.question("\nEnter number (or q to quit): ", resolve);
  });
  rl.close();

  if (answer === "q" || answer === "") return null;
  const idx = parseInt(answer, 10) - 1;
  return displayed[idx] || null;
}

function formatTimeShort(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${h}:${min}`;
}
