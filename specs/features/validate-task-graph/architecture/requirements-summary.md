## Requirements Summary

**Problem ID:** validate-task-graph

**Problem Summary**
Coding agents lack a built-in mechanism to test the integrity of the execution graphs they spawn. By not testing this, they can deploy dependency structures that result in irrecoverable deadlocks during actual task implementation. We are integrating a robust cycle and missing dependency testing mechanic within the orchestrator to resolve this.

**Key Points**
- Validates a set of tasks belonging to a specific sub-feature across multiple components.
- Defines node keys categorically as ComponentID-TaskID.
- Throws explicit structured string errors when discovering deadlocks or self loops.
- Operates under a newly exposed MCP tool `validate_task_graph`.

**Open Questions (High-Level)**
- [DESIGN_DECISION] Should the string output format of cycle reports include the entire cycle path traced out for convenience?
