## Component Specification

**Problem ID:** validate-task-graph
**Component:** C-1 - GraphValidatorEngine
**Scope:** Covers the stateless graph parsing and validation functions inside src/utils/graphValidator.ts.

### Overview
The GraphValidatorEngine serves as a pure business logic core testing the task dependencies defined by AI agents. It accepts an absolute path to a feature's specification component folder, parses all task json files iteratively across subdirectories, builds a unified logical graph containing global ComponentID-TaskID namespaces, and flags any acyclic or missing dependency violations.

### Responsibilities
- Scan through the `specs/features/<featureName>/components/` directory dynamically to discover `tasks-*.json` files.
- Read, parse, and collect all task objects, unifying their IDs as `[ComponentName]-[TaskID]` for safe global tracking.
- Perform graph integrity evaluations focusing on self-dependencies, missing dependencies, and Directed Acyclic Graph (DAG) cyclic assertions.
- Output deterministic failure strings enumerating precisely which node combinations failed the validation rules.

### Interfaces (High-Level)
- API: `validateFeatureDependencyGraph(docsDir: string): { isValid: boolean, errors: string[] }`
- Events: N/A
- Data Models: N/A

### Key Behaviors
- Locates the component subdirectories recursively under docsDir.
- Builds an adjacency list mapping string to string array (Dependent -> Dependencies).
- Generates universal node keys explicitly as `<ComponentID>-<TaskID>` (e.g., C-1-TASK-2).
- Uses Kahn's algorithm or recursive DFS to detect and compile cycles into error strings.
- Identifies references to keys not found across the entire parsed list and flags them.

### Edge Cases & Error Conditions
- Handles malformed string fields where 'ComponentID' isn't properly formatted.
- Safely ignores syntax-broken JSON files without halting the entire validation execution.
- Gracefully handles features with zero components (empty valid state).

### Constraints & Considerations
- Must execute with high performance and pure algorithmic stability to avoid degrading orchestrator UX.
- Logically decoupled; zero awareness of MCP server socket logic.

### Related Requirements
- FR-2, FR-3, FR-4, FR-5, FR-6, NFR-1, NFR-2
