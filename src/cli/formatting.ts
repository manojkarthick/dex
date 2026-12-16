import type { Task } from "../types.js";
import { colors, stripAnsi } from "./colors.js";

export interface FormatTaskOptions {
  verbose?: boolean;
  treePrefix?: string;
  hasChildren?: boolean;
  truncateName?: number;
  maxWidth?: number;
  blockedByIds?: string[]; // IDs of incomplete tasks blocking this one
  githubIssue?: number; // GitHub issue number if linked (directly or via ancestor)
}

export interface FormatTreeLineOptions {
  header: string;
  text: string;
  treePrefix?: string;
  hasChildren?: boolean;
  maxWidth?: number;
  suffix?: string;
  textStyle?: { start: string; end: string };
}

export interface TaskStatusDisplay {
  icon: string;
  color: string;
}

/**
 * Get the status icon and color for a task based on its state.
 */
export function getTaskStatusDisplay(task: Task): TaskStatusDisplay {
  if (task.completed) {
    return { icon: "[x]", color: colors.green };
  }
  if (task.started_at) {
    return { icon: "[>]", color: colors.blue };
  }
  return { icon: "[ ]", color: colors.yellow };
}

export function formatAge(isoDate: string): string {
  const ms = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Format a breadcrumb path from ancestors to current task.
 * Example: "Epic > Task > Subtask"
 */
export function formatBreadcrumb(
  ancestors: Task[],
  current: Task,
  maxNameLength: number = 30,
): string {
  const items = [...ancestors, current].map((t) =>
    truncateText(t.name, maxNameLength),
  );
  return items.join(` ${colors.dim}>${colors.reset} `);
}

/**
 * Wrap text to fit within a specified width, with proper indentation for continuation lines.
 * Handles ANSI color codes correctly by not counting them toward line length.
 */
export function wrapText(
  text: string,
  width: number,
  indent: string = "",
): string {
  if (!text) return "";

  const effectiveWidth = width - indent.length;
  if (effectiveWidth <= 10) {
    return indent + text;
  }

  const lines: string[] = [];
  const paragraphs = text.split(/\n/);

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push("");
      continue;
    }

    const words = paragraph.split(/\s+/);
    let currentLine = "";
    let currentVisibleLength = 0;

    for (const word of words) {
      if (!word) continue;

      const wordVisibleLength = stripAnsi(word).length;
      const needsSpace = currentLine.length > 0;
      const spaceLength = needsSpace ? 1 : 0;

      const fitsOnCurrentLine =
        currentVisibleLength + spaceLength + wordVisibleLength <=
        effectiveWidth;

      if (fitsOnCurrentLine) {
        currentLine += (needsSpace ? " " : "") + word;
        currentVisibleLength += spaceLength + wordVisibleLength;
      } else {
        if (currentLine) {
          lines.push(currentLine);
        }

        if (wordVisibleLength > effectiveWidth) {
          lines.push(word);
          currentLine = "";
          currentVisibleLength = 0;
        } else {
          currentLine = word;
          currentVisibleLength = wordVisibleLength;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.map((line) => indent + line).join("\n");
}

/**
 * Truncate text to a maximum length, adding ellipsis if truncated.
 */
export function truncateText(text: string, maxLength: number): string {
  if (!text) return "";
  const visibleLength = stripAnsi(text).length;
  if (visibleLength <= maxLength) return text;
  if (maxLength <= 3) return "...";
  return text.slice(0, maxLength - 3) + "...";
}

const MIN_WRAPPED_TITLE_WIDTH = 20;

/**
 * Format a single tree item line, wrapping long text to fit within `maxWidth`
 * while preserving tree connector guides (`│`) on continuation lines.
 */
export function formatTreeLine(options: FormatTreeLineOptions): string {
  const {
    header,
    text,
    treePrefix = "",
    hasChildren = false,
    maxWidth,
    suffix = "",
    textStyle,
  } = options;

  const styleLine = (line: string): string =>
    textStyle && line ? `${textStyle.start}${line}${textStyle.end}` : line;

  if (!maxWidth) {
    return `${header}${styleLine(text)}${suffix}`;
  }

  const headerWidth = stripAnsi(header).length;
  const textWidth = stripAnsi(text).length;
  const suffixWidth = stripAnsi(suffix).length;

  if (
    !text.includes("\n") &&
    headerWidth + textWidth + suffixWidth <= maxWidth
  ) {
    return `${header}${styleLine(text)}${suffix}`;
  }

  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return `${header}${suffix}`;
  }

  const treeContinuation = treePrefix
    .replace(/├── $/, "│   ")
    .replace(/└── $/, "    ");
  const childGuide = hasChildren ? "│" : "";
  const guide = treeContinuation + childGuide;
  const firstLineWidth = maxWidth - headerWidth;

  let continuationIndent: string;
  let continuationWidth: number;
  let startOnNextLine = false;

  if (firstLineWidth >= MIN_WRAPPED_TITLE_WIDTH) {
    continuationIndent =
      guide + " ".repeat(Math.max(0, headerWidth - guide.length));
    continuationWidth = firstLineWidth;
  } else {
    continuationIndent = treeContinuation + (hasChildren ? "│   " : "    ");
    continuationWidth = Math.max(
      MIN_WRAPPED_TITLE_WIDTH,
      maxWidth - continuationIndent.length,
    );
    startOnNextLine = true;
  }

  const wrappedLines: string[] = [];
  let lineLimit = startOnNextLine ? continuationWidth : firstLineWidth;
  if (startOnNextLine) {
    wrappedLines.push("");
  }

  let currentLine = "";
  let currentVisibleLen = 0;

  for (const word of words) {
    const wordLen = stripAnsi(word).length;
    const spaceLen = currentLine.length > 0 ? 1 : 0;

    if (currentVisibleLen + spaceLen + wordLen <= lineLimit) {
      currentLine += (spaceLen ? " " : "") + word;
      currentVisibleLen += spaceLen + wordLen;
    } else if (currentLine.length > 0) {
      wrappedLines.push(currentLine);
      lineLimit = continuationWidth;
      currentLine = word;
      currentVisibleLen = wordLen;
    } else {
      wrappedLines.push(word);
      lineLimit = continuationWidth;
      currentLine = "";
      currentVisibleLen = 0;
    }
  }

  if (currentLine.length > 0) {
    wrappedLines.push(currentLine);
  }

  const outputLines: string[] = [];
  const firstText = wrappedLines[0] ?? "";
  outputLines.push(
    firstText ? `${header}${styleLine(firstText)}` : header.trimEnd(),
  );

  for (let i = 1; i < wrappedLines.length; i++) {
    outputLines.push(`${continuationIndent}${styleLine(wrappedLines[i])}`);
  }

  if (suffix) {
    const lastIdx = outputLines.length - 1;
    const lastVisibleLen = stripAnsi(outputLines[lastIdx]).length;
    if (lastVisibleLen + suffixWidth <= maxWidth) {
      outputLines[lastIdx] += suffix;
    } else {
      outputLines.push(`${continuationIndent}${suffix.trimStart()}`);
    }
  }

  return outputLines.join("\n");
}

export function formatTask(
  task: Task,
  options: FormatTaskOptions = {},
): string {
  const {
    verbose = false,
    treePrefix = "",
    hasChildren = false,
    truncateName,
    maxWidth,
    blockedByIds,
    githubIssue,
  } = options;

  const { icon: statusIcon, color: statusColor } = getTaskStatusDisplay(task);
  const priority =
    task.priority !== 1
      ? ` ${colors.cyan}[p${task.priority}]${colors.reset}`
      : "";
  const completionAge =
    task.completed && task.completed_at
      ? ` ${colors.dim}(${formatAge(task.completed_at)})${colors.reset}`
      : "";

  // Show blocked indicator if task has incomplete blockers
  let blockedIndicator = "";
  if (blockedByIds && blockedByIds.length > 0) {
    const blockedInfo =
      blockedByIds.length === 1 ? blockedByIds[0] : blockedByIds.length;
    blockedIndicator = ` ${colors.red}[B: ${blockedInfo}]${colors.reset}`;
  }

  // Show GitHub issue indicator if linked
  let githubIndicator = "";
  if (githubIssue) {
    githubIndicator = ` ${colors.blue}[GH-${githubIssue}]${colors.reset}`;
  }

  const name = truncateName ? truncateText(task.name, truncateName) : task.name;
  const header = `${treePrefix}${statusColor}${statusIcon}${colors.reset} ${colors.bold}${task.id}${colors.reset}${priority}${blockedIndicator}${githubIndicator}: `;

  let output = formatTreeLine({
    header,
    text: name,
    treePrefix,
    hasChildren,
    maxWidth,
    suffix: completionAge,
  });

  if (verbose) {
    const labelWidth = 12;
    // For verbose output, create a continuation prefix that aligns with the tree
    const verbosePrefix = treePrefix
      .replace(/├── $/, "│   ")
      .replace(/└── $/, "    ");
    output += `\n${verbosePrefix}  ${"Description:".padEnd(labelWidth)} ${task.description}`;
    if (task.result) {
      output += `\n${verbosePrefix}  ${"Result:".padEnd(labelWidth)} ${colors.green}${task.result}${colors.reset}`;
    }
    if (task.metadata?.commit) {
      output += `\n${verbosePrefix}  ${"Commit:".padEnd(labelWidth)} ${colors.cyan}${task.metadata.commit.sha}${colors.reset}`;
    }
    output += `\n${verbosePrefix}  ${"Created:".padEnd(labelWidth)} ${colors.dim}${task.created_at}${colors.reset}`;
    output += `\n${verbosePrefix}  ${"Updated:".padEnd(labelWidth)} ${colors.dim}${task.updated_at}${colors.reset}`;
    if (task.started_at) {
      output += `\n${verbosePrefix}  ${"Started:".padEnd(labelWidth)} ${colors.dim}${task.started_at}${colors.reset}`;
    }
    if (task.completed_at) {
      output += `\n${verbosePrefix}  ${"Completed:".padEnd(labelWidth)} ${colors.dim}${task.completed_at}${colors.reset}`;
    }
  }

  return output;
}

/**
 * Simple pluralization helper.
 */
export function pluralize(
  count: number,
  singular: string,
  plural?: string,
): string {
  return count === 1 ? singular : (plural ?? singular + "s");
}
