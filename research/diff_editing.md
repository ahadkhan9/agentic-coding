# Diff-Driven Editing: Structured Patching for AI Coding Agents

When an agent needs to edit a file, the simplest approach is to request the entire new file content. However, this is highly inefficient:
- A 1,000-line file (~4,000 tokens) takes a long time to output, increasing latency and cost.
- Long outputs are prone to truncation and syntax completion errors.
- Unchanged sections of the file can be accidentally altered or degraded by the LLM.

To solve this, modern pipelines implement **diff-driven editing**, where the agent outputs only the precise lines to be modified.

---

## 1. Comparing Edit Formats

AI agents use various formats to represent edits. We compare their reliability and token overhead:

### A. Full-File Rewrite
*   **Format**: The model outputs the entire file from line 1 to EOF.
*   **Overhead**: **Extreme** (100% of file size).
*   **Reliability**: High for small files (<100 lines), but decays rapidly as file size grows.

### B. Line-Number Ranges
*   **Format**: `REPLACE LINE 45-52 WITH <new code>`.
*   **Overhead**: **Extremely Low** (only changed lines).
*   **Reliability**: **Very Low** due to LLM line-tracking math errors and rolling line offsets from concurrent edits.

### C. Unified Diffs (`udiff`)
*   **Format**: Standard unified diff notation (`@@ -12,8 +12,10 @@` followed by `-` and `+` lines).
*   **Overhead**: **Very Low**.
*   **Reliability**: **Medium-Low**. Models struggle with correct hunk header metadata calculations.

### D. SEARCH/REPLACE Blocks (Aider-style)
*   **Format**: Conflict-resolution-style search and replace blocks.
*   **Overhead**: **Low** (changed lines plus 2–5 lines of context).
*   **Reliability**: **High**. Easy for LLMs to copy-paste. Independent of line numbers.

### E. CodeCompressor (headroom-style)
*   **Format**: AST-guided compression of unmodified files, replacing non-essential code blocks with comments/placeholders (e.g., `// ... unchanged function foo() ...`), leaving only the relevant target functions expanded.
*   **Overhead**: **Medium-Low** (30-50% reduction in input token size for read/write files).
*   **Reliability**: **High**. Preserves structural framework while stripping body bloat.

---

## 2. Robust SEARCH/REPLACE Patching & Verification Algorithm

To make SEARCH/REPLACE blocks resilient to minor changes (whitespace variations, comments, concurrent edits) and protect files from syntax damage, the local patching engine must employ a robust five-stage pipeline:

1.  **Exact Matching**: Search the target file for the literal `SEARCH` block. If a single exact match is found, apply the replacement.
2.  **Normalized Matching (Whitespace/Newline Insensitive)**: If exact matching fails, strip all trailing carriage returns (`\r`), normalize tabs/spaces, and remove empty leading/trailing lines in both the `SEARCH` block and the file before matching.
3.  **Fuzzy Matching (Levenshtein Distance)**: If normalized matching fails, use a sliding window over the file lines to find the block with the lowest edit distance. If the similarity is above a threshold (e.g., 90%), apply the patch.
4.  **Ambiguity Guard & Prompt Loop**: If the `SEARCH` block matches multiple locations in the file, abort and return a specific error to the agent: *"Ambiguous SEARCH block: multiple matches found. Please provide more surrounding context lines."*
5.  **AST-Guided Syntax Integrity Verification**: Run a quick local AST parse on the modified file (using `tree-sitter` or local compilers like `tsc` or `py_compile`). If the file has syntax errors (e.g., mismatched braces or syntax tokens), revert the change immediately.
6.  **Git-Native Rollover**: Commit the workspace state before applying the patch. If the patch succeeds but subsequent verification or build/test runs fail, the pipeline executes `git reset --hard HEAD` to restore reliability.


---

## 3. Reference Implementation: Python SEARCH/REPLACE Parser

The script below parses model output containing one or more SEARCH/REPLACE blocks, performs exact and normalized matching, and patches the target files.

