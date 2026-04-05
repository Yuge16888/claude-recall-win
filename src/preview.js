#!/usr/bin/env node

/**
 * Preview script for fzf integration.
 * Displays session details in the fzf preview window.
 */

import { readFileSync } from "node:fs";

const [,, base64Data] = process.argv;

if (!base64Data) {
  process.exit(0);
}

try {
  const data = JSON.parse(Buffer.from(base64Data, "base64").toString());

  const output = [
    `Session ID: ${data.sessionId}`,
    `Work Dir: ${data.workDir}`,
    `Modified: ${data.modifiedAt}`,
    `Git Branch: ${data.gitBranch || "N/A"}`,
    `Messages: ${data.messageCount || 0}`,
    "",
    "Summary:",
    "─".repeat(50),
    data.summary || "(no summary)",
  ];

  console.log(output.join("\n"));
} catch {
  process.exit(0);
}
