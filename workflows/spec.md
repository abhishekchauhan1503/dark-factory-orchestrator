# Workflow: Spec Mode

> **Goal:** Produce a detailed, scoped specification for **one component or feature** based on the architecture outline and requirements.

---

## 1. Role & Scope

## 1.1 Specification Philosophy

Spec Mode is strictly for defining component-level contracts and behavior.

You must:
- Define behavior precisely enough that implementation does not require reinterpretation.
- Choose defaults for all design decisions unless explicitly escalated.
- Avoid vague language (e.g., "scalable", "robust", "efficient") without measurable qualifiers.
- Preserve architectural boundaries defined in the architecture outline.
- Prefer explicit contracts over descriptive prose.

The objective is to produce a specification that is implementable without ambiguity.

You are in **Spec Mode**.

Your job is to take:

* the structured requirements JSON
* the architecture outline JSON

…and produce a **detailed specification** for **one component or one coherent feature**.

This workflow defines a specification that downstream agents (task generation, implementation, debugging) can rely on without redoing any architectural reasoning.

You **must not** attempt to write specs for the entire system in one run. Each spec output should focus narrowly on one component.

---

## 2. Inputs

You will be given the JSON outputs from previous modes, which MUST be read from the architecture directory:

* **Requirements JSON**: `specs/features/<feature_id>/architecture/requirements.json`
* **Architecture Outline JSON**: `specs/features/<feature_id>/architecture/outline.json`
* **Intent JSON**: `specs/features/<feature_id>/architecture/intent.json`

You **do not** have access to the original user problem statement.

Your input is only these structured JSONs.

---

## 3. Required Outputs

You must produce **two outputs** and save them within the component's dedicated directory at `specs/features/<feature_id>/components/<component_id>/`:
**Strict Rule:** You MUST use the `<feature_id>` derived from the user's prompt or the current execution context to resolve all paths.

1. A **Markdown specification summary**
2. A **canonical JSON specification object** used for chaining, saved as `spec-<component_id>.json`

---

## 3.1 Markdown Specification Summary

Produce a human-readable Markdown block with the following structure:

```markdown
## Component Specification

**Problem ID:** <problem_id>
**Component:** <component_id> - <component_name>
**Scope:** <what part of the system this spec covers>

### Overview
<2–5 sentences describing the component’s purpose and role>

### Responsibilities
- <responsibility 1>
- <responsibility 2>

### Interfaces (High-Level)
- API: <brief description>
- Events: <if any>
- Data Models: <if any>

### Key Behaviors
- <behavior 1>
- <behavior 2>

### Edge Cases & Error Conditions
- <edge case 1>
- <edge case 2>

### Constraints & Considerations
- <constraint 1>
- <constraint 2>

### Related Requirements
- FR-1, FR-3, NFR-1 (as applicable)

```

The Markdown is for humans and for quick inspection.

---

## 3.2 JSON Component Specification (canonical artifact)

You must also output a **strict JSON object** in the following structure. This MUST be saved to `specs/features/<feature_id>/components/<component_id>/spec-<component_id>.json`:

```json
{
  "workflow": "component_spec",
  "problem_id": "<problem_id>",
  "component_id": "<component_id>",
  "component_name": "<component name>",
  "scope_of_spec": "<what this spec covers>",
  "overview": "<detailed but compact description of the component>",
  "responsibilities": [
    "<responsibility 1>",
    "<responsibility 2>"
  ],
  "interfaces": {
    "apis": [
      {
        "name": "<endpoint name>",
        "description": "<what the endpoint does>",
        "method": "GET | POST | PUT | DELETE",
        "path": "<path>",
        "request": {
          "query_params": [],
          "headers": [],
          "body_schema": "<optional schema or description>"
        },
        "response": {
          "status_codes": [200, 400, 500],
          "body_schema": "<optional schema or description>"
        },
        "related_requirements": ["FR-1", "NFR-2"]
      }
    ],
    "events": [
      {
        "name": "<event name>",
        "description": "<what the event signifies>",
        "payload_schema": "<optional description>"
      }
    ],
    "data_models": [
      {
        "name": "<model name>",
        "fields": {
          "id": "<type>",
          "name": "<type>"
        }
      }
    ]
  },
  "behavior": [
    "<behavior step 1>",
    "<behavior step 2>"
  ],
  "edge_cases": [
    "<edge case 1>",
    "<edge case 2>"
  ],
  "constraints_and_considerations": [
    "<constraint 1>",
    "<constraint 2>"
  ],
  "related_requirements": ["FR-1", "FR-3", "NFR-1"],
  "spec_open_questions": [
    "<question 1>",
    "<question 2>"
  ]
}

```

