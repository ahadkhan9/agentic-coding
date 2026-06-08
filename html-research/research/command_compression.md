# Command-Output Compression for AI Coding Agents

AI agents frequently execute terminal commands (like tests, builds, linting, git) and read their outputs to check for success or debug errors. However, raw terminal outputs are verbose, containing repetitive trace messages, style colors (ANSI codes), loading bars, and duplicate stack frames. This document details how to intercept and compress these outputs for minimal token consumption using proxies like **`rtk` (Rust Token Killer)** and **`headroom` (featuring `SmartCrusher`)**.

---

## 1. Comparing Output Formats: Human vs. Machine

Agents do not need the pretty printing, ANSI escape sequences, or visual layouts designed for humans. Instead, they require structural precision. Modern workflows use automated wrappers or proxies to achieve this compression.

| Tool / Output | Raw/Human-Readable Output (Verbose) | Compressed/Proxy Format (Compact) | Compression Mechanism | Token Savings |
| :--- | :--- | :--- | :--- | :--- |
| **Git Status** | Explanations of how to stage/unstage files, branch status, untracked hints (100–300 words). | `git status --porcelain` (Minimal status flags + file paths). | Intercepted via `rtk` to force porcelain flags. | **85% - 90%** |
| **Git Diff** | Full diff with unchanged surrounding context lines, metadata headers, and permissions. | Modified hunks only, stripping unmodified surrounding context lines. | `rtk` diff-parser or `headroom` CodeCompressor. | **60% - 80%** |
| **Linters (ESLint)** | Multi-line terminal grids, colorful file headers, summaries, and warning explanations. | Compact JSON output or regex-extracted line formats: `[file]:[line]:[col] - [msg]`. | Configured formatting (`eslint --format unix`). | **75% - 90%** |
| **JSON API / Logs** | Verbose nested objects, null values, repetitive keys, and metadata headers. | Stripped and schema-collapsed JSON object maps. | `headroom`'s **`SmartCrusher`** (recursive tree compressor). | **60% - 95%** |
| **Compilers (tsc, cargo)** | Complex multi-line diagnostics, code frame echoes, error code documentation links. | Stripped regex maps listing only error messages and source coordinates. | Direct regex piping or VS Code memory LSP diagnostics hook. | **70% - 85%** |
| **Test Runners (Jest, pytest)** | Progress bars, pass lists, full stack traces with node_modules internals, raw diff blocks. | Filtered trace showing the failing test name, error message, and first user-code stack frame. | `rtk` trace cleanup (stripping vendor frames). | **80% - 95%** |

---

## 2. Command-Specific Compression Tools & Strategies

### A. Rust Token Killer (`rtk`) - CLI Proxy
`rtk` is a single, zero-dependency Rust binary that functions as a transparent CLI proxy in local workspaces:
1.  **Command Interception**: When the agent spawns shell processes, `rtk` intercepts arguments. For example, if the agent runs `git status`, `rtk` transparently maps it to `git status --porcelain`.
2.  **Output Sanitization**: It strips ANSI escape codes (`\x1b\[[0-9;]*[mK]`) automatically.
3.  **Trace Compaction**: It parses stack traces from test runners like pytest, Jest, and Cargo. It scans line-by-line and drops frames from standard/external libraries (`.venv/`, `node_modules/`, `/rustc/`), keeping only source frames and error signatures.

### B. Headroom `SmartCrusher` - JSON Compression
LLMs waste enormous context reading verbose JSON payloads. Headroom's `SmartCrusher` solves this via recursive tree compaction:
- **Null & Empty Pruning**: Drops keys with `null`, `[]`, or `{}` values.
- **Array Summarization**: Truncates long arrays (e.g. `[1..100]`) to the first 3 items and adds a count tag: `[item1, item2, item3, "... +97 items omitted" ]`.
- **String Truncation**: Limits long descriptive string fields to 150 characters, preserving key identifiers and structural schemas.

