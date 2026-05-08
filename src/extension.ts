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
    vscode.commands.registerCommand('codemaiden.cleanupDocument', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) { runCleanup(editor.document, true); }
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

    vscode.commands.registerCommand('codemaiden.sortImports', () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) { return; }
      const doc = editor.document;
      const opts = getCleanupOptions();
      // Force sort imports regardless of config
      const forced = { ...opts, sortImports: true };
      const edits = buildCleanupEdits(doc, forced);
      if (edits.length === 0) {
        vscode.window.showInformationMessage('CodeMaiden: Imports already sorted.');
        return;
      }
      const wsEdit = new vscode.WorkspaceEdit();
      wsEdit.set(doc.uri, edits);
      vscode.workspace.applyEdit(wsEdit).then(() => {
        vscode.window.showInformationMessage('CodeMaiden: Imports sorted.');
      });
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
    vscode.workspace.onWillSaveTextDocument(async (event) => {
      if (!statusBar.isAutoCleanupEnabled) { return; }
      if (shouldSkip(event.document)) { return; }

      const edits = buildCleanupEdits(event.document, getCleanupOptions());
      if (edits.length > 0) {
        event.waitUntil(Promise.resolve(edits));
      }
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

  const opts = getCleanupOptions();
  const edits = buildCleanupEdits(document, opts);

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

function shouldSkip(document: vscode.TextDocument): boolean {
  if (SKIP_SCHEMES.has(document.uri.scheme)) { return true; }
  const allowedLangs: string[] = vscode.workspace
    .getConfiguration('codemaiden')
    .get('cleaning.languages', []);
  return allowedLangs.length > 0 && !allowedLangs.includes(document.languageId);
}