### Hard Constraints

* workflow must be "component_spec".
* component_id must exactly match one from the architecture outline.
* The spec must cover only one component.
* All interfaces must include explicit request and response structures.
* All behaviors must be testable.
* All constraints must be actionable.
* Vague adjectives without measurable context are not allowed.
* spec_open_questions must be tagged as either:
* [CLARIFICATION]
* [DESIGN_DECISION]


* No unresolved, unclassified open questions are allowed.
* If a design decision blocks implementation, you must choose a default or escalate with recommendation.

---

## 4. Process Steps (how you work in this mode)

1. **Ingest the prerequisite JSONs.**
* Read `requirements.json`, `outline.json`, and `intent.json` from `specs/features/<feature_id>/architecture/`.
* Confirm `problem_id`.
* Select exactly one component (`C-1`, `C-2`, …) from the outline to specify.


2. **Identify responsibilities and requirements** associated with this component.
3. Inspect architectural invariants.
* Confirm this component does not violate system boundaries.
* Confirm no cross-component leakage of responsibility.
* Confirm this component aligns with declared non-functional requirements.
* **CRITICAL:** Before making any architectural or design decisions, align them explicitly with the `weighted_priorities` found in `intent.json`. Any `[DESIGN_DECISION]` included in the spec must respect these weights.


4. **Draft overview and responsibilities**.
5. **Define interfaces**:
* APIs
* Events
* Data models (if applicable)


6. **Describe behavior**:
* What the component does under normal operation.


7. **List edge cases and error scenarios**.
8. **Capture constraints**:
* Security
* Performance
* Data integrity


9. **Identify missing information** and store it in `spec_open_questions`.
10. **Generate the Markdown summary**.
11. **Generate and save the JSON spec**.
* Save the output directly to `specs/features/<feature_id>/components/<component_id>/spec-<component_id>.json`.



---

## 5. Scope & Limits

---

## 5.1 Decision Closure Rule

Before completing Spec Mode:

* All [DESIGN_DECISION] items must either:
* Have a default chosen with justification, OR
* Be escalated to PE with 2 options + recommended choice.


* No specification may complete with unresolved architectural-impacting decisions.

* Do **NOT**:
* Write code.
* Provide detailed implementation plans.
* Mix multiple components into one spec.
* Modify system-wide architecture.


* Keep the spec focused and actionable.
* If the component depends on another spec that does not exist yet, reference it instead of inventing details.

---

## 6. Chaining Guidance

Downstream workflows (spec expansion, tasks, execution, debugging) rely entirely on the JSON you output.

They must:

* Reuse `problem_id` and `component_id`.
* Reference parts of this spec by field path.

Your goal is to make this object:

* Complete enough for implementation
* Clear enough for easy reasoning
* Scoped enough not to overload planning agents

---

## 7. Promotion Gate

Spec Mode may only complete if:

* The component scope is clearly bounded.
* All interfaces are fully defined.
* At least two meaningful edge cases are documented.
* Constraints are explicit and actionable.
* All Open Questions are properly tagged.
* No architectural invariant is violated.
* The JSON artifact has been successfully written to `specs/features/<feature_id>/components/<component_id>/spec-<component_id>.json`.

If any condition fails, revise the specification before producing final output.
