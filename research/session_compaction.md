# Session Compaction & State Preservation Architecture

In long-running local development sessions, agents accumulate thousands of tokens in history. If this context is not actively managed:
1.  **Context Exhaustion**: The agent hits the LLM's context window limit.
2.  **Context Rot / Drift**: The agent becomes distracted by past debug cycles or outdated code shapes and fails to follow the current instructions.
3.  **Cost and Latency**: Each message requires re-processing the entire chat history, slowing down responses.

We resolve these challenges in 2026 using **Session Compaction** via a local state file, context-summarization windows, and **glob-scoped instruction filters**.

---

## 1. Split-Memory Architecture & Glob-Scoped Instruction Scaffolding

To keep active context windows small, we split instructions and memory into narrow, event-driven zones:

### Path-Scoped Instruction Files (`.instructions.md`)
Rather than injecting a global, multi-kilobyte repository instruction file (like `.github/copilot-instructions.md`) into every message, modern environments support path-scoped rules. By placing a local `.instructions.md` file in subdirectories, we define instructions that only load when targeted:
*   **YAML Glob Matching**:
    ```yaml
    ---
    applyTo: "src/services/**/*.ts"
    ---
    - Always use async/await for database operations.
    - Wrap call frames in try/catch blocks.
    ```
*   **Result**: The IDE/agent only appends these tokens when the active file matching the glob is edited or read, preventing context waste on unrelated files (e.g. tests, frontend code).

### Memory Zones
We divide state into three distinct memory zones:

```
+-------------------------------------------------------------------------+
|                               MEMORY ZONES                              |
+-------------------------------------------------------------------------+
|                                                                         |
|  1. ACTIVE CONTEXT (Sent to LLM every turn)                             |
|     - Current user instruction + path-scoped `.instructions.md`         |
|     - Last 2-3 tool invocation outputs (e.g. cleaned by `rtk`)          |
|     - Compact State Summary (from Disk)                                 |
|                                                                         |
|  2. PASSIVE DISK STATE (Stored in local `.agent_state.json` / git)      |
|     - Complete task checklist (TO-DO list)                              |
|     - Historical summaries of completed sub-tasks                       |
|     - Cache of read files & symbol locations                            |
|     - Git tracking pointers (shas, branch info)                         |
|                                                                         |
|  3. NEVER RE-SENT (Stored only in local logs/backups)                   |
|     - Raw stdout/stderr of previous build/lint commands                 |
|     - Full file contents of previously read files                       |
|     - Detailed conversation history beyond the active sliding window   |
|                                                                         |
+-------------------------------------------------------------------------+
```

---

## 2. Compact State-File Schema (`.agent_state.json`)

To preserve state across chat clears or long breaks, the middleware maintains a JSON state file in the project root. The agent and VS Code extension read and write to this file to align state.

