import * as fs from 'fs/promises';
import * as path from 'path';

export interface SpecTask {
    id: string;
    status: 'todo' | 'in_progress' | 'done' | 'blocked';
    title: string;
    description: string;
    [key: string]: any;
}

export interface UnsatisfiedDependency {
    component: string;
    task_id: string;
    status: string;
}

export interface StuckInProgress {
    componentId: string;
    taskId: string;
    unsatisfied_dependencies: UnsatisfiedDependency[];
}

export interface ExecutionPointer {
    filePath: string;
    componentId: string;
    task: SpecTask;
    /**
     * Set when the returned pointer itself is an `in_progress` task whose
     * dependencies are not all `done`. Indicates state drift: the task was
     * marked in_progress but cannot actually be executed yet.
     */
    stuck_reason?: 'dependencies_not_satisfied';
    /**
     * Set when the returned pointer is legitimate work elsewhere but the
     * scanner also found `in_progress` tasks whose deps regressed. Agents
     * (and humans) should reconcile the drift separately.
     */
    warnings?: string[];
    /** Structured companion to `warnings[]`, one entry per stuck task. */
    stuck_in_progress?: StuckInProgress[];
}

export async function getExecutionPointer(docsDir: string): Promise<ExecutionPointer | null> {
    const specFiles: string[] = [];

    // 1. Try checking the new 3-tier structure under docsDir/components
    const componentsDir = path.join(docsDir, 'components');
    try {
        const compDirs = await fs.readdir(componentsDir, { withFileTypes: true });
        for (const dirent of compDirs) {
            if (dirent.isDirectory()) {
                const compDirPath = path.join(componentsDir, dirent.name);
                try {
                    const files = await fs.readdir(compDirPath);
                    for (const file of files) {
                        if ((file.startsWith('spec-to-task-') || file.startsWith('tasks-')) && file.endsWith('.json')) {
                            specFiles.push(path.join(compDirPath, file));
                        }
                    }
                } catch (err) {}
            }
        }
    } catch (e) {}

    // 2. Fall back to flat structure (backwards compatibility)
    try {
        const files = await fs.readdir(docsDir);
        for (const file of files) {
            if ((file.startsWith('spec-to-task-') || file.startsWith('tasks-')) && file.endsWith('.json')) {
                specFiles.push(path.join(docsDir, file));
            }
        }
    } catch (e) {}

    // Ensure predictable numeric execution order (C-2 before C-10)
    specFiles.sort((a, b) => {
        const numA = parseInt(a.match(/C-(\d+)/)?.[1] ?? '0', 10);
        const numB = parseInt(b.match(/C-(\d+)/)?.[1] ?? '0', 10);
        if (numA !== numB) return numA - numB;
        return a.localeCompare(b);
    });

    // Load all task files upfront so cross-component dependencies can be resolved
    interface ParsedFile { filePath: string; parsed: any; }
    const parsedFiles: ParsedFile[] = [];
    const allTasksByComponent = new Map<string, SpecTask[]>();

    for (const filePath of specFiles) {
        try {
            const data = await fs.readFile(filePath, 'utf-8');
            const parsed = JSON.parse(data);
            if (!parsed.tasks || !Array.isArray(parsed.tasks)) continue;
            parsedFiles.push({ filePath, parsed });
            if (parsed.component_id) {
                allTasksByComponent.set(parsed.component_id, parsed.tasks);
            }
        } catch (e) {
            // Ignore parse errors or read errors for individual files
        }
    }

    // Collect unsatisfied dependencies (intra- AND cross-component). An empty
    // array means every dep is `done`. Missing component or task references
    // are reported with status 'missing'.
    const unsatisfiedDeps = (task: SpecTask, componentId: string): UnsatisfiedDependency[] => {
        const missing: UnsatisfiedDependency[] = [];
        const intraDeps: string[] = Array.isArray(task.dependencies) ? task.dependencies : [];
        const ownTasks = allTasksByComponent.get(componentId);
        for (const depId of intraDeps) {
            const depTask = ownTasks?.find(t => t.id === depId);
            if (!depTask) {
                missing.push({ component: componentId, task_id: depId, status: 'missing' });
            } else if (depTask.status !== 'done') {
                missing.push({ component: componentId, task_id: depId, status: depTask.status });
            }
        }

        const crossDeps: Array<{ component: string; task_id: string }> = task.cross_component_dependencies || [];
        for (const dep of crossDeps) {
            const compTasks = allTasksByComponent.get(dep.component);
            const depTask = compTasks?.find(t => t.id === dep.task_id);
            if (!depTask) {
                missing.push({ component: dep.component, task_id: dep.task_id, status: 'missing' });
            } else if (depTask.status !== 'done') {
                missing.push({ component: dep.component, task_id: dep.task_id, status: depTask.status });
            }
        }
        return missing;
    };

    const depsSatisfied = (task: SpecTask, componentId: string): boolean =>
        unsatisfiedDeps(task, componentId).length === 0;

    let firstBlocked: SpecTask | null = null;
    let firstBlockedFile = '';
    let firstBlockedComponent = '';

    let firstInProgress: SpecTask | null = null;
    let firstInProgressFile = '';
    let firstInProgressComponent = '';

    let firstTodo: SpecTask | null = null;
    let firstTodoFile = '';
    let firstTodoComponent = '';

    // Any `in_progress` task whose deps are not satisfied. Indicates state
    // drift (the workflow optimistically flipped it without verifying deps,
    // or a dep regressed after pickup). Collected separately so we can
    // either surface the first one (when no real work is available) or
    // emit warnings alongside legitimate work.
    const stuckInProgress: Array<{ task: SpecTask; filePath: string; componentId: string; unsatisfied: UnsatisfiedDependency[] }> = [];

    for (const { filePath, parsed } of parsedFiles) {
        const componentId = parsed.component_id || '';
        for (const task of parsed.tasks) {
            // Blocked tasks are surfaced regardless — they are already flagged
            // and need human/debug attention, not execution gating.
            if (task.status === 'blocked' && !firstBlocked) {
                firstBlocked = task;
                firstBlockedFile = filePath;
                firstBlockedComponent = componentId;
            }

            if (task.status === 'in_progress') {
                const missing = unsatisfiedDeps(task, componentId);
                if (missing.length === 0) {
                    if (!firstInProgress) {
                        firstInProgress = task;
                        firstInProgressFile = filePath;
                        firstInProgressComponent = componentId;
                    }
                } else {
                    stuckInProgress.push({ task, filePath, componentId, unsatisfied: missing });
                }
            }

            if (task.status === 'todo' && !firstTodo && depsSatisfied(task, componentId)) {
                firstTodo = task;
                firstTodoFile = filePath;
                firstTodoComponent = componentId;
            }
        }
    }

    const buildStuckSummaries = (): { warnings: string[]; structured: StuckInProgress[] } => {
        const warnings = stuckInProgress.map(entry => {
            const depList = entry.unsatisfied
                .map(d => `${d.component}/${d.task_id}[${d.status}]`)
                .join(', ');
            return `Task ${entry.componentId}/${entry.task.id} is in_progress but has unsatisfied dependencies: ${depList}`;
        });
        const structured = stuckInProgress.map(entry => ({
            componentId: entry.componentId,
            taskId: entry.task.id,
            unsatisfied_dependencies: entry.unsatisfied,
        }));
        return { warnings, structured };
    };

    const attachStuckWarnings = <T extends ExecutionPointer>(pointer: T): T => {
        if (stuckInProgress.length === 0) return pointer;
        const { warnings, structured } = buildStuckSummaries();
        pointer.warnings = warnings;
        pointer.stuck_in_progress = structured;
        return pointer;
    };

    if (firstBlocked) {
        return attachStuckWarnings({
            filePath: firstBlockedFile,
            componentId: firstBlockedComponent,
            task: firstBlocked
        });
    }

    if (firstInProgress) {
        return attachStuckWarnings({
            filePath: firstInProgressFile,
            componentId: firstInProgressComponent,
            task: firstInProgress
        });
    }

    if (firstTodo) {
        return attachStuckWarnings({
            filePath: firstTodoFile,
            componentId: firstTodoComponent,
            task: firstTodo
        });
    }

    // No executable work found. If an orphaned `in_progress` task exists,
    // surface it explicitly with a stuck_reason so the caller can see why
    // the factory cannot advance, rather than returning null (which looks
    // like completion).
    const firstStuck = stuckInProgress[0];
    if (firstStuck) {
        const { warnings, structured } = buildStuckSummaries();
        return {
            filePath: firstStuck.filePath,
            componentId: firstStuck.componentId,
            task: firstStuck.task,
            stuck_reason: 'dependencies_not_satisfied',
            warnings,
            stuck_in_progress: structured,
        };
    }

    return null;
}
