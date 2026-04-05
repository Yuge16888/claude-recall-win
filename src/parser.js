import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

/**
 * Extract a summary from a Claude Code session JSONL file.
 * Reads the first few user messages and concatenates their text content.
 */
export async function extractSummary(filePath, maxMessages = 3) {
  const texts = [];

  const rl = createInterface({
    input: createReadStream(filePath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (texts.length >= maxMessages) break;

    try {
      const entry = JSON.parse(line);
      if (entry.type !== "user") continue;

      const content = entry.message?.content;
      if (!content) continue;

      let text;
      if (typeof content === "string") {
        text = content;
      } else if (Array.isArray(content)) {
        // Extract text blocks, skip tool_result blocks
        text = content
          .filter((b) => b.type === "text" && b.text)
          .map((b) => b.text)
          .join(" ");
      }

      if (text && text.trim()) {
        texts.push(text.trim());
      }
    } catch {
      // Skip malformed lines
    }
  }

  return texts.join(" ").replace(/\s+/g, " ").slice(0, 300);
}