### JSON Schema Specification:

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "AgentSessionState",
  "type": "object",
  "properties": {
    "session_id": { "type": "string" },
    "workspace_root": { "type": "string" },
    "last_updated": { "type": "string", "format": "date-time" },
    "current_goal": { "type": "string" },
    "git_commit_anchor": { "type": "string" },
    "tasks": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": "string" },
          "description": { "type": "string" },
          "status": { "type": "string", "enum": ["todo", "in_progress", "completed", "failed"] },
          "notes": { "type": "string" }
        },
        "required": ["id", "description", "status"]
      }
    },
    "history_summary": {
      "type": "string",
      "description": "A recursively compiled summary of what has been accomplished in this session so far."
    },
    "file_registry": {
      "type": "array",
      "description": "Cache of files the agent has read or modified, preventing unnecessary reads.",
      "items": {
        "type": "object",
        "properties": {
          "relative_path": { "type": "string" },
          "last_known_hash": { "type": "string" },
          "role_in_task": { "type": "string" }
        },
        "required": ["relative_path", "last_known_hash"]
      }
    }
  },
  "required": ["session_id", "workspace_root", "current_goal", "tasks", "history_summary"]
}
```

### Example Instance:
```json
{
  "session_id": "c7c58021-d0da-4077",
  "workspace_root": "/home/ahad/Documents/Agentic Coding",
  "last_updated": "2026-06-09T05:00:00Z",
  "current_goal": "Implement JWT authentication in user service",
  "git_commit_anchor": "a1b2c3d4e5f6",
  "tasks": [
    { "id": "task_1", "description": "Install jsonwebtoken dependency", "status": "completed" },
    { "id": "task_2", "description": "Create auth middleware", "status": "completed", "notes": "Created in src/middleware/auth.js" },
    { "id": "task_3", "description": "Add unit tests for jwt validation", "status": "in_progress" }
  ],
  "history_summary": "Installed npm packages for JWT. Designed and implemented the token parsing middleware. Verified that standard header extractions function correctly. Currently writing unit tests to validate edge cases (expired tokens, malformed headers).",
  "file_registry": [
    { "relative_path": "src/middleware/auth.js", "last_known_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "role_in_task": "Auth middleware implementation" }
  ]
}
```

---

## 3. Sliding-Window, `/compact`, and Subagent Coordination

To prevent context limit degradation and keep latency minimal, the pipeline incorporates both automated and manual compaction workflows:

### A. The `/compact` Command & Fill Indicator (VS Code)
- **Token Fill Indicator**: VS Code features a visual gauge showing active token consumption in real-time. This alerts developers when the context window is near capacity.
- **Manual `/compact`**: Developers can run `/compact` to trigger history summarization immediately. This wipes verbose terminal outputs and intermediate reasoning lines, retaining only current files and architectural goals.
- **Auto-Compaction**: If the sliding window exceeds a token threshold (e.g. 15,000 tokens), the extension host summarizes the oldest 5 chat turns in the background and clears them from active memory.

### B. Shared State Coordination (`.agent_state.json` in Antigravity)
Google Antigravity coordinates parallel subagents using the local `.agent_state.json` file:
- **Central Authority**: The main orchestrating agent updates the current workspace goals and delegates tasks (e.g. compiling, testing) to subagents.
- **Subagent Handshake**: Each subagent spawns in a clean context, reads `.agent_state.json` to understand the current file registry and objective, runs its localized operations, writes its findings back to the state file, and generates a structured Markdown **Artifact**.
- **No Token Spilling**: Subagents communicate via the state file and output artifacts, bypassing the need to feed their entire verbose execution histories back into the main agent's prompt window.

---

## 4. Tool-by-Tool Detailed Session & Context Control Reviews

Below are detailed evaluations for state tracking, persona scaffolding, and instruction scopes:

### A. Path-Scoped Instruction Files (`.instructions.md`)
*   **Problem Solved**: Bypasses the token bloat of sending a massive global guideline file (like `.github/copilot-instructions.md`) on every request by using glob-based `applyTo` filters to load rules only when active files match.
*   **IDE/Antigravity Integration**: Embedded natively in VS Code context handlers or dynamically resolved in custom MCP server resources.
*   **Setup Complexity**: **Low**. Simple text files matching folder globs.
*   **Maintenance Status**: Active. Growing adoption in 2026.
*   **Platform Support**: Native cross-platform.
*   **Performance Impact**: Negligible search matching overhead.
*   **Token Savings**: **High (50% - 70% savings)** by stripping irrelevant style/framework instructions.
*   **Failure Modes**: If a file requires rules from a sibling directory but does not match its glob, it can lead to style violations.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now**.

### B. Custom Agents (`.agent.md`) & Skills
*   **Problem Solved**: Prevents agents from executing unnecessary tools or straying from their designated roles by defining clear boundaries and tool restrictions via markdown-YAML files.
*   **IDE/Antigravity Integration**: Registered in the Chat Customization manager (`.github/agents/` folder) and invoked directly in the IDE.
*   **Setup Complexity**: **Low**. Simple Markdown schemas.
*   **Maintenance Status**: Active.
*   **Platform Support**: Cross-platform.
*   **Performance Impact**: Keeps loops focused, reducing task latency.
*   **Token Savings**: **Medium (40% - 60% savings)** due to pruned tool declarations.
*   **Failure Modes**: Overspecialized agents may lack access to vital tools (e.g. a planner that cannot check compilation issues).
*   **Local-Only**: 100% local configuration.
*   **Verdict**: **Worth using now**.

### C. Local State Handoffs (`.agent_state.json`)
*   **Problem Solved**: Preserves goals and task lists across session restarts and agent boundaries without carrying thousands of tokens of chat dialogue histories.
*   **IDE/Antigravity Integration**: Synchronized between local scripts, custom terminals, and background subagents via file writes and resource hooks.
*   **Setup Complexity**: **Low-Medium**. Requires reading and writing to workspace JSON nodes.
*   **Maintenance Status**: Highly active across advanced agent frameworks.
*   **Platform Support**: Native cross-platform.
*   **Performance Impact**: Low file IO cost.
*   **Token Savings**: **High (50% - 80% savings)** by allowing history pruning.
*   **Failure Modes**: Concurrent edit collisions if multiple subagents attempt to write without lock files.
*   **Local-Only**: 100% local.
*   **Verdict**: **Worth using now**.

