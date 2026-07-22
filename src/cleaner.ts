import * as vscode from 'vscode';

export interface CleanupOptions {
  formatDocument: boolean;
  removeTrailingWhitespace: boolean;
  ensureFinalNewline: boolean;
  removeMultipleBlankLines: boolean;
  maxConsecutiveBlankLines: number;
  sortImports: boolean;
  fileHeader: {
    enabled: boolean;
    template: string;
    author: string;
  };
}

export function getCleanupOptions(document?: vscode.TextDocument): CleanupOptions {
  const cfg = vscode.workspace.getConfiguration('codemaiden', document?.uri);
  return {
    formatDocument: cfg.get('cleaning.formatDocument', true),
    removeTrailingWhitespace: cfg.get('cleaning.removeTrailingWhitespace', true),
    ensureFinalNewline: cfg.get('cleaning.ensureFinalNewline', true),
    removeMultipleBlankLines: cfg.get('cleaning.removeMultipleBlankLines', true),
    maxConsecutiveBlankLines: cfg.get('cleaning.maxConsecutiveBlankLines', 1),
    sortImports: cfg.get('cleaning.sortImports', false),
    fileHeader: {
      enabled: cfg.get('fileHeader.enabled', false),
      template: cfg.get('fileHeader.template', '// File: {filename}\n// Created: {date}\n'),
      author: cfg.get('fileHeader.author', ''),
    },
  };
}

/**
 * Applies all enabled cleanup operations to the document text.
 * Returns an array of vscode.TextEdit to apply.
 */
export function buildCleanupEdits(
  document: vscode.TextDocument,
  options: CleanupOptions,
  sourceText: string = document.getText()
): vscode.TextEdit[] {
  const edits: vscode.TextEdit[] = [];
  const originalText = document.getText();
  const fullRange = new vscode.Range(
    document.positionAt(0),
    document.positionAt(originalText.length)
  );

  let text = sourceText;
  let changed = sourceText !== originalText;
  const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';

  // ── 1. Remove trailing whitespace ──────────────────────────────────────
  if (options.removeTrailingWhitespace) {
    const cleaned = text.replace(/[ \t]+$/gm, '');
    if (cleaned !== text) { text = cleaned; changed = true; }
  }

  // ── 2. Collapse consecutive blank lines ────────────────────────────────
  if (options.removeMultipleBlankLines) {
    const max = options.maxConsecutiveBlankLines;
    // A single blank line is represented by two consecutive line endings.
    const blankPattern = new RegExp(`(?:[ \\t]*\\r?\\n){${max + 1},}`, 'g');
    const replacement = eol.repeat(max + 1);
    const cleaned = text.replace(blankPattern, replacement);
    if (cleaned !== text) { text = cleaned; changed = true; }
  }

  // ── 3. Sort imports (language-aware) ───────────────────────────────────
  if (options.sortImports) {
    const sorted = sortImports(text, document.languageId, eol);
    if (sorted !== text) { text = sorted; changed = true; }
  }

  // ── 4. File header ─────────────────────────────────────────────────────
  if (options.fileHeader.enabled) {
    const withHeader = applyFileHeader(text, document, options.fileHeader);
    if (withHeader !== text) { text = withHeader; changed = true; }
  }

  // ── 5. Ensure final newline ────────────────────────────────────────────
  if (options.ensureFinalNewline) {
    if (!text.endsWith('\n')) {
      text = text + eol;
      changed = true;
    } else {
      // Also remove multiple trailing newlines (leave exactly one)
      const trimmed = text.replace(/(\r?\n)+$/, eol);
      if (trimmed !== text) { text = trimmed; changed = true; }
    }
  }

  if (changed) {
    edits.push(vscode.TextEdit.replace(fullRange, text));
  }

  return edits;
}

// ── Import sorting ──────────────────────────────────────────────────────────

interface ImportBlock {
  startLine: number;
  endLine: number;
  lines: string[];
}

function sortImports(text: string, languageId: string, eol: string): string {
  const lines = text.split(/\r?\n/);

  if (['typescript', 'javascript', 'typescriptreact', 'javascriptreact'].includes(languageId)) {
    return sortEsImports(lines, eol);
  }
  if (languageId === 'python') {
    return sortPythonImports(lines, eol);
  }
  if (languageId === 'csharp') {
    return sortCSharpUsings(lines, eol);
  }
  if (['java', 'kotlin'].includes(languageId)) {
    return sortJavaImports(lines, eol);
  }
  return text;
}

