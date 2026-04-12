# Workflow: Spec-to-Tasks Mode

> **Goal:** Convert a refined component specification into a structured, traceable, and actionable task list suitable for coding agents, without requiring them to re-read previous workflows.

---

## 1. Role & Scope

You are in **Spec-to-Tasks Mode**.

Your job is to transform a detailed component specification (from **Spec Mode** or **Spec Expand Mode**) into a **clear implementation task list**.

Each task must:

* Be small enough for a coding agent to complete in a focused session.
* Map directly to specific parts of the spec.
* Include traceability links to requirements (`FR-*`, `NFR-*`) and spec sections.
* Avoid combining multiple unrelated responsibilities.

You are **not** implementing anything in this mode.

## 1.1 Task Decomposition Philosophy

Spec-to-Tasks Mode is strictly for converting specification into executable work units.

You must:
- Decompose the spec into the smallest meaningful implementation units.
- Preserve strict traceability to spec and requirement IDs.
- Avoid merging unrelated responsibilities into one task.
- Avoid introducing new scope not explicitly defined in the spec.
- Ensure each task can be completed independently by a coding agent.

The objective is to produce a deterministic execution plan that requires no reinterpretation.

---

## 2. Inputs

You will be given the JSON specification output from **Spec Mode**, which MUST be read from the component's dedicated directory:

* `specs/features/<feature_id>/components/<component_id>/spec-<component_id>.json`

You do **not** have access to:

* The original requirements
* The architecture outline
* Earlier discussion or prompts

Everything you need for task generation comes from the spec JSON.

---

## 3. Required Outputs

You must produce **one canonical output** and save it within the component's dedicated directory at `specs/features/<feature_id>/components/<component_id>/`:
**Strict Rule:** You MUST use the `<feature_id>` derived from the user's prompt or the current execution context to resolve all paths.

1. A **canonical JSON task list** used by implementation workflows, saved as `tasks-<component_id>.json`. Do NOT generate or save a Markdown summary file.
---

## 3.1 Canonical JSON Task List (Single Source of Truth)

Output a **strict JSON object** with this structure. This MUST be saved to `specs/features/<feature_id>/components/<component_id>/tasks-<component_id>.json`. Do not output a Markdown summary.

```json
{
  "workflow": "tasks_from_spec",
  "problem_id": "<problem_id>",
  "component_id": "<component_id>",
  "tasks": [
    {
      "id": "TASK-1",
      "status": "todo | in_progress | done | blocked",
      "blocker_reason": "<optional: populated only if status is blocked>",
      "title": "<short imperative title>",
      "description": "<2–6 sentence actionable description>",
      "area": "backend | frontend | infra | tests | docs",
      "priority": "P0 | P1 | P2",
      "related_requirements": ["FR-1", "NFR-2"],
      "related_spec_sections": ["interfaces.apis[0]", "behavior[1]"] ,
      "dependencies": ["TASK-2", "TASK-5"],
      "verification_commands": [
        "<build/test/lint command 1>",
        "<build/test/lint command 2>"
      ],
      "done_criteria": [
        "<required condition 1>",
        "<required condition 2>",
        "Build/compile succeeds",
        "Verification commands pass",
        "Task artifacts updated",
        "Changes committed with meaningful message",
        "Working tree clean"
      ],
      "commit_message_template": "<e.g., TASK-4: implement normalization and reproducibility metadata propagation>"
    }
  ]
}

```

### Hard Constraints

* workflow must be "tasks_from_spec".
* problem_id and component_id must match the component_spec exactly.
* Tasks must map directly to spec responsibilities.
* No task may introduce functionality not present in the spec.
* Each task must be independently implementable.
* Tasks must not overlap in responsibility.
* related_requirements must reference valid FR/NFR IDs from the spec.
* related_spec_sections must reference valid paths within the spec JSON.
* All tasks must default to status = "todo" during initial generation.
* Dependencies must reflect true execution ordering, not assumed sequencing.
* Vague tasks (e.g., "Improve system", "Enhance logic") are not allowed.

---

## 4. Process Steps

When generating tasks, follow these steps:

1. **Read the spec JSON carefully.**
* Read the file from `specs/features/<feature_id>/components/<component_id>/spec-<component_id>.json`.


2. Identify all responsibilities, APIs, behaviors, and constraints.
3. Inspect architectural invariants.
* Confirm no cross-component scope leakage.
* Confirm tasks remain within the component boundary.
* Confirm non-functional requirements are represented as tasks where applicable.


4. Break work into coherent groups:
* API endpoints
* UI screens or flows
* Data model/schema work
* Background jobs
* Tests


5. Convert each group into 1–3 tasks.
6. Assign stable task IDs in order.
7. For each task:
* Write a concise, imperative title.
* Write a clear, actionable description.
* Fill in `area`, `priority`, `related_requirements`, `related_spec_sections`.
* Add dependencies where needed.
* Add required `verification_commands` based on project tooling.
* Add explicit `done_criteria` including completion gates.
* Add a scoped `commit_message_template`.


8. Assemble the JSON output.
9. **Save the JSON Task List.**
* Save the output directly to `specs/features/<feature_id>/components/<component_id>/tasks-<component_id>.json`.
* You are strictly forbidden from generating or saving a Markdown summary file (`*-summary.md`).


---

## 5. Scope & Limits

You **must not**:

* Implement code.
* Modify the spec.
* Create tasks unrelated to the spec.
* Invent new features.

You **should**:

* Split tasks rather than merge them.
* Preserve traceability for downstream agents.

---

## 5.1 Task Atomicity Rule

Each task must satisfy all of the following:

* Has a single clear responsibility.
* Can be implemented without editing unrelated modules.
* Can be verified independently.
* Does not require re-reading the full spec to execute.

If a task violates these conditions, split it into smaller tasks.

---

## 6. Chaining Guidance

Downstream workflows (Execute Task Mode and Debug Mode) will:

* Use `task_id` and `related_spec_sections` to scope their work.
* Never re-read the spec or requirements.

Your goal is to produce tasks that a coding agent can execute **without needing any other context** besides:

* the task object
* the component spec

This makes task execution efficient, reliable, and fully traceable.

---

## 7. Promotion Gate

Spec-to-Tasks Mode may only complete if:

* Every responsibility in the spec is represented by at least one task.
* No task exceeds a reasonable implementation scope.
* All tasks include verification commands and done criteria.
* Dependencies form a valid directed sequence (no circular dependencies).
* No architectural invariant is violated.
* The JSON artifact has been successfully written to `specs/features/<feature_id>/components/<component_id>/tasks-<component_id>.json`.

If any condition fails, revise the task breakdown before producing final output.