```python
import re
import os

class DiffParser:
    # Pattern to match SEARCH/REPLACE blocks
    BLOCK_RE = re.compile(
        r"<<<<<<< SEARCH\n(.*?)\n=======\n(.*?)\n>>>>>>> REPLACE",
        re.DOTALL
    )

    @classmethod
    def apply_patches(cls, file_path: str, model_output: str) -> bool:
        if not os.path.exists(file_path):
            print(f"Error: File {file_path} does not exist.")
            return False

        with open(file_path, 'r', encoding='utf-8') as f:
            file_content = f.read()

        blocks = cls.BLOCK_RE.findall(model_output)
        if not blocks:
            print("No SEARCH/REPLACE blocks found in output.")
            return False

        new_content = file_content
        for search_block, replace_block in blocks:
            # Step 1: Attempt Exact Match
            if search_block in new_content:
                new_content = new_content.replace(search_block, replace_block, 1)
                continue

            # Step 2: Attempt Normalized Match (whitespace/newline normalization)
            normalized_search = cls._normalize_text(search_block)
            match_found = False
            
            # Sliding window to search normalized content
            lines = new_content.splitlines()
            search_lines = search_block.splitlines()
            n_search = len(search_lines)
            
            for i in range(len(lines) - n_search + 1):
                window = "\n".join(lines[i:i + n_search])
                if cls._normalize_text(window) == normalized_search:
                    # Replace this window
                    before = "\n".join(lines[:i])
                    after = "\n".join(lines[i + n_search:])
                    new_content = (before + "\n" + replace_block + "\n" + after).strip()
                    match_found = True
                    break

            if not match_found:
                print(f"Failed to match search block:\n{search_block}")
                return False

        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(new_content)
            
        print(f"Successfully applied {len(blocks)} patches to {file_path}")
        return True

    @staticmethod
    def _normalize_text(text: str) -> str:
        # Lowercase, strip spaces, remove empty lines
        text = text.lower()
        text = re.sub(r'\s+', '', text)
        return text

# Example Usage:
if __name__ == "__main__":
    # Setup test file
    test_file = "app.py"
    with open(test_file, "w") as f:
        f.write("def start():\n    print('Starting...')\n\ndef stop():\n    print('Stopping...')\n")

    agent_output = """
Here is the fix for your start function:
<<<<<<< SEARCH
def start():
    print('Starting...')
=======
def start():
    print('Service is initializing...')
    print('Running background tasks...')
>>>>>>> REPLACE
"""
    DiffParser.apply_patches(test_file, agent_output)
    
    # Read patched file
    with open(test_file, "r") as f:
        print("\nPatched File Content:")
        print(f.read())
        
    # Clean up
    if os.path.exists(test_file):
        os.remove(test_file)
```

---

## 4. Tool-by-Tool Detailed Diff & Patch Reviews

Below are detailed evaluations for structural patching and code-writing tools:

### A. comby
*   **Problem Solved**: Structural search and rewrite bypassing regex limits using templated matching logic (e.g. `:[x]`), allowing agents to perform clean, safe structural rewrites across languages.
*   **IDE/Antigravity Integration**: Run via local shell execution tools or plugged in as a git pre-commit filter.
*   **Setup Complexity**: **Low**. Packaged as a single precompiled binary.
*   **Maintenance Status**: Active. Has become a standard for declarative automated refactoring.
*   **Platform Support**: Native Windows, macOS, Linux.
*   **Performance Impact**: High-speed, written in OCaml, parses trees in memory.
*   **Token Savings**: **High (60% - 80%)**. The agent writes short rewrite rules instead of full function bodies.
*   **Failure Modes**: Can fail if match constraints are underspecified, causing accidental rewrites in similar code blocks.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** for programmatic transformations.

### B. headroom CodeCompressor
*   **Problem Solved**: Prunes the context size of read/write files by replacing unmodified function bodies with placeholder comments, leaving only target functions fully expanded.
*   **IDE/Antigravity Integration**: Intercepts file reads as a local proxy server or integrated Python/TS SDK code.
*   **Setup Complexity**: **Medium**. Requires configuring the proxy middleware or SDK code.
*   **Maintenance Status**: Active (2026).
*   **Platform Support**: Native cross-platform.
*   **Performance Impact**: Minimal parsing overhead, updates file outline views in milliseconds.
*   **Token Savings**: **Medium-High (50% - 70% input savings)** on workspace file reads.
*   **Failure Modes**: If the model requires context from a collapsed function body to edit another, the compression can trigger reasoning failures.
*   **Local-Only**: 100% local (computes compression locally).
*   **Verdict**: **Worth using now** for multi-file contexts.

### C. Git Apply / Patch
*   **Problem Solved**: Standard Unix patching using unified diffs (`.patch` files).
*   **IDE/Antigravity Integration**: Executed natively via terminal commands (`git apply` or `patch`).
*   **Setup Complexity**: **Zero**. Pre-installed in all development shells.
*   **Maintenance Status**: Maintained as part of core git/OS tools.
*   **Platform Support**: Native cross-platform.
*   **Performance Impact**: Near instant execution.
*   **Token Savings**: **Extreme (90%+ output savings)**.
*   **Failure Modes**: LLMs struggle with offset header math (`@@ -12,8 +12,10 @@`), causing frequent merge conflicts or patch rejections if line numbers drift.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** strictly with automated normalization and SEARCH/REPLACE fallbacks.
