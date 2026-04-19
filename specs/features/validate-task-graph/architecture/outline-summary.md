## Architecture Overview

**Problem ID:** validate-task-graph

**Summary**
The task validation feature is logically split into two standalone components to promote decoupled testing and code maintainability. A pure graph-testing utility acts as the engine, executing logic across files, whereas an orchestration interface handles bridging the logic functionally to artificial UI agents.

## Major Components
- **GraphValidatorEngine (C-1):** Independent validation module constructed inside `src/utils/graphValidator.ts`. Ingests serialized feature paths, identifies file lists, translates the data, dynamically maps universal component-level IDs, and strictly executes acyclic path verifications.
- **OrchestratorMcpExtension (C-2):** Adapts the main `src/orchestratorMcpServer.ts` by generating a new interface schema schema so conversational agents can cleanly instantiate it in their tool invocations and parse human-readable arrays back.

## Data / Control Flows
- OrchestratorMcpExtension → GraphValidatorEngine: Feeds feature paths and awaits execution responses.
- GraphValidatorEngine → OrchestratorMcpExtension: Asserts and supplies an error payload text if the DAG is invalid. 

## Open Design Questions
- [DESIGN_DECISION] Should the string output format of cycle reports include the entire cycle path traced out for convenience?
