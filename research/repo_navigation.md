# Repository Navigation Without File Dumping: Repo Mapping Architecture

AI agents require codebase-wide context to find the right files to read and write. Simply dumping all files into the prompt runs into context limits, creates high latency, and leads to LLM confusion. A **repository map (repo map)** acts as a skeletal outline of the codebase, enabling the agent to understand structure, imports, and definitions with minimal token consumption.

---

## 1. Zero-Dependency vs. Parser-Based Extraction

To generate a repo map, we must extract symbols (classes, methods, functions) and their relations. We compare primary tools and parsing tiers:

### Tool-by-Tool Comparison for Symbol Mapping

| Tool | Primary Use Case | Logic Base | Token Savings / Context Focus | Platform Support | Setup Complexity | Recommendation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Universal Ctags** | Fast, lightweight symbol indexing. | Regex & Parser hybrid (lexical). | **Low-Medium**: Finds symbol lines but lacks relation mapping. | Linux, macOS, Windows (native binary). | **Low**: Single executable, precompiled binaries available. | Use only as a fallback in low-resource environments. |
| **Tree-sitter** | High-fidelity Concrete Syntax Tree (CST) parsing. | Complete syntax tree generator. | **High**: Semantic chunking boundaries prevent parsing invalid sub-functions. | Cross-platform (needs compiled native grammars). | **Medium-High**: Requires compiler tools (`node-gyp` or C/C++ compile step). | Standard choice for generating core codebase dependency maps. |
| **ast-grep** (v0.43) | Structural search, linting, and AST rewriting. | Abstract Syntax Tree (AST) pattern queries. | **Extreme**: Allows the agent to query structural selectors instead of reading files. | Cross-platform (Rust binary, zero-dependency). | **Low**: Single Rust binary, instantly runnable. | Highly recommended tool to expose to agents for structural queries. |

### Tiered Parser Details:

*   **Tier 1: Regex-Based (Universal Ctags or custom regex)**: Matches patterns line-by-line. Extremely fast but prone to comment false positives.
*   **Tier 2: Built-in Language ASTs (Python `ast`, TS Compiler API)**: Uses native runtime parsers. No native binaries to build, but requires a separate runtime per language.
*   **Tier 3: Tree-sitter (High Fidelity)**: Incremental compilation (updates in milliseconds on edit). Standardized across Aider and GitHub Copilot.
*   **Tier 4: VS Code LSP Diagnostics & Symbols**: Leverages VS Code's active Language Server memory directly, bypassing local indexing files entirely.
*   **ast-grep (v0.43, May 2026 update)**: Added official support for searching and transforming Markdown files and integrated ESQuery-style selectors into the CLI. Exposing `ast-grep` as a tool lets the agent search codebase structures (e.g. `sg -p 'class $A extends $B'`) without reading source code.

---

## 2. Graph Ranking: The PageRank & Binary-Search Packing Optimization

A raw symbol listing of a large codebase can still be tens of thousands of lines long. We construct a **Directed Dependency Graph** to select the most relevant tokens:
1.  **Nodes**: Source files and high-level symbols.
2.  **Edges**: Imports and call relationships (e.g., if `fileA.py` imports `functionX` from `fileB.py`, an edge is created from `fileA.py` to `fileB.py` and `functionX`).
3.  **PageRank algorithm**: We run PageRank over the graph. Files and symbols that are heavily imported/called get higher PageRank scores.

### Aider's Binary-Search Token Packing
To fit a specific target budget (e.g., **1,000 tokens** default), modern agents use a **binary-search packing algorithm**:
- It estimates the token size of the map for various PageRank score cutoffs.
- It performs a binary search on the PageRank threshold to find the exact cutoff value that includes the maximum possible number of highly ranked symbols *without* exceeding the configured token budget.
- This ensures the LLM receives the densest possible structural map, omitting obscure leaves while preserving core files.

---

## 3. Tool-by-Tool Detailed Search & Navigation Reviews

Below are detailed evaluations for the primary repository navigation and symbol indexing tools:

### A. ast-grep (v0.43, May 2026 Release)
*   **Problem Solved**: Eliminates regex search noise by allowing agents to query codebase structures natively using abstract syntax nodes (e.g. `sg -p 'class $A extends $B'`) and ESQuery-style selectors.
*   **IDE/Antigravity Integration**: Integrates via standard CLI tools or as a Model Context Protocol (MCP) server. Exposes rules directly to agents.
*   **Setup Complexity**: **Low**. Packaged as a single precompiled Rust binary.
*   **Maintenance Status**: Extremely active. Major updates in mid-2026 added Markdown structure search and LSP diagnostics.
*   **Platform Support**: Native Windows, macOS, Linux.
*   **Performance Impact**: High performance. Searches syntax trees in parallel.
*   **Token Savings**: **Extreme (80% - 95%)**. The agent queries exact nodes rather than reading whole source files.
*   **Failure Modes**: Fails if target code has severe syntax errors preventing AST generation.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now**. Expose it as a core tool.

