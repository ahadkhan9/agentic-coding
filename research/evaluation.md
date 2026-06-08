# Evaluation & Benchmarking Plan for Agentic Local Pipelines

To validate the efficiency, reliability, and precision of a zero-overhead local development pipeline, we must establish rigorous metrics and construct benchmark suites that reflect real-world developer behaviors and extreme edge cases.

---

## 1. Quantitative Performance Metrics

We evaluate the pipeline across four dimensions: Token efficiency, Latency, Edit precision, and Failure rates.

```
       +-------------------------------------------------------------+
       |                     EVALUATION METRICS                      |
       +-------------------------------------------------------------+
       |                                                             |
       |  TOKEN REDUCTION                                            |
       |  - Input Token Ratio  = (Optimized / Baseline) Input Tokens |
       |  - Output Token Ratio = (Optimized / Baseline) Out Tokens   |
       |                                                             |
       |  LATENCY REDUCTION                                          |
       |  - Task Execution Time (TET)                                |
       |  - Time to First Token (TTFT)                               |
       |                                                             |
       |  EDIT PRECISION & SYNTAX                                    |
       |  - Patch Application Success Rate (PASR)                    |
       |  - Syntax Integrity Rate (SIR)                              |
       |                                                             |
       |  FAILURE & RECOVERY                                         |
       |  - Iteration Loop Count (ILC)                               |
       |  - Revert / Reset Rate (RRR)                                |
       |                                                             |
       +-------------------------------------------------------------+
```

### A. Token Efficiency
*   **Input Token Reduction**: Target: **>80%** reduction. Measured by comparing total input tokens sent during a task with the baseline (e.g., standard VS Code Copilot without output filters or PageRank maps).
*   **Output Token Reduction**: Target: **>90%** reduction. Measured by tracking output tokens generated using SEARCH/REPLACE blocks vs. full-file rewrites.

### B. Latency Metrics
*   **Task Execution Time (TET)**: The total time from the initial user prompt to task completion (including tests passing).
*   **API Network Lag**: Reduced payload size translates to shorter transfer times and faster LLM response generations.

### C. Edit Precision & Accuracy (headroom Evaluation Framework)
*   **Patch Application Success Rate (PASR)**: The percentage of model-generated SEARCH/REPLACE blocks that apply without parser errors. Target: **>98%**.
*   **Syntax Integrity Rate (SIR)**: The percentage of applied patches that result in syntactically valid code (e.g. no missing brackets or broken structures).
*   **Semantic Integrity / Correctness Check**: Leverage **`headroom`'s evaluation suite** to compare agent success rates on standardized code tasks before and after context compression. This guarantees that a 60–95% reduction in context size does *not* degrade the agent's reasoning capacity or output correctness.

### D. Agent Loop Metrics
*   **Iteration Loop Count (ILC)**: The number of loops an agent spends re-running commands and editing code before completing the task.
*   **Revert/Reset Rate (RRR)**: The frequency with which the middleware rolls back changes via Git due to broken builds or failing tests.

---

## 2. Benchmark Tasks (Real-World Workflows)

We define three standardized tasks to test the pipeline. Each task starts with a cold cache and a git-indexed repository.

### Task A: The Deep-Nested Dependency Edit
*   **Objective**: Find a helper utility in a large project (e.g., 500+ files), add an extra optional parameter, and update its usage in a caller file three directories away.
*   **Expectation**: The PageRank repository map should rank the helper utility high because it has many incoming dependencies. The agent should find it instantly without recursively reading directory structures. The edit must use a SEARCH/REPLACE block.

### Task B: The Compiler Fix-It
*   **Objective**: Introduce a subtle TypeScript compiler error in a service layer. The agent must run the build command, observe the error, and fix the file.
*   **Expectation**: The command wrapper should intercept `tsc`, filter out warning diagnostics, and provide a single error snippet with exact file, line, and message. The agent should fix it in 1 attempt.

### Task C: The Broken Test Clean-Up
*   **Objective**: Break a core integration test that causes cascades of errors across 50 other tests, generating a massive 500KB terminal log.
*   **Expectation**: The dynamic output filter must truncate the logs, retaining only the first failing test signature and its primary stack frame, keeping the context under 1,500 tokens.

---

## 3. Worst-Case Scenarios & Fail-Safes

To ensure the pipeline is robust, it must handle extreme edge cases:

