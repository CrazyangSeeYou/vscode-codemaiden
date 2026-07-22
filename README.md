# CodeMaiden

项目源码，由强大的 https://claude.ai 的网页版所写
Visual Studio转VSCode时候，因习惯了CodeMaid格式化功能，碍于没有Vscode版，所以突发奇想，用AI学习了CodeMaid源码，再开发Vscode版

> VS Code 代码清理与整理插件，来源于 Visual Studio 经典插件 [CodeMaid](https://github.com/codecadwallader/codemaid)。

自动格式化对齐代码、清理尾部空白、折叠多余空行、排序导入语句、插入文件头注释——默认在保存时自动执行，也可通过命令手动触发。

---

## 功能一览

### 代码清理 `Ctrl+M Ctrl+F`

对当前文件执行一组可配置的清理操作：

| 清理项 | 默认状态 | 配置项 |
|--------|----------|--------|
| 使用当前语言格式化器对齐代码 | ✅ 开启 | `codemaiden.cleaning.formatDocument` |
| 删除行尾空白 | ✅ 开启 | `codemaiden.cleaning.removeTrailingWhitespace` |
| 折叠连续空行 | ✅ 开启 | `codemaiden.cleaning.removeMultipleBlankLines` |
| 确保文件末尾有换行 | ✅ 开启 | `codemaiden.cleaning.ensureFinalNewline` |
| 按字母排序导入语句 | ❌ 关闭 | `codemaiden.cleaning.sortImports` |
| 插入/替换文件头注释 | ❌ 关闭 | `codemaiden.fileHeader.enabled` |

### 排序导入语句

命令：**CodeMaiden: Sort Imports**

按字母顺序整理 import / using 语句，各语言规则如下：

- **TypeScript / JavaScript** — 整理 ES `import` 块
- **Python** — `import` 与 `from … import` 分组，标准库优先
- **C#** — `using` 语句，`System.*` 命名空间置顶
- **Java / Kotlin** — 整理 `import` 块

### 合并行 `Ctrl+M Ctrl+J`

- 无选区：将当前行与下一行合并为一行
- 有选区：将选中的所有行合并为一行

### 排序选中行 `Ctrl+M Ctrl+S`

对高亮选中的多行代码按字母顺序排序（不区分大小写）。

### 保存时自动清理

插件启动后默认开启“保存时自动清理”，保存文件时会先调用该语言当前选定的 VS Code 格式化器对齐代码，再执行清理规则。若该语言没有可用格式化器，仍会正常执行其他清理规则。

点击右下角状态栏的 **✦ CodeMaiden ON** 按钮可关闭或重新开启，也可在命令面板中执行 **CodeMaiden: Toggle Auto Cleanup on Save**。

### 文件头注释

开启 `codemaiden.fileHeader.enabled: true` 后，每次清理时会自动在文件顶部插入或更新文件头注释。

默认模板：

```
// File: {filename}
// Created: {date}
```

支持的模板变量：`{filename}`、`{date}`、`{year}`、`{author}`

---

## 命令列表

| 命令 | 快捷键 | 说明 |
|------|--------|------|
| CodeMaiden: Cleanup Document | `Ctrl+M Ctrl+F` | 清理当前文件 |
| CodeMaiden: Cleanup All Open Documents | — | 清理所有已修改的打开文件 |
| CodeMaiden: Sort Imports | — | 排序当前文件的导入语句 |
| CodeMaiden: Join Lines | `Ctrl+M Ctrl+J` | 合并行 |
| CodeMaiden: Sort Selected Lines | `Ctrl+M Ctrl+S` | 排序选中行 |
| CodeMaiden: Toggle Auto Cleanup on Save | — | 切换保存时自动清理 |
| CodeMaiden: Open Settings | — | 打开插件设置 |

> macOS 用户将 `Ctrl` 替换为 `Cmd` 即可。

---

## 支持的语言

默认对以下语言启用清理：

TypeScript、JavaScript、TSX、JSX、C#、Python、Java、Go、Rust、C/C++、HTML、CSS、SCSS、LESS、JSON、XML、YAML、Markdown

通过 `codemaiden.cleaning.languages` 可自定义语言列表。

---

## 配置项说明

在 VS Code 设置（`settings.json`）中添加以下配置：

```jsonc
{
  // 保存时自动执行格式化和清理（默认开启）
  "codemaiden.autoCleanupOnSave": true,

  // 使用当前语言已安装并选定的格式化器自动对齐代码
  "codemaiden.cleaning.formatDocument": true,

  // ── 清理选项 ─────────────────────────────────
  // 删除每行末尾的多余空格和 Tab
  "codemaiden.cleaning.removeTrailingWhitespace": true,

  // 确保文件末尾恰好有一个换行符
  "codemaiden.cleaning.ensureFinalNewline": true,

  // 将连续的多个空行压缩为指定数量
  "codemaiden.cleaning.removeMultipleBlankLines": true,

  // 允许的最大连续空行数（默认 1）
  "codemaiden.cleaning.maxConsecutiveBlankLines": 1,

  // 清理时自动排序导入语句（默认关闭）
  "codemaiden.cleaning.sortImports": false,

  // 启用清理的语言列表
  "codemaiden.cleaning.languages": [
    "typescript", "javascript", "typescriptreact", "javascriptreact",
    "csharp", "python", "java", "go", "rust", "cpp", "c",
    "html", "css", "scss", "less", "json", "xml", "yaml", "markdown"
  ],

  // ── 文件头注释 ────────────────────────────────
  // 是否自动插入/更新文件头（默认关闭）
  "codemaiden.fileHeader.enabled": false,

  // 文件头模板，支持 {filename} {date} {year} {author}
  "codemaiden.fileHeader.template": "// File: {filename}\n// Created: {date}\n",

  // 作者名，用于 {author} 模板变量
  "codemaiden.fileHeader.author": ""
}
```

---

## 项目结构

```
codemaiden-vscode/
├── src/
│   ├── extension.ts      # 插件入口，命令注册，保存钩子
│   ├── cleaner.ts        # 核心清理逻辑，导入排序，文件头
│   ├── lineOps.ts        # 合并行、排序行
│   └── statusBar.ts      # 状态栏管理
├── media/
│   └── icon.png          # 插件图标
├── package.json          # 插件清单，命令、配置项声明
├── tsconfig.json         # TypeScript 编译配置
└── README.md
```

---

## 与原版 CodeMaid 的对比

| 功能 | 原版 CodeMaid (VS) | CodeMaiden (VS Code) |
|------|-------------------|----------------------|
| 删除尾部空白 | ✅ | ✅ |
| 折叠多余空行 | ✅ | ✅ |
| 排序 using / import | ✅ | ✅ |
| 文件头注释 | ✅ | ✅ |
| 合并行 | ✅ | ✅ |
| 排序选中行 | ✅ | ✅ |
| 保存时自动清理 | ✅ | ✅ |
| Spade 代码结构树 | ✅ | 🚧 计划中 |
| 代码成员重排 (StyleCop) | ✅ | 🚧 计划中 |
| McCabe 圈复杂度显示 | ✅ | 🚧 计划中 |
| 构建进度条 | ✅ | ➖ VS Code 内置 |

---

## 致谢

本项目灵感来源于 [Steve Cadwallader](https://github.com/codecadwallader) 开发的 [CodeMaid](https://github.com/codecadwallader/codemaid)——一款拥有超百万下载量的 Visual Studio 开源插件。CodeMaiden 是其面向 VS Code 的精神续作，采用纯 TypeScript 实现，零运行时依赖。

---

## 许可证

[MIT](./LICENSE)
