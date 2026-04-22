import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema, GetPromptRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import path from "path";
import fs from "fs";
import { getExecutionPointer } from "./utils/stateScanner";
import { validateFeatureDependencyGraph } from "./utils/graphValidator";
import { aggregateTasks } from "./utils/taskAggregator";

export class OrchestratorMcpServer {
    private server: Server;

    constructor() {
        this.server = new Server(
            {
                name: "dark-factory-orchestrator",
                version: "1.0.0",
            },
            {
                capabilities: {
                    tools: {},
                    prompts: {},
                },
            }
        );

        this.setupHandlers();
    }

    private setupHandlers() {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => {
            return {
                tools: [
                    {
                        name: "get_next_task",
                        description: "Get the next open task from the Dark Factory orchestration state for a given feature/problem. AI workflow agents should use this to deterministically locate their next unit of work.",
                        inputSchema: {
                            type: "object",
                            properties: {
                                projectRoot: {
                                    type: "string",
                                    description: "The absolute path to the root of the target project repository"
                                },
                                featureName: {
                                    type: "string",
                                }
                            },
                            required: ["projectRoot", "featureName"]
                        }
                    },
                    {
                        name: "advance_factory",
                        description: "State-Aware Router: dynamically deduces the current SDLC phase and provides consolidated workflow instructions and architectural invariants.",
                        inputSchema: {
                            type: "object",
                            properties: {
                                projectRoot: {
                                    type: "string",
                                    description: "The absolute path to the root of the target project repository"
                                },
                                featureName: {
                                    type: "string",
                                    description: "The specific problem_id or feature name"
                                },
                                forceMode: {
                                    type: "string",
                                    description: "Optional. Force a specific workflow phase (e.g. 'backfill', 'requirements', 'execute'). Overrides dynamic state cascade."
                                }
                            },
                            required: ["projectRoot", "featureName"]
                        }
                    },
                    {
                        name: "submit_debug_report",
                        description: "Submit a canonical debug report and change task status from blocked to ready_for_fix.",
                        inputSchema: {
                            type: "object",
                            properties: {
                                projectRoot: { type: "string", description: "The absolute path to the root of the target project repository" },
                                problemId: { type: "string" },
                                componentId: { type: "string" },
                                taskId: { type: "string" },
                                symptom: { type: "string" },
                                hypotheses: { type: "array", items: { type: "string" } },
                                diagnostics: { type: "array", items: { type: "string" } },
                                likelyRootCause: { type: "string" },
                                proposedFix: { type: "string" }
                            },
                            required: ["projectRoot", "problemId", "componentId", "taskId", "symptom", "hypotheses", "diagnostics", "likelyRootCause", "proposedFix"]
                        }
                    },
                    {
                        name: "validate_task_graph",
                        description: "Evaluate a full feature directory and synchronously build + test the graph for cycles or missing dependencies.",
                        inputSchema: {
                            type: "object",
                            properties: {
                                projectRoot: {
                                    type: "string",
                                    description: "The absolute path to the root of the target project repository"
                                },
                                featureName: {
                                    type: "string",
                                    description: "The specific problem_id or feature name"
                                }
                            },
                            required: ["projectRoot", "featureName"]
                        }
                    },
                    {
                        name: "get_progress_report",
                        description: "Returns an aggregated progress report for a given feature: total task count, per-status counts (done/in_progress/todo/blocked), per-component breakdown, and overall completion percentage. Call this to check how far implementation has progressed without manually reading task files.",
                        inputSchema: {
                            type: "object",
                            properties: {
                                projectRoot: {
                                    type: "string",
                                    description: "The absolute path to the root of the target project repository"
                                },
                                featureName: {
                                    type: "string",
                                    description: "The specific problem_id or feature name"
                                }
                            },
                            required: ["projectRoot", "featureName"]
                        }
                    }
                ]
            };
        });

        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            const args = request.params.arguments as any;

