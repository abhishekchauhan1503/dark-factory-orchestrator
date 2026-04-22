# dark-factory-orchestrator

AI coding agents write code fast. Without governance, they also break things fast — scope creep, skipped validation, no traceability, no handoff protocol. `dark-factory-orchestrator` enforces a spec-driven workflow that keeps agents focused, bounded, and traceable from requirements through to verified implementation. It does this as an MCP server: four tools, one prompt, zero assumptions about which agent is on the other end.

---

## Status

This project is in active development. The workflow system and 
advance_factory orchestration are stable and tested across multiple 
agents. Known limitations:

- **npm package**: Not yet published. Use the ts-node setup from 
  the Quick Start section until the package is available on npm.

Issues and PRs welcome.

---

## How it works

The filesystem is the state machine. There are no databases, no API calls, no service dependencies. The orchestrator inspects a well-defined directory tree under `specs/features/<feature-id>/` and returns the exact instructions for the next required phase. Agents never decide what to do next — the orchestrator decides for them.

```
Developer
    │
    ▼
advance_factory(projectRoot, featureName)
    │
    │  reads: specs/features/<id>/architecture/*.json
    │          specs/features/<id>/components/<C-ID>/*.json
    │
    ▼
Returns: phase instructions + architectural invariants
    │
    ▼
Agent executes the phase, writes artifacts to disk
    │
    ▼
advance_factory again → next phase, or COMPLETE
```

The pipeline runs in this order:

```
PRD (optional) → Requirements → Outline → Spec → Spec-to-Tasks → Execute → Debug
```

Each phase produces a JSON artifact. The next phase consumes it. No agent reads the previous chat session. No agent guesses intent. The artifact on disk is the only source of truth.