function sortEsImports(lines: string[], eol: string): string {
  // Find contiguous blocks of import lines at the top of the file
  // (skip leading comments / blank lines, then collect imports)
  const blocks = findImportBlocks(lines, /^\s*import\s+/);
  return applyBlockSort(lines, blocks, eol);
}

function sortPythonImports(lines: string[], eol: string): string {
  // Separate `import X` and `from X import Y` into two groups, sort each
  const importBlocks = findImportBlocks(lines, /^\s*(import|from)\s+/);
  return applyBlockSort(lines, importBlocks, eol, (a, b) => {
    // stdlib-style: `import` before `from`
    const aIsFrom = a.trimStart().startsWith('from');
    const bIsFrom = b.trimStart().startsWith('from');
    if (aIsFrom !== bIsFrom) { return aIsFrom ? 1 : -1; }
    return a.localeCompare(b);
  });
}

function sortCSharpUsings(lines: string[], eol: string): string {
  const blocks = findImportBlocks(lines, /^\s*using\s+/);
  return applyBlockSort(lines, blocks, eol, (a, b) => {
    // System.* namespaces first
    const aIsSys = /using System/.test(a);
    const bIsSys = /using System/.test(b);
    if (aIsSys !== bIsSys) { return aIsSys ? -1 : 1; }
    return a.localeCompare(b);
  });
}

function sortJavaImports(lines: string[], eol: string): string {
  const blocks = findImportBlocks(lines, /^\s*import\s+/);
  return applyBlockSort(lines, blocks, eol);
}

function findImportBlocks(
  lines: string[],
  importRe: RegExp
): ImportBlock[] {
  const blocks: ImportBlock[] = [];
  let inBlock = false;
  let startLine = -1;
  let blockLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (importRe.test(line)) {
      if (!inBlock) {
        inBlock = true;
        startLine = i;
        blockLines = [];
      }
      blockLines.push(line);
    } else {
      if (inBlock) {
        blocks.push({ startLine, endLine: i - 1, lines: blockLines });
        inBlock = false;
      }
      // Only look for imports before first non-import, non-blank, non-comment line
      // after the first real code we stop looking
      if (blocks.length === 0 && line.trim() !== '' &&
          !line.trim().startsWith('//') && !line.trim().startsWith('/*') &&
          !line.trim().startsWith('*') && !line.trim().startsWith('#') &&
          !line.trim().startsWith('package ') && !line.trim().startsWith('namespace ')) {
        break;
      }
    }
  }
  if (inBlock) {
    blocks.push({ startLine, endLine: lines.length - 1, lines: blockLines });
  }
  return blocks;
}

function applyBlockSort(
  lines: string[],
  blocks: ImportBlock[],
  eol: string,
  compareFn?: (a: string, b: string) => number
): string {
  if (blocks.length === 0) { return lines.join(eol); }
  const result = [...lines];
  for (const block of blocks) {
    const sorted = [...block.lines].sort(compareFn ?? ((a, b) => a.localeCompare(b)));
    for (let i = 0; i < sorted.length; i++) {
      result[block.startLine + i] = sorted[i];
    }
  }
  return result.join(eol);
}

// ── File Header ─────────────────────────────────────────────────────────────

const HEADER_SENTINEL = '// [codemaiden:header]';

function applyFileHeader(
  text: string,
  document: vscode.TextDocument,
  opts: { template: string; author: string }
): string {
  const header = buildHeader(opts.template, document, opts.author);

  // If file already has our header, replace it
  if (text.includes(HEADER_SENTINEL)) {
    const sentinelEnd = text.indexOf('\n', text.indexOf(HEADER_SENTINEL));
    // Find end of the existing header block (first blank line after sentinel)
    const afterSentinel = text.indexOf('\n\n', text.indexOf(HEADER_SENTINEL));
    if (afterSentinel !== -1) {
      return header + '\n' + text.slice(afterSentinel + 2);
    }
    return header + '\n\n' + text.slice(sentinelEnd + 1);
  }

  // Otherwise prepend
  return header + '\n\n' + text;
}

function buildHeader(
  template: string,
  document: vscode.TextDocument,
  author: string
): string {
  const now = new Date();
  const filename = document.fileName.split(/[\\/]/).pop() ?? '';
  const header = template
    .replace(/\{filename\}/g, filename)
    .replace(/\{date\}/g, now.toISOString().split('T')[0])
    .replace(/\{year\}/g, String(now.getFullYear()))
    .replace(/\{author\}/g, author);
  return HEADER_SENTINEL + '\n' + header;
}