            switch (request.params.name) {
                case "get_next_task": {
                    if (!args.projectRoot || !args.featureName) {
                        return { isError: true, content: [{ type: "text", text: "Missing required arguments: projectRoot and featureName" }] };
                    }

                    const docsDir = path.join(args.projectRoot, 'specs', 'features', args.featureName);

                    try {
                        let pointer = null;
                        if (fs.existsSync(docsDir)) {
                            pointer = await getExecutionPointer(docsDir);
                        }
                        if (pointer) {
                            return { content: [{ type: "text", text: JSON.stringify(pointer, null, 2) }] };
                        } else {
                            return { content: [{ type: "text", text: JSON.stringify({ message: "No tasks found or all tasks completed" }, null, 2) }] };
                        }
                    } catch (error: any) {
                        return { isError: true, content: [{ type: "text", text: `Failed to scan tasks: ${error.message}` }] };
                    }
                }
                case "advance_factory": {
                    if (!args.projectRoot || !args.featureName) {
                        return { isError: true, content: [{ type: "text", text: "Missing required arguments: projectRoot and featureName" }] };
                    }

                    const projectRoot = args.projectRoot as string;
                    const featureName = args.featureName as string;

                    const featureDir = path.join(projectRoot, 'specs', 'features', featureName);
                    const architectureDir = path.join(featureDir, 'architecture');
                    const componentsDir = path.join(featureDir, 'components');

                    let state = "COMPLETE";
                    let phaseFile = "";

                    const forceMode = args.forceMode as string;

                    // State Cascade Logic
                    if (forceMode) {
                        state = forceMode.toUpperCase();
                        phaseFile = `${forceMode.toLowerCase()}.md`;
                    } else if (!fs.existsSync(path.join(architectureDir, 'requirements.json')) && !fs.existsSync(path.join(featureDir, 'requirements.json'))) {
                        state = "REQUIREMENTS";
                        phaseFile = "requirements.md";
                    } else if (!fs.existsSync(path.join(architectureDir, 'outline.json')) && !fs.existsSync(path.join(featureDir, 'outline.json'))) {
                        state = "OUTLINE";
                        phaseFile = "outline.md";
                    } else {
                        let outlineContent = "";
                        if (fs.existsSync(path.join(architectureDir, 'outline.json'))) {
                            outlineContent = fs.readFileSync(path.join(architectureDir, 'outline.json'), 'utf-8');
                        } else {
                            outlineContent = fs.readFileSync(path.join(featureDir, 'outline.json'), 'utf-8');
                        }
                        const outline = JSON.parse(outlineContent);
                        const components = outline.components || [];

                        let allSpecsExist = true;
                        for (const comp of components) {
                            const compId = comp.id || comp;
                            const specPathTiered = path.join(componentsDir, compId, `spec-${compId}.json`);
                            const specPathFlat = path.join(featureDir, `spec-${compId}.json`);
                            if (!fs.existsSync(specPathTiered) && !fs.existsSync(specPathFlat)) {
                                allSpecsExist = false;
                                break;
                            }
                        }

                        if (!allSpecsExist) {
                            state = "SPEC";
                            phaseFile = "spec.md";
                        } else {
                            let allTasksExist = true;
                            for (const comp of components) {
                                const compId = comp.id || comp;
                                const taskPathTiered = path.join(componentsDir, compId, `tasks-${compId}.json`);
                                const taskPathFlat = path.join(featureDir, `tasks-${compId}.json`);
                                if (!fs.existsSync(taskPathTiered) && !fs.existsSync(taskPathFlat)) {
                                    allTasksExist = false;
                                    break;
                                }
                            }

                            if (!allTasksExist) {
                                state = "SPEC-TO-TASK";
                                phaseFile = "spec-to-task.md";
                            } else {
                                // Check task statuses using the updated scanner logic via pointer
                                try {
                                    const pointer = await getExecutionPointer(featureDir);
                                    if (pointer) {
                                        if (pointer.task.status === 'blocked') {
                                            state = "DEBUG";
                                            phaseFile = "debug.md";
                                        } else if (pointer.task.status === 'todo' || pointer.task.status === 'in_progress') {
                                            state = "EXECUTE";
                                            phaseFile = "execute.md";
                                        }
                                    }
                                } catch (e) {
                                    // Default to COMPLETE if things fail
                                }
                            }
                        }
                    }

                    if (state === "COMPLETE") {
                        return { content: [{ type: "text", text: "Feature is 100% complete. Halt execution." }] };
                    }

                    // Dynamic Prompt Assembly
                    const workflowsDir = path.join(__dirname, '..', 'workflows');
                    if (!fs.existsSync(workflowsDir)) {
                        return { isError: true, content: [{ type: "text", text: `Workflows directory not found at ${workflowsDir}. This indicates a broken installation. Reinstall the dark-factory-orchestrator package.` }] };
                    }

                    const invariantsPath = path.join(workflowsDir, 'invariants.md');
                    const phasePath = path.join(workflowsDir, phaseFile);

                    const invariantsContent = fs.existsSync(invariantsPath) ? fs.readFileSync(invariantsPath, 'utf-8') : "Invariants file not found.";
                    const phaseContent = fs.existsSync(phasePath) ? fs.readFileSync(phasePath, 'utf-8') : `Phase file ${phaseFile} not found.`;

                    const isExecutionPhase = state === "EXECUTE" || state === "DEBUG";

                    const assignmentText = isExecutionPhase
                        ? `Your assignment:\nUse your \`get_next_task\` tool with projectRoot="${projectRoot}" and featureName="${featureName}" to fetch your exact system state and marching orders.`
                        : `Your assignment:\nExecute the phase instructions above. Write all required artifacts to disk. When you have completed this phase, call \`advance_factory\` again with the same projectRoot and featureName to advance to the next phase.\n\nDO NOT call \`get_next_task\` — that tool is only for EXECUTE and DEBUG phases.`;

                    const finalPromptText = `You are a Dark Factory Agent.

<factory_invariants>
${invariantsContent}
</factory_invariants>

<phase_instructions>
${phaseContent}
</phase_instructions>

${assignmentText}

TRUST THE ORCHESTRATOR: Do not waste context window reading unrelated files to verify dependencies. Proceed immediately to your assignment.

CRITICAL SYSTEM RULE: When running Maven, NPM, or any package manager, you MUST use batch/quiet flags (e.g., \`mvn clean test -B -q\` or \`npm install --no-fund --no-audit --loglevel=error\`) to prevent terminal output from polluting your context window.`;

                    return { content: [{ type: "text", text: finalPromptText }] };
                }
                case "submit_debug_report": {
                    const { projectRoot, problemId, componentId, taskId, symptom, hypotheses, diagnostics, likelyRootCause, proposedFix } = args;

                    if (!projectRoot || !problemId || !componentId || !taskId || !symptom || !hypotheses || !diagnostics || !likelyRootCause || !proposedFix) {
                        return { isError: true, content: [{ type: "text", text: "Missing required arguments for submit_debug_report" }] };
                    }

                    const featureDir = path.join(projectRoot, 'specs', 'features', problemId);

                    const componentDir = path.join(featureDir, 'components', componentId);
                    if (!fs.existsSync(componentDir)) {
                        return { isError: true, content: [{ type: "text", text: `Component directory not found: ${componentDir}. Check that componentId matches exactly.` }] };
                    }

                    const tasksPath = path.join(componentDir, `tasks-${componentId}.json`);
                    if (fs.existsSync(tasksPath)) {
                        const tasksContent = fs.readFileSync(tasksPath, 'utf-8');
                        const parsed = JSON.parse(tasksContent);
                        if (parsed.tasks && Array.isArray(parsed.tasks)) {
                            const taskExists = parsed.tasks.some((task: any) => task.id === taskId);
                            if (!taskExists) {
                                return { isError: true, content: [{ type: "text", text: `Task ${taskId} not found in ${tasksPath}. Verify taskId matches the exact task ID.` }] };
                            }
                        }
                    }

                    const debugReportPath = path.join(componentDir, `debug-${taskId}.json`);
                    const report = {
                        workflow: "debug",
                        problem_id: problemId,
                        component_id: componentId,
                        task_id: taskId,
                        symptom: symptom,
                        hypotheses: hypotheses,
                        diagnostics: diagnostics,
                        likely_root_cause: likelyRootCause,
                        proposed_fix: proposedFix
                    };
                    fs.writeFileSync(debugReportPath, JSON.stringify(report, null, 2));

                    if (fs.existsSync(tasksPath)) {
                        const tasksContent = fs.readFileSync(tasksPath, 'utf-8');
                        const parsed = JSON.parse(tasksContent);
                        if (parsed.tasks && Array.isArray(parsed.tasks)) {
                            let updated = false;
                            for (const task of parsed.tasks) {
                                if (task.id === taskId && task.status === 'blocked') {
                                    task.status = 'ready_for_fix';
                                    updated = true;
                                }
                            }
                            if (updated) {
                                fs.writeFileSync(tasksPath, JSON.stringify(parsed, null, 2));
                            }
                        }
                    }

                    return { content: [{ type: "text", text: "Debug report successfully submitted. CRITICAL: You must now halt execution. Do not attempt to fix the bug yourself. The fix will be reviewed or picked up by an Execute agent." }] };
                }
                case "validate_task_graph": {
                    if (!args.projectRoot || !args.featureName) {
                        return { isError: true, content: [{ type: "text", text: "Missing required arguments: projectRoot and featureName for validate_task_graph" }] };
                    }

                    const projectRoot = args.projectRoot as string;
                    const featureName = args.featureName as string;

                    const featureDir = path.join(projectRoot, 'specs', 'features', featureName);

                    if (!fs.existsSync(featureDir)) {
                        return { isError: true, content: [{ type: "text", text: `Feature directory not found at ${featureDir}` }] };
                    }

                    try {
                        const validationResult = validateFeatureDependencyGraph(featureDir);
                        const warningBlock = validationResult.warnings.length > 0
                            ? `\n\nState-drift warnings (${validationResult.warnings.length}):\n` +
                              validationResult.warnings.map((w, ix) => `${ix + 1}. ${w}`).join('\n')
                            : '';

                        if (validationResult.isValid === true) {
                            const headline = validationResult.warnings.length > 0
                                ? `Execution graph is structurally valid but state drift was detected.${warningBlock}`
                                : 'Execution graph validation passed. Tasks are clear for processing.';
                            return { content: [{ type: "text", text: headline }] };
                        } else {
                            const errorList = validationResult.errors.map((err, ix) => `${ix + 1}. ${err}`).join('\n');
                            return { content: [{ type: "text", text: `Graph validation failed with ${validationResult.errors.length} errors:\n${errorList}${warningBlock}` }] };
                        }
                    } catch (error: any) {
                        return { isError: true, content: [{ type: "text", text: `Validation execution failed: ${error.message}` }] };
                    }
                }
                case "get_progress_report": {
                    const projectRoot = args.projectRoot as string | undefined;
                    const featureName = args.featureName as string | undefined;

                    if (!projectRoot || projectRoot.trim() === '') {
                        return { isError: true, content: [{ type: "text", text: "projectRoot is required and must be a non-empty string" }] };
                    }
                    if (!featureName || featureName.trim() === '') {
                        return { isError: true, content: [{ type: "text", text: "featureName is required and must be a non-empty string" }] };
                    }
                    if (featureName.includes('../') || featureName.includes('..\\')) {
                        return { isError: true, content: [{ type: "text", text: "featureName must not contain path traversal sequences" }] };
                    }

                    try {
                        const result = await aggregateTasks({ projectRoot, featureName });
                        const warningNote = result.warnings.length > 0
                            ? ` (${result.warnings.length} warning${result.warnings.length > 1 ? 's' : ''} — check structuredContent.warnings)`
                            : '';
                        return {
                            content: [{ type: "text", text: result.summary + warningNote }],
                            structuredContent: result
                        };
                    } catch (error: any) {
                        return { isError: true, content: [{ type: "text", text: `Internal error during aggregation: ${error.message}` }] };
                    }
                }
                default:
                    throw new Error("Tool not found");
            }
        });

        this.server.setRequestHandler(ListPromptsRequestSchema, async () => {
            return {
                prompts: [
                    {
                        name: "execute_next_task",
                        description: "Provides the precise instructions for an AI agent to execute the next available Dark Factory task.",
                        arguments: [
                            {
                                name: "projectRoot",
                                description: "The absolute path to the root of the target project repository",
                                required: true
                            },
                            {
                                name: "featureName",
                                description: "The specific problem_id or feature name",
                                required: true
                            }
                        ]
                    }
                ]
            };
        });

        this.server.setRequestHandler(GetPromptRequestSchema, async (request) => {
            if (request.params.name === "execute_next_task") {
                const projectRoot = request.params.arguments?.projectRoot;
                const featureName = request.params.arguments?.featureName;

                if (!projectRoot || !featureName) {
                    throw new Error("Missing required arguments: projectRoot and featureName");
                }

                return {
                    description: "Execute the next Dark Factory task",
                    messages: [
                        {
                            role: "user",
                            content: {
                                type: "text",
                                text: `Please act as a Dark Factory Execute Agent.\n\nBefore executing any code, you MUST:\n1. Call \`advance_factory\` with projectRoot="${projectRoot}" and featureName="${featureName}" to receive your phase instructions and architectural invariants.\n2. Use the \`get_next_task\` tool with projectRoot="${projectRoot}" and featureName="${featureName}" to fetch your exact assignment.\n\nOnce you receive the task JSON, execute it. Remember that the task is only done when all criteria are met, tests pass, and the artifacts are updated.`
                            }
                        }
                    ]
                };
            }

            throw new Error("Prompt not found");
        });
    }

    public async start(transport?: any) {
        if (!transport) {
            transport = new StdioServerTransport();
        }
        await this.server.connect(transport);
    }

    public async stop() {
        await this.server.close();
    }
}
