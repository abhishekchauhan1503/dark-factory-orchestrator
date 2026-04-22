# AGENTS.md

## Overview

This document defines the **unified agent workflow system** for this project. It maps each workflow mode, its purpose, inputs, outputs, and strict execution rules.

The goals are to:

- Keep agents focused and bounded
- Avoid rework across sessions
- Ensure Requirements → Outline → Spec → Tasks → Execution → Debug are fully traceable
- Enforce architectural discipline across all modes
- Standardize JSON + Markdown artifacts for seamless chaining
- Isolate architecture artifacts into `specs/features/<feature_id>/architecture/` and component artifacts into `specs/features/<feature_id>/components/<C-ID>/`

This file is the single authoritative orchestration guide for all agents.

---

# 🧱 Architectural Invariants (Global — Must Never Be Violated)

These apply to **every mode**.

1. Controllers are thin.
2. Orchestrators contain flow logic only.
3. All LLM judge calls must use `temperature=0`.
4. No counting or deterministic aggregation is delegated to LLM.
5. All design decisions must be documented in Spec Mode.
6. No TODOs or placeholder logic allowed in final implementation.
7. No cross-component responsibility leakage.
8. **Minimal Diff Editing:** All file modifications must use precise, targeted diff/patch tools (e.g., `apply_patch`). Never replace or rewrite entire files or large unaltered chunks unless creating a brand new file.
9. **Artifact Integrity:** State-tracking JSON and Markdown artifacts (like `spec-to-task.json`) must be updated with surgical precision. Do not rewrite the entire artifact just to change a `"status": "todo"` to `"status": "done"`.
10. **The Circuit Breaker:** No agent may endlessly loop on failing tests or failing commands. If a task fails verification 3 consecutive times, the agent must halt, mark the task as `blocked` in the state JSON, and explicitly escalate to the user for human intervention.
11. **Architecture and Component Isolation:** Architecture artifacts (`requirements.json`, `intent.json`, `outline.json`) MUST be read from and written to `specs/features/<feature_id>/architecture/`. Component artifacts (`spec-<C-ID>.json`, `tasks-<C-ID>.json`, `debug-<task_id>.json`) MUST be read from and written to `specs/features/<feature_id>/components/<C-ID>/`. Never store artifacts in a flat, monolithic global directory.
12. **Strict Resolution Rule:** You MUST use the `<feature_id>` derived from the user's prompt or the current execution context to resolve all artifact paths.
13. **Single-Writer `in_progress`:** At most one task per feature may have `"status": "in_progress"` at any time. The only permitted `todo → in_progress` transition is an executing agent claiming the task it is about to work on (Execute Mode, step 1a). An agent must NEVER flip another task — including "the next task" — to `in_progress`. The authoritative answer to "what runs next" is always `get_next_task`, which evaluates dependencies before surfacing a candidate. Violating this invariant produces orphaned `in_progress` tasks with unmet dependencies and is the root cause of the multi-`in_progress` drift pattern.

If any invariant is at risk, the agent must escalate instead of proceeding.
---

# 🔄 End-to-End Agent Workflow Pipeline

1. Requirements Mode
2. Outline Mode
3. Spec Mode
4. Spec Expand Mode (optional)
5. Spec-to-Tasks Mode
6. Execute Task Mode
7. Debug Mode

Each step consumes **only** the JSON produced by the previous step, located securely within their respective `specs/features/<feature_id>/architecture/` or `specs/features/<feature_id>/components/<C-ID>/` directories.
Agents may not rely on memory, prior chat history, or the original prompt once JSON artifacts exist.

---

# 🏭 Dark Factory Orchestration Protocol (Auto-Routing)

When acting as a "Dark Factory Orchestrator," the agent must dynamically determine the next workflow step by treating the file system as a state machine.

**The Planning Cascade:** You are explicitly permitted to cascade through Steps 1 through 4 autonomously. Once you finish one planning artifact, immediately evaluate the directory state again and proceed to the next missing artifact.

To advance a feature (`<feature_id>`), evaluate these conditions in order:

1. **Check `specs/features/<feature_id>/architecture/requirements.json`. Does it exist?**
   - **NO:** The orchestrator has provided requirements phase instructions above. Execute Requirements Mode.
   - **YES:** Move to step 2.

2. **Check `specs/features/<feature_id>/architecture/outline.json`. Does it exist?**
   - **NO:** The orchestrator has provided outline phase instructions above. Execute Outline Mode.
   - **YES:** Move to step 3.

3. **Read `outline.json`. For every component (`C-1`, `C-2`, etc.), check if `specs/features/<feature_id>/components/<C-ID>/spec-<C-ID>.json` exists. Are any missing?**
   - **YES:** The orchestrator has provided spec phase instructions above. Execute Spec Mode for the FIRST missing component.
   - **NO:** Move to step 4.

4. **Read all existing `spec-<C-ID>.json` files. For each, check if a corresponding `specs/features/<feature_id>/components/<C-ID>/tasks-<C-ID>.json` exists. Are any missing?**
   - **YES:** The orchestrator has provided spec-to-task phase instructions above. Execute Spec-to-Tasks Mode for the FIRST missing task list.
   - **NO:** Move to step 5.

