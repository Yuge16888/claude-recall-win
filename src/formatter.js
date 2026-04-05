/**
 * Format session data for terminal or JSON output.
 */

const RESET = "\x1b[0m";
const DIM = "\x1b[2m";
const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";

function truncate(str, maxLen) {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + "...";
}

function formatTime(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${h}:${min}`;
}

/**
 * Format sessions as a colored terminal table.
 */
export function formatTable(sessions) {
  if (sessions.length === 0) return "No sessions found.";

  const lines = sessions.map((s) => {
    const time = formatTime(s.modifiedAt);
    const sid = truncate(s.sessionId, 12);
    const dir = truncate(s.workDir, 40);
    const summary = truncate(s.summary || "", 60);
    return `${DIM}${time}${RESET}  ${GREEN}${sid.padEnd(14)}${RESET}${CYAN}${dir.padEnd(42)}${RESET}  ${summary}`;
  });

  const header = `${YELLOW}${"Time".padEnd(18)}${"Session".padEnd(14)}${"Directory".padEnd(42)}  Summary${RESET}`;
  return [header, ...lines].join("\n");
}

/**
 * Format sessions as JSON.
 */
export function formatJSON(sessions) {
  return JSON.stringify(
    sessions.map((s) => ({
      sessionId: s.sessionId,
      workDir: s.workDir,
      modifiedAt: s.modifiedAt.toISOString(),
      summary: s.summary,
      messageCount: s.messageCount || 0,
      gitBranch: s.gitBranch || "",
    })),
    null,
    2
  );
}

/**
 * Format sessions for fzf input (tab-separated, one per line).
 * Format: index\ttime\tworkDir\tsessionId\tsummary
 */
export function formatFzf(sessions) {
  return sessions
    .map((s, i) => {
      const time = formatTime(s.modifiedAt);
      const dir = truncate(s.workDir, 45);
      const summary = truncate(s.summary || "", 80);
      return `${i + 1}\t${time}\t${dir}\t${s.sessionId}\t${summary}`;
    })
    .join("\n");
}
