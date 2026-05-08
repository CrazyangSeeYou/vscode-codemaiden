import * as vscode from 'vscode';

/**
 * Join selected lines (or current + next line) into one line.
 */
export async function joinLines(editor: vscode.TextEditor): Promise<void> {
  const document = editor.document;
  const selections = editor.selections;

  await editor.edit(editBuilder => {
    for (const selection of selections) {
      if (selection.isEmpty) {
        // No selection: join current line with the next
        const line = document.lineAt(selection.active.line);
        if (line.lineNumber === document.lineCount - 1) { continue; }
        const nextLine = document.lineAt(line.lineNumber + 1);
        const joinRange = new vscode.Range(
          line.range.end,
          nextLine.range.start
        );
        const nextTrimmed = nextLine.text.trimStart();
        editBuilder.replace(joinRange, nextTrimmed ? ' ' + nextTrimmed : '');
        // Delete next line
        editBuilder.delete(new vscode.Range(
          new vscode.Position(nextLine.lineNumber, nextLine.text.length),
          new vscode.Position(nextLine.lineNumber + 1, 0)
        ));
      } else {
        // Selection: collapse all selected lines into one
        const startLine = selection.start.line;
        const endLine = selection.end.line;
        if (startLine === endLine) { continue; }

        const parts: string[] = [];
        for (let i = startLine; i <= endLine; i++) {
          const lineText = document.lineAt(i).text;
          if (i === startLine) {
            parts.push(lineText);
          } else {
            const trimmed = lineText.trimStart();
            if (trimmed) { parts.push(trimmed); }
          }
        }

        const fullRange = new vscode.Range(
          new vscode.Position(startLine, 0),
          document.lineAt(endLine).range.end
        );
        editBuilder.replace(fullRange, parts.join(' '));
      }
    }
  });
}

/**
 * Sort selected lines alphabetically.
 */
export async function sortSelectedLines(editor: vscode.TextEditor): Promise<void> {
  const document = editor.document;
  const selection = editor.selection;

  if (selection.isEmpty) {
    vscode.window.showInformationMessage('CodeMaiden: Select lines to sort first.');
    return;
  }

  const startLine = selection.start.line;
  const endLine = selection.end.line;

  const lines: string[] = [];
  for (let i = startLine; i <= endLine; i++) {
    lines.push(document.lineAt(i).text);
  }

  const sorted = [...lines].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );

  // Check if already sorted
  if (lines.join('\n') === sorted.join('\n')) {
    vscode.window.showInformationMessage('CodeMaiden: Lines are already sorted.');
    return;
  }

  const fullRange = new vscode.Range(
    new vscode.Position(startLine, 0),
    document.lineAt(endLine).range.end
  );

  await editor.edit(editBuilder => {
    editBuilder.replace(fullRange, sorted.join('\n'));
  });
}

/**
 * Returns the complexity indicator colour for a given line count.
 * (Simplified McCabe-like proxy: count control flow keywords)
 */
export function estimateComplexity(text: string): number {
  const keywords = /\b(if|else|for|while|switch|case|catch|&&|\|\||ternary|\?)\b/g;
  const matches = text.match(keywords);
  return 1 + (matches ? matches.length : 0);
}
