## Component Specification

**Problem ID:** validate-task-graph
**Component:** C-2 - OrchestratorMcpExtension
**Scope:** Covers modifications to src/orchestratorMcpServer.ts handling the registration of the validate_task_graph tool schema and routing execution to the GraphValidatorEngine.

### Overview
The OrchestratorMcpExtension exposes a programmatic bridge for AI conversational agents (calling the tools via ModelContextProtocol). It defines the strict JSON schema required to instantiate the graph validation hook and relays string failures or success criteria directly back into the LLM context window natively.

### Responsibilities
- Register `validate_task_graph` formally within the MCP server's ListToolsRequestSchema handler.
- Implement the handler block inside `CallToolRequestSchema` intercepting the `validate_task_graph` identifier.
- Sanitize arguments: projectRoot and featureName, asserting that they exist and map to physical feature specs.
- Safely invoke the GraphValidatorEngine utility and translate its struct into a normalized response payload `[{ type: "text", text: "..." }]`.

### Interfaces (High-Level)
- API: `validate_task_graph` via ModelContextProtocol JSON schema
- Events: N/A
- Data Models: N/A

### Key Behaviors
- Registers tool schema containing clear descriptions mapping `projectRoot` and `featureName` definitions.
- Listens for tool calls where `request.params.name === 'validate_task_graph'`.
- Validates argument object dynamically before triggering any filesystem reads.
- Combines projectRoot + '/specs/features/' + featureName mathematically.
- Invokes `validateFeatureDependencyGraph(docsDir)`.
- Formats output. If invalid, creates bullet point string lists of errors. If valid, responds 'Execution graph validation passed. Tasks are clear for processing.'

### Edge Cases & Error Conditions
- Handles malformed, absent, or explicitly empty featureName arguments gracefully without crashing the server.
- Handles errors thrown downstream by the graph validation engine gracefully by catching them and returning stringified MCP error responses.

### Constraints & Considerations
- Must not inject synchronous blocking loops spanning longer than absolute necessary to read small JSON files.
- Must preserve the architectural boundary separating parsing strings and graph traversal. The payload translation shouldn't bleed graph traversal logic.

### Related Requirements
- FR-1, FR-7
