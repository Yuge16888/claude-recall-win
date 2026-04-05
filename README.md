# claude-recall-win

> Search and resume Claude Code sessions - Windows Fixed Version

这是 `claude-recall` 的 Windows 修复版本，解决了原始版本在 Windows 上的路径问题。

## 安装方法

### 方法 1：从本地目录安装（推荐）

```bash
npm install -g d:/Claude code/claude-recall-win
```

或者先压缩成 tarball 再安装：

```bash
cd "d:/Claude code/claude-recall-win"
npm pack
npm install -g ./claude-recall-win-1.0.0.tgz
```

### 方法 2：发布到 npm（可选）

如果你想让其他人也能安装，可以发布到 npm：

```bash
cd "d:/Claude code/claude-recall-win"
npm login  # 如果没有 npm 账号
npm publish
```

然后任何人都可以通过以下命令安装：

```bash
npm install -g claude-recall-win
```

## 使用方法

```bash
# 浏览所有会话
claude-recall-win

# 列出会话
claude-recall-win -l

# 按 ID 恢复会话
claude-recall-win -s abc123

# JSON 输出
claude-recall-win -j

# 按项目筛选
claude-recall-win -p my-project
```

## 修复内容

### 1. Windows 路径转换
- 将 Unix 风格路径（如 `/D//Claude/code`）转换为 Windows 风格（如 `D:\Claude\code`）

### 2. 正确的命令执行
- Windows 上使用 `cmd.exe /c` 执行 `claude` 命令，避免 `spawn ENOENT` 错误

### 3. 从 session 文件读取正确路径
- 直接从 JSONL 文件读取 `cwd`，而不是通过编码的项目名计算

## 与原版区别

| 功能 | claude-recall (原版) | claude-recall-win (此版本) |
|------|---------------------|---------------------------|
| Windows 路径 | ❌ 错误 | ✅ 正确 |
| 命令执行 | ❌ ENOENT 错误 | ✅ 正常 |
| 命令名称 | `claude-recall` | `claude-recall-win` |

## 命令说明

```
claude-recall-win - Search and resume Claude Code sessions

Usage:
  claude-recall-win [keyword]          Interactive search with fzf
  claude-recall-win -s <id>            Resume session by ID
  claude-recall-win -l [keyword]       List sessions (no interaction)
  claude-recall-win -j [keyword]       Output as JSON
  claude-recall-win -p <project>       Filter by project name
  claude-recall-win -n <number>        Limit results

Options:
  -s, --session    Find session by ID (exact or prefix match)
  -l, --list       List mode (no fzf)
  -j, --json       JSON output
  -p, --project    Filter by project name
  -n, --limit      Max number of sessions to scan
  -v, --version    Show version
  -h, --help       Show this help
```

## 依赖

- Node.js >= 14
- Claude Code (已安装 `claude` 命令)
- fzf (可选，用于更好的交互体验)

## License

MIT
