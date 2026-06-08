# Pipeline Architecture, VS Code Integration, and Implementation Roadmap

This document presents the overall reference architecture, details on VS Code/Antigravity integration, a phased development roadmap, and our final recommendations.

---

## 1. Reference Architecture

The zero-overhead local development pipeline functions as an intermediary layer between the AI Agent, the IDE, and the filesystem. It exposes its capabilities via the **Model Context Protocol (MCP)** and integrates programmatically through **Antigravity SDK Lifecycle Hooks** (*Decide*, *Transform*, *Inspect*).

```mermaid
sequenceDiagram
    autonumber
    actor Developer
    participant Agent as "AI Agent (Gemini 3.5 Flash)"
    participant IDE as "IDE / Antigravity Host"
    participant Hook as "SDK Hooks (Decide/Transform)"
    participant Tools as "Local Tools (rtk / headroom / ast-grep)"
    participant FS as "Local Filesystem & Git"

    Developer->>IDE: "Request task (e.g., Run tests and refactor auth)"
    IDE->>Hook: Retrieve Workspace Context
    Note over Hook: Transform Hook triggers: Runs ast-grep & PageRank mapping
    Hook->>Tools: Query code structures & PageRank Map
    Tools-->>Hook: "1K token compact skeletal map (Aider style)"
    Hook-->>IDE: Sanitized & compact context
    IDE->>Agent: Send Prompt + Skeletal Map
    Agent->>IDE: "Tool Call: run tests"
    
    IDE->>Hook: Trigger Tool Invocation
    Note over Hook: "Decide Hook: Validate tool permission (allow=True)"
    Hook->>Tools: Execute command via rtk CLI proxy
    Tools->>FS: Spawn test runner process
    FS-->>Tools: "Verbose output logs (500KB Jest / pytest traces)"
    Note over Tools: rtk strips ANSI colors & node_modules frames
    Tools-->>Hook: "Compressed logs (1.2KB)"
    Note over Hook: Transform Hook: Truncate success details
    Hook-->>IDE: Compact tool response to send to LLM
    IDE->>Agent: Send compressed test output
    Agent->>IDE: Complete task confirmation
    IDE->>Developer: Display task output & structured Artifact
```

---

## 2. VS Code & Antigravity Extension Integration

Rather than executing as a separate CLI daemon, the zero-overhead middleware is best packaged as a **VS Code extension** or built directly into **Antigravity**.

### Key IDE Integration Hooks:
1.  **Workspace File Watcher (`vscode.workspace.createFileSystemWatcher`)**:
    Detects file additions, deletions, or edits. Triggers background incremental updates to the repository symbol graph and PageRank cache.
2.  **Diagnostics Monitor (`vscode.languages.onDidChangeDiagnostics`)**:
    Instead of executing terminal compiles (e.g. `npm run build`), the extension monitors current compiler and linter diagnostics. If the agent asks "Are there any compile errors?", the extension reads the active diagnostics directly from VS Code's editor memory in 1 millisecond with **zero shell overhead**.
3.  **Terminal Interceptor**:
    Captures command executions triggered inside the terminal. If the agent requests shell execution, the extension wraps the execution in a custom node script, filters stdout, and saves the full uncompressed log to a local hidden workspace folder (`.vscode/.agent_logs/`).
4.  **Embedded MCP Server**:
    The extension starts a lightweight stdio or WebSocket-based MCP server. When an agent (like GitHub Copilot Chat or Antigravity's core system) connects, the extension exposes:
    - `tools`: `apply_search_replace`, `run_optimized_command`, `get_compilation_errors`.
    - `resources`: `mcp://workspace/repomap` (returns the PageRank map), `mcp://workspace/session_state` (returns `.agent_state.json`).

---

## 3. Phased Implementation Roadmap

We propose a four-phase rollout to build the zero-overhead pipeline, moving from high-ROI core components to visual IDE integrations.

```
+-------------------------------------------------------------------------+
|                       IMPLEMENTATION ROADMAP                            |
+-------------------------------------------------------------------------+
|                                                                         |
|  PHASE 1: Core Editing & CLI Compression (Weeks 1-2)                    |
|  - Implement SEARCH/REPLACE block patching with syntax integrity checks.|
|  - Integrate `rtk` (Rust Token Killer) for transparent CLI proxies.     |
|  - Set up Git-native rollbacks on command/compilation failures.         |
|                                                                         |
|  PHASE 2: Session Compaction & State File (Weeks 3-4)                   |
|  - Define .agent_state.json structure for subagent coordination.        |
|  - Implement path-scoped `.instructions.md` with YAML glob filters.     |
|  - Hook manual `/compact` and token fill indicator listeners.           |
|                                                                         |
|  PHASE 3: Symbol Mapping & PageRank (Weeks 5-6)                         |
|  - Integrate `ast-grep` (v0.43) for query-first structural navigation.  |
|  - Implement Aider-style PageRank mapping with binary-search packing.   |
|  - Cache symbol graphs background-incrementally on file edit events.    |
|                                                                         |
|  PHASE 4: SDK Hooks & Embedded MCP Server (Weeks 7-8)                   |
|  - Implement Antigravity SDK Decide, Transform, and Inspect hooks.       |
|  - Expose tools and resources via Linux Foundation MCP standard.        |
|  - Connect memory-based diagnostics to bypass compilation shells.        |
|                                                                         |
+-------------------------------------------------------------------------+
```

---

## 4. Final Recommendation: What to Build First

To maximize immediate velocity and minimize token waste, we recommend building **Phase 1 first**.

*   **Why?**: Over 60% of all agent latency and token cost is spent on writing out full files. Implementing **SEARCH/REPLACE patching** and forcing your agent to use it will immediately cut developer response wait times by **80% or more**, while reducing costs by an order of magnitude.
*   **Next Step**: Hook the `rtk` Rust CLI proxy into your environment to filter command verbosity. Once local command compression and the patch parser are proven in the workspace, add the repository mapper and state-file memory structures in Phase 2 & 3.
*   **IDE Delivery**: Expose the pipeline as an embedded Model Context Protocol (MCP) server or register it as an SDK lifecycle plug-in in Antigravity. By aligning with standardized specifications, your local middleware will remain universally compatible as underlying models evolve.

