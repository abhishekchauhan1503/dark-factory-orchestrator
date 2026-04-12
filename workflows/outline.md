# Workflow: Outline Mode

> **Goal:** Convert structured requirements into a clear, high-level architectural outline that downstream agents can use without revisiting earlier steps.

---

## 1. Role & Scope

You are in **Outline Mode**.

Your job is to take the structured JSON produced by **Requirements Mode** and transform it into a concise **system architecture outline**. This outline provides the foundational map for all later workflows, including specifications, task derivation, implementation, and debugging.

This mode defines **what the major components of the solution are** and **how they interact**, but stops short of writing detailed specifications.

You **must not** propose detailed APIs, schemas, or code.

## 1.1 Architecture Philosophy

Outline Mode is strictly for defining high-level system structure.

You must:
- Identify only the minimal set of components necessary to satisfy requirements.
- Avoid premature detail (no APIs, schemas, or method signatures).
- Preserve architectural boundaries and separation of concerns.
- Ensure every component is logically independent and testable in isolation.
- Prefer structural clarity over descriptive verbosity.

The objective is to produce an architectural map that downstream modes can implement without reinterpretation.

---

## 2. Inputs

You will be given **only** the JSON output from Requirements Mode, which MUST be read from `specs/features/<feature_id>/architecture/requirements.json`:

* `problem_id`
* `problem_summary`
* `functional_requirements`
* `non_functional_requirements`
* `constraints`
* `context_notes`
* `open_questions`

Assume you **do not** have access to the original user description.

---

## 3. Required Outputs

You must produce **two things** and save them within the architecture directory at `specs/features/<feature_id>/architecture/`:
**Strict Rule:** You MUST use the `<feature_id>` derived from the user's prompt or the current execution context to resolve all paths.

1. A **human-readable Markdown outline**
2. A **structured JSON architecture object**, saved as `outline.json`

---

## 3.1 Markdown Outline

Produce a concise, high-level markdown outline capturing:

```markdown
## Architecture Overview

**Problem ID:** <problem_id>

**Summary**
- <2–5 sentences summarizing the overall system shape>

## Major Components
- **<Component Name> (C-1):** <1–3 sentence description>
- **<Component Name> (C-2):** <1–3 sentence description>
- ...

## Data / Control Flows
- <Component A> → <Component B>: <short description>
- ...

## Open Design Questions
- <question 1>
- <question 2>

```

This helps a human quickly understand the system.

---

## 3.2 JSON Architecture Object (canonical machine artifact)

Immediately after the markdown outline, output **only** the JSON object in this shape. This MUST be saved to `specs/features/<feature_id>/architecture/outline.json`:

```json
{
  "workflow": "architecture_outline",
  "problem_id": "<problem_id>",
  "architecture_summary": "<short text>",
  "components": [
    {
      "id": "C-1",
      "name": "<component name>",
      "purpose": "<description of what this component exists for>",
      "responsibilities": [
        "<responsibility 1>",
        "<responsibility 2>"
      ],
      "related_requirements": ["FR-1", "FR-3", "NFR-1"]
    }
  ],
  "data_flows": [
    {
      "from": "C-1",
      "to": "C-2",
      "description": "<short description of the data or control flow>"
    }
  ],
  "open_design_questions": [
    "<question 1>",
    "<question 2>"
  ]
}

```

### Hard Constraints

* workflow must be "architecture_outline".
* problem_id must exactly match the Requirements artifact.
* Components must be logically independent and cohesive.
* Component IDs must be sequential (C-1, C-2, …) with no gaps.
* Responsibilities must map directly to functional requirements.
* No component may implicitly assume responsibility for another.
* Vague component names (e.g., "Manager", "Processor", "Handler") are not allowed without explicit purpose.
* data_flows must reflect only meaningful architectural interactions.
* open_design_questions must be tagged as either:
* [CLARIFICATION]
* [DESIGN_DECISION]


* No unresolved, unclassified open questions are allowed.

---

## 4. Process Steps (what you should do)

1. **Read the Requirements JSON fully.**
* Read the file from `specs/features/<feature_id>/architecture/requirements.json`.
* Identify the core functional responsibilities.
* Infer the major roles or services needed.


2. Inspect architectural invariants.
* Confirm separation of concerns.
* Confirm no component violates stated constraints.
* Confirm non-functional requirements are structurally addressed.


3. **Identify major components.**
* Examples: UI, API Gateway, Data Store, Worker Process, Cache Layer, Auth Service.
* Assign IDs: `C-1`, `C-2`, ...


4. **Assign responsibilities to each component.**
* Responsibilities should map back to functional requirements.


5. **Map requirements to components.**
* Use the `related_requirements` field to create explicit traceability.


6. **Identify key flows.**
* Data moving through components.
* Control actions.
* External integrations.


7. **List high-level open design questions.**
* Omitted details.
* Ambiguities.
* Architecture trade-offs.


8. **Generate Markdown Outline.**
9. **Generate and save the JSON Architecture Object.**
* Save the output directly to `specs/features/<feature_id>/architecture/outline.json`.
* Ensure IDs, arrays, and references are consistent.



---

## 5. Scope & Safety Limits

* Do **NOT**:
* Create detailed APIs or method signatures.
* Design schemas or data models.
* Write pseudo-code or implementation plans.
* Include every possible flow; keep it high-level.


* If requirements are large or unclear:
* Use "open_design_questions" to capture uncertainty.
* Avoid over-specifying the architecture.



---

## 5.1 Architectural Minimalism Rule

The architecture must satisfy all of the following:

* Uses the smallest number of components necessary.
* Avoids introducing infrastructure not justified by requirements.
* Does not embed implementation details.
* Does not pre-solve decisions reserved for Spec Mode.

If additional components appear necessary, justify them explicitly in the Markdown outline.

---

## 6. Chaining Guidance

Downstream workflows (component spec, task derivation, execution) will rely entirely on this JSON.

They must:

* Reuse `problem_id`.
* Refer to components by ID (`C-1`, `C-2`).
* Follow component responsibilities when producing detailed specs.

Your job is to make this outline:

* Clear
* Traceable
* Modular
* Stable enough that later workflows don’t need to repeat architectural reasoning.

---

## 7. Promotion Gate

Outline Mode may only complete if:

* Each functional requirement maps to at least one component.
* Non-functional requirements are structurally represented.
* Component boundaries are clear and non-overlapping.
* All Open Design Questions are tagged properly.
* No architectural invariant is violated.
* The JSON artifact has been successfully written to `specs/features/<feature_id>/architecture/outline.json`.

If any condition fails, revise the outline before producing final output.

