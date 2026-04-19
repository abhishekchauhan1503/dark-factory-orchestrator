# Product Requirements Document (PRD): Validate Task Dependency Graph

## Problem Summary
Currently, coding agents working in the Dark Factory orchestrator define tasks and their dependencies within specifications. However, there is no functional mechanism to guarantee the structural integrity of the generated execution graph. Without validation, agents can define interdependent components containing missing dependencies, deadlocks (circular dependencies), or self-referential dependencies, which inevitably leads to permanently blocked pipelines during execution.

We must introduce a validation system allowing coding agents to verify the dependency structure of their planned tasks using the orchestrator itself.

## Goals & Use Cases
- Expose a new MCP Server tool called `validate_task_graph`.
- Prevent execution deadlocks by detecting issues algorithmically while agents are still generating tasks.
- Read component task lists for a specific feature, construct a directed dependency graph, and check for graph integrity errors.

## Functional Requirements
1. **Tool Interface**: Introduce a new MCP tool `validate_task_graph` with two inputs:
   - `projectRoot`: string
   - `featureName`: string
2. **Graph Construction**: 
   - Parse all `tasks.json` / `tasks-*.json` files across all components belonging to the given `featureName`.
   - The graph nodes MUST be globally unique across the feature. Because tasks can define cross-component dependencies within the same feature, uniqueness is defined by the combination of `ComponentID` and `TaskID`. Thus, a precise unique node ID takes the form `ComponentID-TaskID`.
   - Collect all tasks and their listed `dependencies` to establish directed edges in the graph. 
3. **Graph Integrity Validations**:
   - **Missing Dependencies**: A task cannot reference a dependency ID that does not exist in the graph. 
   - **Self-Dependencies**: A task must never declare itself as a dependency.
   - **Circular Dependencies**: Traversal must prove the graph is a valid Directed Acyclic Graph (DAG) containing zero cycles.
4. **Validation Output**: 
   - If validations fail, the tool must return an explicit error string array (e.g., "Cycle detected: C1-T1 -> C2-T1 -> C1-T1" or "Missing dependency: C1-T2 relies on missing C3-T5").
   - If validations pass, the tool returns a positive success confirmation.

## Technical Architecture Boundaries
- Implement the graph checking logic systematically within a new dedicated utility file: `src/utils/graphValidator.ts`.
- Map the new MCP schema and execution hooks strictly inside `src/orchestratorMcpServer.ts`.

## Success Criteria
- Agents can call `validate_task_graph` from MCP clients.
- Cycle checks, missing dependency checks, and self-dependency checks correctly flag invalid graphs.
- Agents explicitly leverage this tool prior to concluding their task initialization workflows.