### B. Tree-sitter
*   **Problem Solved**: Generates concrete syntax trees (CST) incrementally, serving as the high-fidelity foundation for code-chunking, dependency maps, and outline queries.
*   **IDE/Antigravity Integration**: Used natively within VS Code's editor host and Antigravity's co-trained Gemini harness.
*   **Setup Complexity**: **Medium-High**. Requires compile tools (`node-gyp` or native C/C++ compilers) to build bindings and individual language grammars.
*   **Maintenance Status**: Active. Industry standard.
*   **Platform Support**: Cross-platform.
*   **Performance Impact**: Incremental parsing ensures modifications are compiled in milliseconds.
*   **Token Savings**: **High (70% - 90%)**. Allows the system to prune function bodies and send only signatures.
*   **Failure Modes**: Parses can lose precision on files with mixed languages if boundaries are unclear.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** as the indexing engine.

### C. Universal Ctags
*   **Problem Solved**: Extracts symbol definitions and line references to build flat "tag files".
*   **IDE/Antigravity Integration**: Run via shell script wrappers or standalone tag-reader tools.
*   **Setup Complexity**: **Low**. Single prebuilt binary execution.
*   **Maintenance Status**: Semi-active. Traditional indexing fallback.
*   **Platform Support**: Native Windows, macOS, Linux.
*   **Performance Impact**: Fast and uses minimal RAM.
*   **Token Savings**: **Low-Medium (30% - 50%)**. Offers a simple table of contents, but lacks graph-based import tracking.
*   **Failure Modes**: Prone to matching declarations inside comments, strings, or dead code.
*   **Local-Only**: 100% local.
*   **Verdict**: **Watch list**. Superseded by tree-sitter for modern AI agents.

### D. Ripgrep (`rg`)
*   **Problem Solved**: Scans code directories for text patterns at high speed.
*   **IDE/Antigravity Integration**: The core search backend for VS Code search and custom agents.
*   **Setup Complexity**: **Low**. Single Rust binary.
*   **Maintenance Status**: Active.
*   **Platform Support**: Native cross-platform.
*   **Performance Impact**: Negligible CPU footprint.
*   **Token Savings**: **Medium-High (50% - 70%)**. Narrows down target file sets so the agent doesn't scan the entire repository.
*   **Failure Modes**: Can overwhelm the model with line results if query filters are too broad.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** for text-based discovery.

### E. fd
*   **Problem Solved**: Fast directory navigation. Automatically respects `.gitignore` rules to prevent index contamination.
*   **IDE/Antigravity Integration**: Directly wrapped as a tool (e.g. `find_files`) inside agent environments.
*   **Setup Complexity**: **Low**. Native Rust executable.
*   **Maintenance Status**: Active.
*   **Platform Support**: Cross-platform.
*   **Performance Impact**: Instant folder walks.
*   **Token Savings**: **Medium (40% - 60%)**. Prevents sending massive file paths (like `node_modules` or `.git`) to the agent context.
*   **Failure Modes**: Does not read file contents.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** for listing files.

### F. fzf (Fuzzy Finder)
*   **Problem Solved**: Fuzzy lists filter logic.
*   **IDE/Antigravity Integration**: Integrated in shell utilities; can filter lists in agent scripts.
*   **Setup Complexity**: **Low**. Go binary.
*   **Maintenance Status**: Active.
*   **Platform Support**: Cross-platform.
*   **Performance Impact**: Low memory footprint.
*   **Token Savings**: **Medium (30% - 50%)**. Enables local middleware to select paths before prompt loading.
*   **Failure Modes**: Requires scripting options (`-f` query) for automation, otherwise hangs waiting for interactive stdin.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now** inside helper scripts.

---

## 4. Reference Implementation: Python-Based Zero-Dependency Parser & PageRank Mapper

The following Python script reads a directory of Python files, extracts class/function definitions and imports using regex/AST, constructs a dependency graph, ranks them via a simplified PageRank, and prints a compact repo map.