The executor (DarkFactory's headless engine) is a separate, optional component that is not yet publicly released. The orchestrator is pure control plane — it can drive any agent that supports MCP.

---

## Quick Start

Add to your MCP config (`.mcp.json` for Claude Code, `claude_desktop_config.json` for Claude Desktop):

```json
{
  "mcpServers": {
    "dark-factory-orchestrator": {
      "command": "npx",
      "args": ["dark-factory-orchestrator"]
    }
  }
}
```

Then call `advance_factory` from any connected agent:

```
advance_factory(
  projectRoot: "/path/to/your/project",
  featureName: "user-auth-service"
)
```

The orchestrator inspects the filesystem, determines the current phase, and returns consolidated instructions the agent can act on immediately. On a net-new feature, it returns requirements mode. On a feature mid-flight, it returns exactly where you left off.

> **Note:** The npm package is not yet published. Until then, clone the 
> repository and use the local development setup:
> 
> ```json
> {
>   "mcpServers": {
>     "dark-factory-orchestrator": {
>       "command": "npx",
>       "args": ["ts-node", "/path/to/dark-factory-orchestrator/src/cli.ts"]
>     }
>   }
> }
> ```

---

## Tools

### `advance_factory`

The primary tool. Call it at the start of any agent session and after completing any phase artifact. It inspects `specs/features/<featureName>/` in this order:

1. Does `architecture/requirements.json` exist? If not → REQUIREMENTS phase.
2. Does `architecture/outline.json` exist? If not → OUTLINE phase.
3. Does a `spec-<C-ID>.json` exist for every component in the outline? If not → SPEC phase.
4. Does a `tasks-<C-ID>.json` exist for every component? If not → SPEC-TO-TASK phase.
5. Is any task blocked? → DEBUG phase.
6. Is any task todo or in_progress? → EXECUTE phase.
7. All tasks done → returns "Feature is 100% complete. Halt execution."

It returns a prompt containing the phase-specific rulebook from `workflows/` plus the architectural invariants. Pass `forceMode` to override the cascade (e.g. `"forceMode": "requirements"` to re-run requirements on an existing feature).

**Parameters:** `projectRoot` (required), `featureName` (required), `forceMode` (optional)

### `get_next_task`

Returns the single highest-priority open task across all components for a given feature. Priority order is `blocked` > `in_progress` > `todo`. Returns `{ filePath, componentId, task }` — the full task JSON plus the path to the file that contains it, so the agent can update status without scanning.

Tasks are sorted numerically by component (C-2 before C-10). Before surfacing a `todo` or `in_progress` task, the tool checks that every entry in its `dependencies` (same component) **and** `cross_component_dependencies` (other components) has `status: done`. Tasks whose dependencies are not yet satisfied are skipped and the next eligible task is returned instead. `blocked` tasks are always surfaced unconditionally — they require debug attention regardless of dependency state.

**Single-writer rule for `in_progress`.** At most one task per feature should have `status: in_progress` at any time, and the only permitted `todo → in_progress` transition is an executing agent claiming the task it is about to work on. `get_next_task` is the authoritative answer to "what runs next"; agents must never flip a different task to `in_progress` as a hand-off signal. Doing so produces orphaned `in_progress` tasks whose dependencies are not actually satisfied.

**State-drift detection.** When the scanner encounters an `in_progress` task whose dependencies are not all `done`, it treats that as state drift rather than silently skipping:

- **`stuck_reason`** (optional, set only on the returned pointer when it is itself stuck): `"dependencies_not_satisfied"`. Indicates the scanner could not find any other runnable work and is returning the stuck task so the caller can see why the factory cannot advance.
- **`warnings`** (optional `string[]`): one human-readable entry per stuck `in_progress` task found anywhere in the feature. Present on any pointer whose scan encountered drift.
- **`stuck_in_progress`** (optional): structured companion to `warnings`, `[{ componentId, taskId, unsatisfied_dependencies: [{ component, task_id, status }] }]`. `status` is `"missing"` when the referenced component or task does not exist.

Use this inside an execute session after `advance_factory` has already told you which phase you're in. Agents should not call this directly to decide what phase to run; that's `advance_factory`'s job.

**Parameters:** `projectRoot` (required), `featureName` (required)

### `submit_debug_report`

Accepts a structured debug report and transitions a blocked task from `blocked` to `ready_for_fix`. Writes the report to `debug-<taskId>.json` next to the component's task file. The agent must then halt — fixing the bug is the job of the next execute session, not the debug agent.

This enforces the circuit breaker invariant: a debug agent diagnoses, an execute agent fixes. Mixing the two in one session is how you get speculative refactors that break unrelated behavior.

**Parameters:** `projectRoot`, `problemId`, `componentId`, `taskId`, `symptom`, `hypotheses[]`, `diagnostics[]`, `likelyRootCause`, `proposedFix` — all required.

### `validate_task_graph`

Statically validates the entire dependency graph for a feature before execution begins. Reads every `tasks-<C-ID>.json` under the feature directory and checks:

- **Missing intra-component references** — a task's `dependencies` array names a task ID that does not exist in the same component.
- **Self-dependency loops** — a task lists itself as a dependency.
- **Cycles** — depth-first search across all intra-component edges detects circular dependency chains.
- **Missing cross-component references** — a task's `cross_component_dependencies` array references a component ID or task ID that does not exist anywhere in the feature.

In addition to these structural errors, the validator emits **non-fatal drift warnings** for runtime-state issues the static graph cannot catch:

- **Multiple `in_progress` tasks** in the same feature (at most one is expected).
- **`in_progress` task with unsatisfied intra-component dependency** — the task was claimed before a same-component prerequisite finished.
- **`in_progress` task with unsatisfied cross-component dependency** — a cross-component prerequisite is not yet `done`.

Returns `"Execution graph validation passed."` on success, or a numbered list of errors. If warnings were produced, they are appended under a "State-drift warnings" section. Run this after the Spec-to-Tasks phase and before starting execution to catch broken dependency wiring early, and re-run during long execution sessions to spot state drift (e.g. stuck `in_progress` tasks) that `get_next_task` alone cannot reconcile.

**Parameters:** `projectRoot` (required), `featureName` (required)

### `get_progress_report`

Returns an aggregated progress report for a given feature without requiring you to manually read any task files. Scans all `tasks-<C-ID>.json` files under the feature's `components/` directory and aggregates task statuses into a structured report.

Use this to check implementation health at a glance — during a session to decide whether to proceed, in CI to track completion, or as a developer working with the orchestrator to see how far you are.

**Response shape:**

- **`content[0].text`** — human-readable summary: `"<done>/<total> tasks done (<pct>%) — <blocked> blocked, <in_progress> in progress"`. If warnings were produced, a note is appended: `"(N warnings — check structuredContent.warnings)"`.
- **`structuredContent.featureName`** — the feature name passed in.
- **`structuredContent.totals`** — `{ total, done, in_progress, todo, blocked }` counts across all components.
- **`structuredContent.components`** — per-component breakdown: `[{ componentId, counts: { total, done, in_progress, todo, blocked } }]`.
- **`structuredContent.completionPct`** — `done / total * 100`, rounded to one decimal place. Returns `0.0` when there are no tasks.
- **`structuredContent.warnings`** — list of non-fatal issues encountered (e.g. malformed or missing task files). Empty when all files parsed cleanly.

The tool never writes to disk. All task artifact files are read-only from this tool's perspective.

**Parameters:** `projectRoot` (required), `featureName` (required)

---

## Agent Compatibility

Confirmed working with:

| Agent | Notes |
|---|---|
| **Claude Code** | Native MCP support via `.mcp.json` |
| **Kiro IDE** | MCP server config in Kiro settings |
| **Antigravity** | Stdio MCP transport |
| **Codex** | MCP tool calling |
| **Cline** | MCP settings panel |
| **IntelliJ** (via plugin) | MCP proxy |

Any MCP-compatible agent that supports stdio transport will work. The server speaks standard MCP over stdin/stdout with no environment-specific dependencies.

---

## Workflow Pipeline

Each phase has a strict input, a strict output, and a promotion gate. An agent cannot skip a phase; the filesystem state prevents it.

| Phase | Input | Output artifact | Promotion gate |
|---|---|---|---|
| **Requirements** | Natural language prompt or PRD | `architecture/requirements.json` | All requirements testable, scope boundary explicit |
| **Outline** | `requirements.json` | `architecture/outline.json` | Every requirement maps to a component, no overlapping responsibilities |
| **Spec** | `outline.json` + one component | `components/<C-ID>/spec-<C-ID>.json` | All behaviors testable, no unresolved design decisions |
| **Spec-to-Tasks** | `spec-<C-ID>.json` | `components/<C-ID>/tasks-<C-ID>.json` | All tasks atomic, independently implementable, no dependency cycles |
| **Execute** | One task from `tasks-<C-ID>.json` | Code changes + task status `done` | Build passes, tests pass, no invariant violated, commit created |
| **Debug** | Blocked task + failure evidence | `debug-<taskId>.json` + status `ready_for_fix` | Root cause identified, fix proposed, agent halted |

The rulebook for each phase lives in `workflows/` inside the package and is bundled with every response from `advance_factory`. Agents do not need to find or read these files themselves.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                  CONTROL PLANE                       │
│                                                      │
│   Developer / CI / Agent session                     │
│          │                                           │
│          ▼                                           │
│   dark-factory-orchestrator (this package)           │
│   ┌──────────────────────────────────┐               │
│   │  advance_factory                 │               │
│   │  get_next_task                   │  MCP / stdio  │
│   │  submit_debug_report             │               │
│   │  validate_task_graph             │               │
│   │  get_progress_report             │               │
│   └──────────────┬───────────────────┘               │
│                  │                                   │
│          reads/writes                                │
│                  │                                   │
│          ▼                                           │
│   specs/features/<id>/                               │
│   ├── architecture/                                  │
│   │   ├── requirements.json                          │
│   │   └── outline.json                               │
│   └── components/<C-ID>/                            │
│       ├── spec-<C-ID>.json                           │
│       ├── tasks-<C-ID>.json                          │
│       └── debug-<taskId>.json                        │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│           EXECUTION PLANE (optional)                 │
│                                                      │
│   DarkFactory headless engine (not yet public)       │
│   Test → Execute → CI → Audit → Complete             │
│   Runs against the same artifact tree                │
└─────────────────────────────────────────────────────┘
```

The orchestrator and executor are fully decoupled. You can use the orchestrator to drive a human engineer, a Claude Code session, or a fully automated pipeline. The executor is not required.

---

## Why spec-driven

AI agents work best inside fences. Without explicit phase boundaries, an agent asked to "implement user auth" will make architecture decisions, write code, skip validation, and call it done — all in one pass, with no artifact trail and no ability to resume or audit. Spec-driven workflow builds the fences: each phase is bounded, each artifact is reviewable, and no agent can begin execution until the contract for what it's building has been written and validated.

The engineers who will matter most in two years are not the ones who generated the most code. They are the ones who built systems that kept AI-generated code correct, traceable, and maintainable. Governance infrastructure is not overhead — it is the moat.

---

## See it in action

[url-pulse](https://github.com/abhishekchauhan1503/url-pulse) is a URL health-check REST API built entirely using dark-factory-orchestrator. A coding agent drove the full pipeline — requirements, architecture outline, component specs, task decomposition, and implementation — with no human-written code.

The complete artifact trail (requirements.json, outline.json, specs, and task lists) is preserved in the [specs/](https://github.com/abhishekchauhan1503/url-pulse/tree/mainline/specs) directory alongside the source code.

---

## Project Structure Requirements

Your target project must follow this layout for the orchestrator to read state correctly:

```
<projectRoot>/
  specs/
    features/
      <featureName>/
        architecture/
          requirements.json
          outline.json
        components/
          <C-ID>/
            spec-<C-ID>.json
            tasks-<C-ID>.json
```

The orchestrator also supports a flat structure (all files directly under `specs/features/<featureName>/`) for backwards compatibility with older tooling.

### Task schema

Each `tasks-<C-ID>.json` contains a `tasks` array. The fields the orchestrator reads at runtime:

| Field | Type | Description |
|---|---|---|
| `id` | string | Task identifier, e.g. `TASK-1`. Must be unique within the component. |
| `status` | `todo` \| `in_progress` \| `done` \| `blocked` \| `ready_for_fix` | Execution state. The orchestrator selects the next task based on this field. |
| `dependencies` | `string[]` | IDs of tasks **within the same component** that must be `done` before this task is started. Used by `validate_task_graph` for cycle and reference checks. |
| `cross_component_dependencies` | `{ component: string; task_id: string }[]` | Tasks in **other components** that must be `done` before this task is eligible. `get_next_task` enforces this as a hard gate — a task is skipped until all cross-component dependencies are satisfied. `validate_task_graph` checks that every referenced component and task ID exists. |

All other fields (`title`, `description`, `area`, `priority`, `verification_commands`, `done_criteria`, etc.) are passed through to the agent as-is and are not interpreted by the orchestrator.

---

## Programmatic Usage

```typescript
import { OrchestratorMcpServer, getExecutionPointer } from 'dark-factory-orchestrator';
import type { SpecTask, ExecutionPointer } from 'dark-factory-orchestrator';

// Embed the MCP server with a custom transport
const server = new OrchestratorMcpServer();
await server.start(transport);

// Use the task scanner directly without the MCP layer
const pointer = await getExecutionPointer('/path/to/specs/features/my-feature');
if (pointer) {
  console.log(`Next task: ${pointer.task.id} (${pointer.task.status})`);
}
```

---

## Contributing

Pull requests are welcome. The codebase is small by design — the orchestrator is a state reader and prompt assembler, not an execution engine.

- **New workflow phase:** add the rulebook to `workflows/`, add the phase to the cascade in `src/orchestratorMcpServer.ts`, and add tests to `src/__tests__/`.
- **New task graph validation rule:** add it to `src/utils/graphValidator.ts` and cover it in `src/__tests__/graphValidator.test.ts`.
- **New task selection behaviour:** modify `src/utils/stateScanner.ts` and cover it in `src/__tests__/stateScanner.test.ts`.
- **New agent platform:** update the compatibility table and include a config snippet.

Open an issue first for anything that touches the artifact schema or the phase ordering.

---

## License

ISC
