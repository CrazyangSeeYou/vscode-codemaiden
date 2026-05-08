import * as vscode from 'vscode';

export class StatusBarManager {
  private readonly item: vscode.StatusBarItem;
  private autoCleanup = false;

  constructor(context: vscode.ExtensionContext) {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    this.item.command = 'codemaiden.toggleAutoCleanupOnSave';
    context.subscriptions.push(this.item);
    this.autoCleanup = vscode.workspace
      .getConfiguration('codemaiden')
      .get('autoCleanupOnSave', false);
    this.refresh();
    this.item.show();
  }

  toggle(): boolean {
    this.autoCleanup = !this.autoCleanup;
    // Persist to workspace settings
    vscode.workspace
      .getConfiguration('codemaiden')
      .update('autoCleanupOnSave', this.autoCleanup, vscode.ConfigurationTarget.Global);
    this.refresh();
    return this.autoCleanup;
  }

  get isAutoCleanupEnabled(): boolean {
    return this.autoCleanup;
  }

  syncFromConfig(): void {
    this.autoCleanup = vscode.workspace
      .getConfiguration('codemaiden')
      .get('autoCleanupOnSave', false);
    this.refresh();
  }

  private refresh(): void {
    if (this.autoCleanup) {
      this.item.text = '$(sparkle) CodeMaiden ON';
      this.item.tooltip = 'CodeMaiden: Auto-cleanup on save is ON. Click to disable.';
      this.item.backgroundColor = undefined;
    } else {
      this.item.text = '$(sparkle) CodeMaiden';
      this.item.tooltip = 'CodeMaiden: Auto-cleanup on save is OFF. Click to enable.';
      this.item.backgroundColor = undefined;
    }
  }

  showRunning(filename: string): void {
    this.item.text = `$(loading~spin) CodeMaiden`;
    this.item.tooltip = `CodeMaiden: Cleaning ${filename}…`;
  }

  showDone(filename: string, editCount: number): void {
    if (editCount === 0) {
      this.item.text = this.autoCleanup ? '$(sparkle) CodeMaiden ON' : '$(sparkle) CodeMaiden';
      this.item.tooltip = `CodeMaiden: ${filename} — already clean`;
    } else {
      this.item.text = `$(check) CodeMaiden`;
      this.item.tooltip = `CodeMaiden: Cleaned ${filename}`;
      setTimeout(() => this.refresh(), 2000);
    }
  }
}