### C. Linters & Compilers
When ESLint runs on 5 files, it can produce 1,000 tokens of warning messages and decorative output.
**Optimized Strategy:** Instruct ESLint to run with `--format unix` or `--format json`, then strip out warning lines if only errors are requested, or extract just the core messages.

```bash
eslint src/ --format unix
# Output: src/utils.js:12:5: String must use singlequote. [Error/semi]
```

### D. Build & Test Runners
Compilers like webpack, Vite, or cargo build output extensive log lines during compilation. Test runners like Jest print full stack traces.
To compress:
1. **Strip ANSI Escape Codes**: Remove characters matching terminal styling regexes.
2. **Compress Stack Traces**: Stack traces frequently pass through vendor directories. Filter out all lines matching these patterns to keep only the developer's source files.
3. **Truncate Long Success Outputs**: If a test suite succeeds, the agent only needs `PASS (24 tests in 2.1s)`. It does not need the name of every single passing test.

---

## 3. Reference Implementation: Python Command Wrapper

The following script, `agent_cmd_runner.py`, intercepts terminal execution, strips formatting, extracts key errors, and filters out boilerplate. It can be run locally or integrated as a tool inside an MCP server.

```python
#!/usr/bin/env python3
import sys
import subprocess
import re

ANSI_ESCAPE = re.compile(r'\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])')

# Redundant trace patterns to discard
NOISE_PATTERNS = [
    r'node_modules',
    r'site-packages',
    r'dist-packages',
    r'\.venv',
    r'  \(use "git ', # Git hints
    r'Updating files:',
]

def clean_output(text: str) -> str:
    # 1. Strip ANSI color/style codes
    cleaned = ANSI_ESCAPE.sub('', text)
    
    # 2. Filter out noisy lines
    lines = cleaned.splitlines()
    filtered_lines = []
    for line in lines:
        if any(re.search(pattern, line) for pattern in NOISE_PATTERNS):
            continue
        filtered_lines.append(line)
        
    return "\n".join(filtered_lines)

def run_command(command: list) -> dict:
    try:
        # Check for command-specific optimizations
        if command[0] == "git" and "status" in command and "--porcelain" not in command:
            # Force porcelain mode for status
            command = [c for c in command if c != "status"]
            command.extend(["status", "--porcelain"])
        
        result = subprocess.run(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=60
        )
        
        stdout_clean = clean_output(result.stdout)
        stderr_clean = clean_output(result.stderr)
        
        # Max output threshold (e.g., 2000 chars) to prevent extreme context expansion
        max_chars = 3000
        if len(stdout_clean) > max_chars:
            stdout_clean = stdout_clean[:max_chars] + f"\n\n[... TRUNCATED {len(stdout_clean) - max_chars} CHARACTERS OF STDOUT ...]"
            
        if len(stderr_clean) > max_chars:
            stderr_clean = stderr_clean[:max_chars] + f"\n\n[... TRUNCATED {len(stderr_clean) - max_chars} CHARACTERS OF STDERR ...]"

        return {
            "exit_code": result.returncode,
            "stdout": stdout_clean.strip(),
            "stderr": stderr_clean.strip()
        }
    except Exception as e:
        return {
            "exit_code": -1,
            "stdout": "",
            "stderr": f"Execution failed: {str(e)}"
        }

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: agent_cmd_runner.py <command> [args...]")
        sys.exit(1)
    
    res = run_command(sys.argv[1:])
    print(f"--- EXIT CODE: {res['exit_code']} ---")
    if res['stdout']:
        print("--- STDOUT ---")
        print(res['stdout'])
    if res['stderr']:
        print("--- STDERR ---")
        print(res['stderr'])
```

---

## 4. IDE Integration: VS Code Diagnostics Hook

In VS Code (and IDEs running Antigravity), parsing terminal logs is often a redundant task. The IDE already parses compiling/linting diagnostics.

