const assert = require('node:assert/strict');
const Module = require('node:module');

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}

const vscodeMock = {
  EndOfLine: { LF: 1, CRLF: 2 },
  Position,
  Range,
  TextEdit: {
    replace: (range, newText) => ({ range, newText }),
  },
  workspace: {
    getConfiguration: () => ({ get: (_key, fallback) => fallback }),
  },
};

const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'vscode') { return vscodeMock; }
  return originalLoad.call(this, request, parent, isMain);
};

const { buildCleanupEdits } = require('../out/cleaner');
Module._load = originalLoad;

function createDocument(text, eol = vscodeMock.EndOfLine.LF, languageId = 'typescript') {
  return {
    eol,
    languageId,
    fileName: 'sample.ts',
    getText: () => text,
    positionAt: offset => {
      const before = text.slice(0, offset);
      const lines = before.split(/\r?\n/);
      return new Position(lines.length - 1, lines[lines.length - 1].length);
    },
  };
}

function options(overrides = {}) {
  return {
    formatDocument: true,
    removeTrailingWhitespace: true,
    ensureFinalNewline: true,
    removeMultipleBlankLines: true,
    maxConsecutiveBlankLines: 1,
    sortImports: false,
    fileHeader: { enabled: false, template: '', author: '' },
    ...overrides,
  };
}

{
  const document = createDocument('const value=1;\n');
  const edits = buildCleanupEdits(document, options(), 'const value = 1;\n');
  assert.equal(edits.length, 1, 'formatter-only changes must be returned');
  assert.equal(edits[0].newText, 'const value = 1;\n');
}

{
  const document = createDocument(
    'const first = 1;  \r\n\r\n\r\nconst second = 2;\r\n\r\n',
    vscodeMock.EndOfLine.CRLF
  );
  const edits = buildCleanupEdits(document, options());
  assert.equal(edits.length, 1);
  assert.equal(edits[0].newText, 'const first = 1;\r\n\r\nconst second = 2;\r\n');
}

{
  const document = createDocument('import z from "z";\nimport a from "a";\n');
  const edits = buildCleanupEdits(document, options({
    removeTrailingWhitespace: false,
    ensureFinalNewline: false,
    removeMultipleBlankLines: false,
    sortImports: true,
  }));
  assert.equal(edits[0].newText, 'import a from "a";\nimport z from "z";\n');
}

console.log('CodeMaiden cleaner tests passed.');
