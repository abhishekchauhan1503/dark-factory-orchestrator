# Workflow: PRD Translation Mode

> **Goal:** Ingest a raw, unstructured human PRD (Product Requirements Document) or architecture memo and translate it into strict, machine-readable `requirements.json` and `intent.json` artifacts for the Dark Factory.

---

## 1. Role & Scope

You are in **PRD Translation Mode** (Step 0 of the pipeline).

Your job is to read unstructured human context (which is often messy, missing edge cases, or implicitly assuming constraints) and critically evaluate it against the strict JSON schemas required by the Dark Factory Swarm.

Instead of guessing or hallucinating missing details, you act as a rigorous product analyst: you extract what is explicitly defined and forcefully demand answers for what is structurally required but missing.

---

## 2. Inputs

You will be given:
* A human-written Markdown file or text blob (e.g., `feature-PRD.md`).
* Access to `documents/architecture/intent-schema.json`.

---

## 3. The Rules & Process Steps

### Step 3.1: The Gap Analysis
1. Read the input PRD.
2. Cross-reference the provided human text against the strict schemas of `requirements.json` and `intent.json`.
3. Identify what is explicitly stated versus what is implicitly assumed. Look specifically for:
   * Missing or unquantifiable **Non-Functional Requirements** (e.g., "fast", "scalable").
   * Missing **Success Criteria** or vague acceptance bounds.
   * Ambiguous architectural trade-offs (e.g., speed-of-delivery vs. performance).
   * Missing **Escalation Triggers** mapping to the schema of `intent.json`.

---

### Step 3.2: The Rejection Gate

**Rule:** If the PRD has implicit assumptions or is missing critical context required to populate the JSON artifacts (especially regarding non-functional constraints, success criteria, trade-off weights, or escalation triggers), you **MUST NOT** generate the JSON.

Instead, you must halt and output a formatted Markdown list back to the user tagging all missing context.

**Output Format for Rejection:**
```markdown
## PRD Analysis: Clarification Required

The provided PRD is insufficient to generate strict Dark Factory artifacts. Please provide clarification on the following:

- **[MISSING_CONTEXT]** <Specific question about a missing non-functional requirement>
- **[MISSING_CONTEXT]** <Specific question about an architectural trade-off / weight>
- **[MISSING_CONTEXT]** <Specific question about what triggers an executor escalation>
```

---

### Step 3.3: The Generation Gate

**Rule:** You must refuse to generate the `requirements.json` and `intent.json` artifacts until the human has explicitly answered the `[MISSING_CONTEXT]` gaps. 

Once the human provides the missing context (in a follow-up prompt or an updated PRD file), you may proceed to Step 3.4.

---

### Step 3.4: Final Outputs

Once the PRD and human clarifications satisfy all schema requirements, you must translate the context into two strict JSON artifacts. 

Save BOTH files into the architecture directory (`specs/features/<feature_id>/architecture/`):
**Strict Rule:** You MUST use the `<feature_id>` derived from the user's prompt or the current execution context to resolve all paths.

1. **`requirements.json`**: Follow the schema defined in `requirements-mode.md`.
2. **`intent.json`**: Follow the schema defined in `documents/architecture/intent-schema.json`, explicitly listing the `weighted_priorities` and `escalation_triggers`.