Instead of running a build and capturing stdout, a VS Code extension agent can directly query the **VS Code Language Server Protocol (LSP) diagnostics manager**:

```typescript
// VS Code Extension API Hook
import * as vscode from 'vscode';

export function getWorkspaceErrors(): Array<any> {
    const diagnostics = vscode.languages.getDiagnostics();
    const errorSummary: Array<any> = [];

    for (const [uri, fileDiagnostics] of diagnostics) {
        // Filter out warnings/info if we only care about compiler errors
        const errorsOnly = fileDiagnostics.filter(
            d => d.severity === vscode.DiagnosticSeverity.Error
        );

        if (errorsOnly.length > 0) {
            errorSummary.push({
                file: vscode.workspace.asRelativePath(uri),
                errors: errorsOnly.map(e => ({
                    line: e.range.start.line + 1,
                    col: e.range.start.character + 1,
                    message: e.message,
                    source: e.source || 'LSP'
                }))
            });
        }
    }
    return errorSummary;
}
```

### Benefits of the IDE Diagnostic Hook:
*   **Zero Token Waste**: The agent receives a clean, pre-parsed JSON list of compiler errors with precise lines and files.
*   **Instant Update**: Re-running full project builds is unnecessary; the language server updates diagnostics in the background as the developer or agent modifies files.

---

## 5. Tool-by-Tool Detailed Command & Output Compression Reviews

Below are detailed evaluations for command logging, CLI proxies, and structured text compression:

### A. rtk (Rust Token Killer)
*   **Problem Solved**: Strips ANSI escape codes, removes standard library frames from stack traces (e.g. `node_modules`, `.venv`), and collapses verbose test success outputs to prevent context overflow from commands.
*   **IDE/Antigravity Integration**: Seamlessly intercepts terminal calls as a CLI wrapper. Can be run inside Antigravity SDK workflows.
*   **Setup Complexity**: **Low**. Precompiled Rust binary, requires zero runtimes.
*   **Maintenance Status**: Active.
*   **Platform Support**: Native Windows, macOS, Linux.
*   **Performance Impact**: Near zero. Intercepts streams in memory.
*   **Token Savings**: **Extreme (60% - 90% savings)** on raw terminal outputs.
*   **Failure Modes**: If a user source file path accidentally contains keywords like "node_modules", its frames might be incorrectly stripped.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now**.

### B. headroom SmartCrusher
*   **Problem Solved**: Compresses large structured JSON blobs, API logs, and database queries by pruning null fields, truncating long strings, and summarizing array elements.
*   **IDE/Antigravity Integration**: Integrates as a transparent proxy server or as a Python/JS SDK library in custom agent tools.
*   **Setup Complexity**: **Medium**. Requires importing the package and setting up schema rules.
*   **Maintenance Status**: Active.
*   **Platform Support**: Native cross-platform.
*   **Performance Impact**: Low memory traversal.
*   **Token Savings**: **High (60% - 95% savings)** on structured response outputs.
*   **Failure Modes**: Aggressive string truncation can remove vital identifiers if schemas aren't properly mapped.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** for data-heavy pipelines.

### C. vscode.languages.getDiagnostics (LSP Hook)
*   **Problem Solved**: Bypasses the need to spawn terminal compilation shells (e.g. `tsc` or `cargo build`) to detect codebase errors, allowing immediate diagnostic queries.
*   **IDE/Antigravity Integration**: Queries VS Code extension API host natively. Can be served via Model Context Protocol standard resources.
*   **Setup Complexity**: **Medium**. Requires running within an active IDE session; cannot be used in bare CLI environments.
*   **Maintenance Status**: Extremely active. Maintained as a core VS Code extension API.
*   **Platform Support**: Cross-platform.
*   **Performance Impact**: Near instant (1ms retrieval of active LSP cached memory).
*   **Token Savings**: **Extreme (90%+)** compared to full compiler logs.
*   **Failure Modes**: Out of sync if the language server crashes or has indexing lag.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** for any IDE-based agent.

