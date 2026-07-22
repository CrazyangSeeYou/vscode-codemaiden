import * as vscode from 'vscode';
import { buildCleanupEdits, getCleanupOptions } from './cleaner';
import { joinLines, sortSelectedLines } from './lineOps';
import { StatusBarManager } from './statusBar';

let statusBar: StatusBarManager;

// Languages that should be skipped for auto-cleanup
const SKIP_SCHEMES = new Set(['output', 'debug', 'git', 'search-editor']);

export function activate(context: vscode.ExtensionContext): void {
  statusBar = new StatusBarManager(context);

  // ── Register commands ──────────────────────────────────────────────────

  context.subscriptions.push(
    vscode.commands.registerCommand('codemaiden.cleanupDocument', async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) { await runCleanup(editor.document, true); }
    }),

    vscode.commands.registerCommand('codemaiden.cleanupAllDocuments', async () => {
      const docs = vscode.workspace.textDocuments.filter(
        d => !d.isUntitled && d.isDirty
      );
      if (docs.length === 0) {
        vscode.window.showInformationMessage('CodeMaiden: No dirty documents to clean.');
        return;
      }
      let count = 0;
      for (const doc of docs) {
        const edits = await runCleanup(doc, false);
        if (edits > 0) { count++; }
      }
      vscode.window.showInformationMessage(
        `CodeMaiden: Cleaned ${count} of ${docs.length} open documents.`
      );
    }),

    vscode.commands.registerCommand('codemaiden.sortImports', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) { return; }
      const doc = editor.document;
      const opts = getCleanupOptions(doc);
      // This command only sorts imports; it must not run unrelated cleanup rules.
      const forced = {
        ...opts,
        formatDocument: false,
        removeTrailingWhitespace: false,
        ensureFinalNewline: false,
        removeMultipleBlankLines: false,
        sortImports: true,
        fileHeader: { ...opts.fileHeader, enabled: false },
      };
      const edits = buildCleanupEdits(doc, forced);
      if (edits.length === 0) {
        vscode.window.showInformationMessage('CodeMaiden: Imports already sorted.');
        return;
      }
      const wsEdit = new vscode.WorkspaceEdit();
      wsEdit.set(doc.uri, edits);
      if (await vscode.workspace.applyEdit(wsEdit)) {
        vscode.window.showInformationMessage('CodeMaiden: Imports sorted.');
      }
    }),

    vscode.commands.registerCommand('codemaiden.removeUnusedImports', async () => {
      // Delegate to VS Code's built-in organise imports command when available
      await vscode.commands.executeCommand('editor.action.organizeImports');
    }),

    vscode.commands.registerCommand('codemaiden.joinLines', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) { joinLines(editor); }
    }),

    vscode.commands.registerCommand('codemaiden.sortLines', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) { sortSelectedLines(editor); }
    }),

    vscode.commands.registerCommand('codemaiden.toggleAutoCleanupOnSave', () => {
      const enabled = statusBar.toggle();
      vscode.window.showInformationMessage(
        `CodeMaiden: Auto-cleanup on save ${enabled ? 'enabled' : 'disabled'}.`
      );
    }),

    vscode.commands.registerCommand('codemaiden.openSettings', () => {
      vscode.commands.executeCommand(
        'workbench.action.openSettings',
        '@ext:codemaiden.codemaiden-vscode'
      );
    })
  );

  // ── Auto cleanup on save ───────────────────────────────────────────────

  context.subscriptions.push(
    vscode.workspace.onWillSaveTextDocument((event) => {
      if (!isAutoCleanupEnabled(event.document)) { return; }
      if (shouldSkip(event.document)) { return; }

      event.waitUntil(buildFormattedCleanupEdits(event.document));
    })
  );

  // ── Sync status bar when config changes ───────────────────────────────

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('codemaiden')) {
        statusBar.syncFromConfig();
      }
    })
  );

  console.log('CodeMaiden extension activated.');
}

export function deactivate(): void {
  // Nothing to clean up
}

// ── Helpers ────────────────────────────────────────────────────────────────