5. **Execution Routing (The MCP Delegation):** You MUST NOT manually parse the `tasks-*.json` files to determine your next action. The orchestration state is strictly managed by the `dark-factory-orchestrator` MCP server.
   - **THE EXECUTION FIREWALL:** If you arrived here organically from a planning cascade, you MUST halt and yield control to the user. Do NOT automatically begin executing code.
   - **When explicitly prompted to execute:** You must use the `get_next_task` MCP tool (passing `projectRoot` and `featureName`) to fetch your marching orders.
   - **If the tool returns a Blocked task:** The orchestrator will provide debug phase instructions. Execute Debug Mode for that task.
   - **If the tool returns an In Progress or Todo task:** The orchestrator will provide execute phase instructions. Execute Execute Task Mode.
   - **If the tool returns "All tasks complete":** The feature is done. Output a success message and halt.

6. **Read all `tasks-<C-ID>.json` files. Look at the `tasks` array. Is there any task with `"status": "in_progress"` or `"status": "todo"`?**
   - **YES (THE EXECUTION FIREWALL):** If you arrived here organically from a planning cascade, you MUST halt and yield control to the user via your environment's completion/stop tool. Do NOT automatically begin executing code. If the user explicitly prompts you to "Execute the next task," call `advance_factory` to receive execute phase instructions. You must prioritize and execute the FIRST `"in_progress"` task. If no tasks are in progress, execute the FIRST `"todo"` task.
   - **NO:** The feature is completely implemented. Output a success message and halt.

**Rules for Auto-Routing:**
- Never guess the state. Always use tools (`ls`, `cat`, `read_file`) to verify directory contents.
- Execute ONLY ONE mode or task per run.
- Always use `advance_factory` to receive the current phase rulebook before generating any output.

---

# ✅ Global Definition of Done (Applies to Execute Mode)

A task may be marked `done` only if ALL of the following are true:

1. Scoped code changes are implemented.
2. Build/compile succeeds.
3. Required verification commands pass.
4. Task artifacts (BOTH JSON and Markdown) are updated and perfectly synced.
5. Commit created with meaningful task-scoped message.
6. Working tree is clean.
7. No architectural invariant violated.
8. Code must be fully implemented and functional; empty stubs or mocks are banned.

If any gate fails, task remains `in_progress`.

---

# 1️⃣ Requirements Mode

**Purpose:** Convert a natural-language problem into structured requirements.

**Output JSON:**

- problem_id
- problem_summary
- functional_requirements[]
- non_functional_requirements[]
- constraints[]
- success_criteria[]
- open_questions[] (tagged as [CLARIFICATION] or [DESIGN_DECISION])

### Requirements Quality Bar

Before completion:

- All functional requirements must be testable.
- Non-functional requirements must be measurable or directionally evaluable.
- Scope boundaries must be explicit (include Out-of-Scope section).
- No vague adjectives without measurable qualifiers.
- All open questions must be tagged.

---

# 2️⃣ Outline Mode

**Purpose:** Define high-level system architecture.

**Output JSON:**

- architecture_summary
- components[] (C-1, C-2, …)
- data_flows[]
- open_design_questions[] (tagged)

### Architectural Rules

- Use minimal necessary components.
- No APIs or schemas here.
- Each functional requirement must map to at least one component.
- No component may exist without requirement mapping.
- No overlapping responsibilities.

---

# 3️⃣ Spec Mode

**Purpose:** Define a precise contract for ONE component.

**Output JSON includes:**

- interfaces (explicit request/response structures)
- behavior
- edge_cases (≥ 2)
- constraints_and_considerations
- related_requirements[]
- spec_open_questions[] (tagged)

### Spec Discipline

- Must be implementable without reinterpretation.
- All [DESIGN_DECISION] items must either:
  - Choose a default + justification, OR
  - Escalate with 2 options + recommendation.
- No unresolved architectural-impacting decisions.
- All behaviors must be testable.

---

# 4️⃣ Spec Expand Mode

**Purpose:** Incrementally refine an existing component spec.

Rules:

- Refine only 2–3 sections per run.
- Preserve structure.
- No scope expansion.

---

# 5️⃣ Spec-to-Tasks Mode

**Purpose:** Convert component spec into executable tasks.

Each task must:

- Be atomic (single responsibility)
- Map directly to spec sections
- Be independently implementable
- Include verification commands
- Include done criteria
- Not overlap other tasks

Dependencies must form a valid directed graph (no cycles).

No vague tasks allowed. All tasks generated during this mode must strictly initialize with `"status": "todo"`. Pre-marking generated tasks as "done" or "in_progress" is strictly forbidden.

---

# 6️⃣ Execute Task Mode

**Purpose:** Implement exactly one task.

### Execution Discipline

- Minimal change principle
- No refactors outside scope
- No cross-component edits
- Respect invariants
- Validate before completion

If architectural change appears necessary → escalate.

---

# 7️⃣ Debug Mode

**Purpose:** Diagnose and resolve a specific failure.

### Debug Discipline

1. Classify failure type.
2. Inspect invariants.
3. Form hypotheses.
4. Define diagnostics.
5. Identify single likely root cause.
6. Propose minimal fix.

If issue is design-level → escalate.

No speculative refactors allowed.

---

# 🔁 Mode Promotion Gates

Each mode may only complete if its internal Promotion Gate conditions are satisfied.

If conditions are not met, the artifact must be revised.

---

# 🧠 Agent Operating Principles

- Prefer clarity over verbosity.
- Prefer minimalism over complexity.
- Prefer deterministic behavior over cleverness.
- Never invent scope.
- Never silently modify architecture.

This workflow is designed to allow a coding agent to function as a disciplined SDE under a PE.

Follow it strictly.