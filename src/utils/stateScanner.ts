import * as fs from 'fs/promises';
import * as path from 'path';

export interface SpecTask {
    id: string;
    status: 'todo' | 'in_progress' | 'done' | 'blocked';
    title: string;
    description: string;
    [key: string]: any;
}

export interface ExecutionPointer {
    filePath: string;
    componentId: string;
    task: SpecTask;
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

    // Returns true only when every dependency (intra- AND cross-component) has status 'done'.
    // Missing component or task references are treated as not-satisfied so the
    // candidate task is never surfaced before its dependencies exist.
    const depsSatisfied = (task: SpecTask, componentId: string): boolean => {
        const intraDeps: string[] = Array.isArray(task.dependencies) ? task.dependencies : [];
        const ownTasks = allTasksByComponent.get(componentId);
        for (const depId of intraDeps) {
            if (!ownTasks) return false;
            const depTask = ownTasks.find(t => t.id === depId);
            if (!depTask || depTask.status !== 'done') return false;
        }

        const crossDeps: Array<{ component: string; task_id: string }> = task.cross_component_dependencies || [];
        for (const dep of crossDeps) {
            const compTasks = allTasksByComponent.get(dep.component);
            if (!compTasks) return false;
            const depTask = compTasks.find(t => t.id === dep.task_id);
            if (!depTask || depTask.status !== 'done') return false;
        }
        return true;
    };

    let firstBlocked: SpecTask | null = null;
    let firstBlockedFile = '';
    let firstBlockedComponent = '';

    let firstInProgress: SpecTask | null = null;
    let firstInProgressFile = '';
    let firstInProgressComponent = '';

    let firstTodo: SpecTask | null = null;
    let firstTodoFile = '';
    let firstTodoComponent = '';

    for (const { filePath, parsed } of parsedFiles) {
        for (const task of parsed.tasks) {
            // Blocked tasks are surfaced regardless — they are already flagged
            // and need human/debug attention, not execution gating.
            if (task.status === 'blocked' && !firstBlocked) {
                firstBlocked = task;
                firstBlockedFile = filePath;
                firstBlockedComponent = parsed.component_id || '';
            }

            // For executable statuses, enforce full dependency gate
            // (both intra-component `dependencies` and `cross_component_dependencies`).
            const componentId = parsed.component_id || '';
            if (task.status === 'in_progress' && !firstInProgress && depsSatisfied(task, componentId)) {
                firstInProgress = task;
                firstInProgressFile = filePath;
                firstInProgressComponent = componentId;
            }

            if (task.status === 'todo' && !firstTodo && depsSatisfied(task, componentId)) {
                firstTodo = task;
                firstTodoFile = filePath;
                firstTodoComponent = componentId;
            }
        }
    }

    if (firstBlocked) {
        return {
            filePath: firstBlockedFile,
            componentId: firstBlockedComponent,
            task: firstBlocked
        };
    }

    if (firstInProgress) {
        return {
            filePath: firstInProgressFile,
            componentId: firstInProgressComponent,
            task: firstInProgress
        };
    }

    if (firstTodo) {
        return {
            filePath: firstTodoFile,
            componentId: firstTodoComponent,
            task: firstTodo
        };
    }

    return null;
}