```python
import os
import re
from collections import defaultdict

# Simple Regex patterns for Python symbol extraction
IMPORT_RE = re.compile(r'^(?:from\s+([\w\.]+)\s+import|import\s+([\w\.,\s]+))')
CLASS_RE = re.compile(r'^class\s+(\w+)(?:\(([^)]+)\))?:')
DEF_RE = re.compile(r'^def\s+(\w+)\(([^)]*)\):')

class CodebaseMapper:
    def __init__(self, root_dir):
        self.root_dir = root_dir
        self.symbols = defaultdict(list)    # file -> list of symbols
        self.dependencies = defaultdict(set) # file -> set of files it depends on
        self.pagerank_scores = {}

    def extract_symbols_and_imports(self):
        for root, _, files in os.walk(self.root_dir):
            for file in files:
                if file.endswith('.py'):
                    rel_path = os.path.relpath(os.path.join(root, file), self.root_dir)
                    self._parse_file(os.path.join(root, file), rel_path)

    def _parse_file(self, abs_path, rel_path):
        with open(abs_path, 'r', encoding='utf-8', errors='ignore') as f:
            for line_idx, line in enumerate(f, 1):
                # Check imports
                imp_match = IMPORT_RE.match(line)
                if imp_match:
                    parts = imp_match.groups()
                    target = parts[0] or parts[1]
                    if target:
                        # Guess imported file path
                        module_guess = target.replace('.', '/').strip() + '.py'
                        self.dependencies[rel_path].add(module_guess)
                    continue

                # Check classes
                cls_match = CLASS_RE.match(line)
                if cls_match:
                    name = cls_match.group(1)
                    self.symbols[rel_path].append(f"  class {name} (Line {line_idx})")
                    continue

                # Check functions
                def_match = DEF_RE.match(line)
                if def_match:
                    name = def_match.group(1)
                    self.symbols[rel_path].append(f"    def {name} (Line {line_idx})")

    def compute_pagerank(self, iterations=10, d=0.85):
        # Initialize scores uniformly
        all_files = list(self.symbols.keys())
        if not all_files:
            return
        
        N = len(all_files)
        self.pagerank_scores = {f: 1.0 / N for f in all_files}

        for _ in range(iterations):
            new_scores = {f: (1.0 - d) / N for f in all_files}
            for file in all_files:
                deps = self.dependencies[file]
                # Filter dependencies that actually exist in our project
                valid_deps = [dep for dep in deps if dep in self.pagerank_scores]
                if not valid_deps:
                    # Distribute score equally to all files if no outbound links
                    for f in all_files:
                        new_scores[f] += d * self.pagerank_scores[file] / N
                else:
                    for dep in valid_deps:
                        new_scores[dep] += d * self.pagerank_scores[file] / len(valid_deps)
            self.pagerank_scores = new_scores

    def render_map(self, max_tokens=1500) -> str:
        # Sort files by PageRank score
        sorted_files = sorted(self.pagerank_scores.items(), key=lambda x: x[1], reverse=True)
        
        output = []
        token_count = 0
        
        for file, score in sorted_files:
            file_header = f"\n=== FILE: {file} (Rank: {score:.4f}) ==="
            output.append(file_header)
            
            # Approximate token counting (4 chars = 1 token)
            token_count += len(file_header) // 4
            
            for symbol in self.symbols[file]:
                symbol_line = symbol
                if token_count > max_tokens:
                    output.append("... [Budget Exceeded] ...")
                    return "\n".join(output)
                
                output.append(symbol_line)
                token_count += len(symbol_line) // 4
                
        return "\n".join(output)

if __name__ == "__main__":
    mapper = CodebaseMapper(".")
    mapper.extract_symbols_and_imports()
    mapper.compute_pagerank()
    print(mapper.render_map())
```

---

## 5. Hooking Into VS Code Workspace Symbol Providers

For a VS Code extension (such as Antigravity), we can query workspace symbols dynamically without writing a parser. Here is the TS code to fetch and compress workspace-wide symbols:

```typescript
import * as vscode from 'vscode';

export async function generateVSCodeRepoMap(): Promise<string> {
    // Empty query matches all workspace symbols
    const symbols = await vscode.commands.executeCommand<vscode.SymbolInformation[]>(
        'vscode.executeWorkspaceSymbolProvider',
        ''
    );

    if (!symbols) return '';

    // Group symbols by relative file path
    const fileSymbols = new Map<string, vscode.SymbolInformation[]>();
    for (const sym of symbols) {
        const relPath = vscode.workspace.asRelativePath(sym.location.uri);
        if (!fileSymbols.has(relPath)) {
            fileSymbols.set(relPath, []);
        }
        fileSymbols.get(relPath)!.push(sym);
    }

    // Format output compactly
    let mapText = '';
    for (const [file, syms] of fileSymbols.entries()) {
        mapText += `\n${file}\n`;
        // Keep only top-level symbols (Classes, Functions, Methods)
        const relevantSyms = syms.filter(s => 
            s.kind === vscode.SymbolKind.Class || 
            s.kind === vscode.SymbolKind.Interface || 
            s.kind === vscode.SymbolKind.Function || 
            s.kind === vscode.SymbolKind.Method
        );

        for (const sym of relevantSyms) {
            const indent = sym.kind === vscode.SymbolKind.Method ? '  ' : '';
            mapText += `${indent}${sym.name} (Line ${sym.location.range.start.line + 1})\n`;
        }
    }
    return mapText;
}
```

This VS Code integration leverages the IDE's built-in symbol cache, bypassing the need to install or run Python/tree-sitter dependencies.
