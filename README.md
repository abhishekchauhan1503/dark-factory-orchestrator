# dark-factory-orchestrator

MCP server for Dark Factory SDLC orchestration. Provides three tools and one prompt that let AI coding agents autonomously navigate a structured software delivery pipeline.

## Tools

| Tool | Purpose |
|---|---|
| `advance_factory` | State-aware router: inspects the filesystem to deduce the current SDLC phase, then returns consolidated workflow instructions and architectural invariants |
| `get_next_task` | Returns the next open task (blocked > in_progress > todo) from the orchestration state |
| `submit_debug_report` | Accepts a canonical debug report and transitions a blocked task to `ready_for_fix` |

## Quick Start

```bash
npx dark-factory-orchestrator
```

The server communicates over **stdio** using the [Model Context Protocol](https://modelcontextprotocol.io/).

## MCP Configuration

### Claude Code

Add to your project's `.mcp.json`:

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

### Claude Desktop / Kiro

Add to `claude_desktop_config.json`:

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

### Cline

Add to Cline MCP settings:

```json
{
  "dark-factory-orchestrator": {
    "command": "npx",
    "args": ["dark-factory-orchestrator"]
  }
}
```

### Codex / Antigravity

Point the MCP server config at the same `npx dark-factory-orchestrator` command. Consult your tool's docs for the exact config file location.

## Tools Reference

### `advance_factory`

Inspects the project's `specs/features/<featureName>/` directory tree to determine the current SDLC phase, then assembles a prompt containing:
- The relevant workflow rulebook (from `workflows/*.md`)
- Architectural invariants (`workflows/invariants.md`)
- Instructions to fetch the next task

**Parameters:**
- `projectRoot` (string, required) — absolute path to the project root
- `featureName` (string, required) — the problem_id or feature name
- `forceMode` (string, optional) — override dynamic state detection (e.g. `"requirements"`, `"execute"`, `"debug"`)

**State cascade:** REQUIREMENTS > OUTLINE > SPEC > SPEC-TO-TASK > EXECUTE / DEBUG > COMPLETE

### `get_next_task`

Scans `specs/features/<featureName>/components/<C-ID>/tasks-<C-ID>.json` files and returns the highest-priority open task.

**Priority order:** blocked > in_progress > todo

**Parameters:**
- `projectRoot` (string, required)
- `featureName` (string, required)

**Returns:** `{ filePath, componentId, task }` or a "no tasks found" message.

### `submit_debug_report`

Writes a structured debug report to `debug-<taskId>.json` and transitions the task status from `blocked` to `ready_for_fix`.

**Parameters:**
- `projectRoot` (string, required)
- `problemId`, `componentId`, `taskId` (string, required)
- `symptom` (string, required)
- `hypotheses` (string[], required)
- `diagnostics` (string[], required)
- `likelyRootCause` (string, required)
- `proposedFix` (string, required)

## Prompt: `execute_next_task`

An MCP prompt that generates agent instructions for executing the next available task. Accepts `projectRoot` and `featureName` arguments.

## Project Structure Requirements

The orchestrator expects your target project to follow this directory layout:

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
            debug-<taskId>.json
```

The `advance_factory` tool uses the presence/absence of these files as a state machine to determine the current SDLC phase.

## Programmatic Usage

```typescript
import { OrchestratorMcpServer, getExecutionPointer } from 'dark-factory-orchestrator';
import type { SpecTask, ExecutionPointer } from 'dark-factory-orchestrator';

// Start the MCP server programmatically
const server = new OrchestratorMcpServer();
await server.start(transport); // pass a custom transport, or omit for stdio

// Use the state scanner directly
const pointer = await getExecutionPointer('/path/to/specs/features/my-feature');
if (pointer) {
  console.log(pointer.task.id, pointer.task.status);
}
```

## Development

```bash
git clone https://github.com/abhishekchauhan15/dark-factory-orchestrator.git
cd dark-factory-orchestrator
npm install
npm run build
npm test
```

Run locally during development:

```bash
npm run dev
```

## License

ISC