| Worst-Case Scenario | Impact on Standard Agents | Zero-Overhead Fail-Safe Design |
| :--- | :--- | :--- |
| **Infinite Output Logging** (e.g., recursive loops, infinite test suites) | Context window overflow, extreme usage costs, crash. | **Log Throttle**: Intercept output streams. If stdout exceeds 20,000 characters without closing, abort the process and write output to a disk file. Pass only the head/tail summary to the agent. |
| **Repeated Search Loops** (agent searches same directories repeatedly) | Infinite loops, wasting tokens on identical file list inputs. | **Action Deduplicator**: The middleware monitors tool logs. If the agent calls the same search/list command with the same parameters 3 times in a row, intercept and inject a warning: *"System: You have performed this action repeatedly. Use the repository map or active file list to find the code."* |
| **Massive Repositories** (10,000+ files) | Slow symbol indexing, high local CPU/memory usage. | **Incremental Cache**: PageRank maps are computed background-incrementally on file-write events and cached. Git-ignored folders (e.g. `node_modules`, `build/`) are strictly pruned at the system boundary. |
| **Noisy Test Cascades** | Multiple unrelated stack traces drown out the actual issue. | **Heuristic Frame Extractor (`rtk` implementation)**: Parse stack traces. Remove duplicate compiler errors and filter out system libraries (like `.venv/` or `node_modules/`), showing only the first and last local codebase frames. |

---

## 4. Tool-by-Tool Comparison Table

Below is the unified comparative matrix evaluating the entire zero-overhead ecosystem across 7 core metrics (all tools are **local-only**):

| Tool Name | Setup Complexity | Maintenance Status | Platform Support | Performance Impact | Token Savings Potential | Worth Using Now / Watch |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **rtk (Rust Token Killer)** | **Low** | Active | Cross-platform | High (Native Rust) | **Extreme (60%-90% output)** | **Use Now** (Critical CLI proxy) |
| **headroom CodeCompressor** | **Medium** | Active | Cross-platform | Negligible | **High (50%-70% input)** | **Use Now** ( targeted file reads) |
| **headroom SmartCrusher** | **Medium** | Active | Cross-platform | Low | **High (60%-95% JSON)** | **Use Now** (Structured data pruning) |
| **ast-grep (v0.43)** | **Low** | Active | Cross-platform | High (Native Rust) | **Extreme (80%-95% search)** | **Use Now** (Expose structural queries) |
| **Tree-sitter** | **High** | Active | Cross-platform | High (Incremental) | **High (70%-90% chunking)** | **Use Now** (Standard map engine) |
| **Universal Ctags** | **Low** | Active | Cross-platform | Low | **Low-Med (30%-50% tags)** | **Watch** (Superseded by tree-sitter) |
| **Ripgrep (`rg`)** | **Low** | Active | Cross-platform | Negligible | **Med-High (50%-70% search)** | **Use Now** (Standard search backend) |
| **fd** | **Low** | Active | Cross-platform | Negligible | **Med (40%-60% path lists)** | **Use Now** (Narrows directories) |
| **fzf** | **Low** | Active | Cross-platform | Negligible | **Med (30%-50% lists)** | **Use Now** (Helps helper scripts) |
| **comby** | **Low** | Active | Cross-platform | High (OCaml native) | **High (60%-80% edits)** | **Use Now** (Declarative rewrites) |
| **vscode LSP Diagnostics** | **Medium** | Active | Cross-platform | Instant (In-memory) | **Extreme (95%+ vs logs)** | **Use Now** (Memory-based errors) |
| **Path-scoped `.instructions.md`**| **Low** | Active | Cross-platform | Negligible | **High (50%-70% rules)** | **Use Now** (Event-driven prompts) |

---

## 5. "Keep Watching" List (Promising but Unproven)

1.  **Model Context Protocol (MCP) July 2026 Spec**: The upcoming stateless HTTP revision (scheduled for release on July 28, 2026) shifts the protocol to HTTP infrastructure and load balancers, introducing native caching parameters (`ttlMs` and `cacheScope`). This will significantly reduce tool-listing token overhead in distributed agent environments.
2.  **lowfat-ai**: Watching for any public open-sourcing of custom pluggable CLI proxies.
3.  **Local LLM Summarizers**: Watch for ultra-fast, local 1B-3B model integrations inside IDE extensions specifically optimized for rolling history compaction, bypassing API calls entirely.

---

## 6. Monthly Update & Maintenance Strategy

To keep local developer pipelines functional and up-to-date as tools and models evolve:

### A. Tracking & Subscriptions
- **Release Tracking**: Watch GitHub release feeds and changelogs for `ast-grep` (specifically following their new Markdown and ESQuery support), `rtk-ai/rtk`, and `chopratejas/headroom`.
- **IDE Updates**: Monitor VS Code monthly release notes for Copilot features, specifically around custom `.agent.md` YAML properties, path-scoped instructions, and changes to the `/compact` command.

### B. Automated Regression Benchmarking
- **Monthly Run**: Execute the standard suite of Tasks (Task A, B, and C) once a month.
- **Metrics Check**: Measure input/output token reduction ratios and check for any syntax/logical errors introduced by compression algorithms.
- **Validation**: Utilize `headroom`'s evaluation framework to verify that a 70%+ reduction in tool output size does not degrade the agent's task success rate.

### C. Timestamp Verification
- Ensure all tool document summaries are updated with a `last-verified` field to prevent the usage of deprecated command parameters.
- *Last Verified: June 9, 2026 (Local System Time).*