async function runCleanup(
  document: vscode.TextDocument,
  showFeedback: boolean
): Promise<number> {
  if (shouldSkip(document)) {
    if (showFeedback) {
      vscode.window.showInformationMessage(
        `CodeMaiden: Skipping cleanup for ${document.languageId} file.`
      );
    }
    return 0;
  }

  const filename = document.fileName.split(/[\\/]/).pop() ?? document.fileName;
  statusBar.showRunning(filename);

  const edits = await buildFormattedCleanupEdits(document);

  if (edits.length === 0) {
    statusBar.showDone(filename, 0);
    if (showFeedback) {
      vscode.window.showInformationMessage(`CodeMaiden: ${filename} is already clean.`);
    }
    return 0;
  }

  const wsEdit = new vscode.WorkspaceEdit();
  wsEdit.set(document.uri, edits);

  const success = await vscode.workspace.applyEdit(wsEdit);
  statusBar.showDone(filename, success ? edits.length : 0);

  if (showFeedback) {
    if (success) {
      vscode.window.showInformationMessage(`CodeMaiden: Cleaned ${filename}.`);
    } else {
      vscode.window.showWarningMessage(`CodeMaiden: Could not apply edits to ${filename}.`);
    }
  }

  return success ? edits.length : 0;
}

async function buildFormattedCleanupEdits(
  document: vscode.TextDocument
): Promise<vscode.TextEdit[]> {
  const options = getCleanupOptions(document);
  let sourceText = document.getText();

  if (options.formatDocument) {
    try {
      const formatEdits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
        'vscode.executeFormatDocumentProvider',
        document.uri,
        getFormattingOptions(document)
      );
      if (formatEdits?.length) {
        sourceText = applyTextEdits(document, sourceText, formatEdits);
      }
    } catch (error) {
      console.warn('CodeMaiden: Document formatting failed; continuing cleanup.', error);
    }
  }

  return buildCleanupEdits(document, options, sourceText);
}

function getFormattingOptions(document: vscode.TextDocument): vscode.FormattingOptions {
  const editor = vscode.window.visibleTextEditors.find(
    candidate => candidate.document.uri.toString() === document.uri.toString()
  );
  const editorConfig = vscode.workspace.getConfiguration('editor', document.uri);
  const configuredTabSize = editorConfig.get<number | string>('tabSize', 4);
  const configuredInsertSpaces = editorConfig.get<boolean | string>('insertSpaces', true);

  return {
    tabSize: typeof editor?.options.tabSize === 'number'
      ? editor.options.tabSize
      : typeof configuredTabSize === 'number' ? configuredTabSize : 4,
    insertSpaces: typeof editor?.options.insertSpaces === 'boolean'
      ? editor.options.insertSpaces
      : typeof configuredInsertSpaces === 'boolean' ? configuredInsertSpaces : true,
  };
}

function applyTextEdits(
  document: vscode.TextDocument,
  sourceText: string,
  edits: readonly vscode.TextEdit[]
): string {
  const offsetEdits = edits.map(edit => ({
    start: document.offsetAt(edit.range.start),
    end: document.offsetAt(edit.range.end),
    newText: edit.newText,
  })).sort((a, b) => b.start - a.start || b.end - a.end);

  let result = sourceText;
  let nextStart = sourceText.length;
  for (const edit of offsetEdits) {
    if (edit.start < 0 || edit.end < edit.start || edit.end > sourceText.length ||
        edit.end > nextStart) {
      throw new Error('Formatting provider returned invalid or overlapping edits.');
    }
    result = result.slice(0, edit.start) + edit.newText + result.slice(edit.end);
    nextStart = edit.start;
  }
  return result;
}

function shouldSkip(document: vscode.TextDocument): boolean {
  if (SKIP_SCHEMES.has(document.uri.scheme)) { return true; }
  const allowedLangs: string[] = vscode.workspace
    .getConfiguration('codemaiden', document.uri)
    .get('cleaning.languages', []);
  return allowedLangs.length > 0 && !allowedLangs.includes(document.languageId);
}

function isAutoCleanupEnabled(document: vscode.TextDocument): boolean {
  return vscode.workspace
    .getConfiguration('codemaiden', document.uri)
    .get('autoCleanupOnSave', true);
}
