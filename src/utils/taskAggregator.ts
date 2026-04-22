import * as fs from 'fs/promises';
import * as path from 'path';

export interface StatusCounts {
    total: number;
    done: number;
    in_progress: number;
    todo: number;
    blocked: number;
}

export interface ComponentBreakdown {
    componentId: string;
    counts: StatusCounts;
}

export interface AggregateResult {
    featureName: string;
    components: ComponentBreakdown[];
    totals: StatusCounts;
    completionPct: number;
    summary: string;
    warnings: string[];
}

function zeroTotals(): StatusCounts {
    return { total: 0, done: 0, in_progress: 0, todo: 0, blocked: 0 };
}

function emptyResult(featureName: string, warnings: string[]): AggregateResult {
    return {
        featureName,
        components: [],
        totals: zeroTotals(),
        completionPct: 0.0,
        summary: '0/0 tasks done (0.0%) — 0 blocked, 0 in progress',
        warnings,
    };
}

export async function aggregateTasks(params: { projectRoot: string; featureName: string }): Promise<AggregateResult> {
    const { projectRoot, featureName } = params;
    const componentsDir = path.join(projectRoot, 'specs', 'features', featureName, 'components');

    // Check components directory exists
    try {
        await fs.access(componentsDir);
    } catch {
        return emptyResult(featureName, ['components directory not found']);
    }

    // Read and sort component subdirectories lexicographically
    const entries = await fs.readdir(componentsDir, { withFileTypes: true });
    const componentIds = entries
        .filter(e => e.isDirectory())
        .map(e => e.name)
        .sort((a, b) => a.localeCompare(b));

    if (componentIds.length === 0) {
        return emptyResult(featureName, []);
    }

    const warnings: string[] = [];
    const components: ComponentBreakdown[] = [];

    for (const componentId of componentIds) {
        const taskFilePath = path.join(componentsDir, componentId, `tasks-${componentId}.json`);
        let raw: string;
        try {
            raw = await fs.readFile(taskFilePath, 'utf-8');
        } catch {
            warnings.push(`${componentId}: task file not found or unreadable`);
            continue;
        }

        let parsed: any;
        try {
            parsed = JSON.parse(raw);
        } catch {
            warnings.push(`${componentId}: invalid JSON in task file`);
            continue;
        }

        if (!parsed.tasks || !Array.isArray(parsed.tasks)) {
            warnings.push(`${componentId}: missing or invalid 'tasks' array`);
            continue;
        }

        const counts = zeroTotals();
        for (const task of parsed.tasks) {
            counts.total++;
            const status: string = task.status ?? 'unknown';
            if (status === 'done') counts.done++;
            else if (status === 'in_progress') counts.in_progress++;
            else if (status === 'blocked') counts.blocked++;
            else {
                counts.todo++;
                if (status !== 'todo') {
                    warnings.push(`${componentId}/${task.id ?? '?'}: unknown status '${status}', counted as todo`);
                }
            }
        }

        components.push({ componentId, counts });
    }

    const totals = zeroTotals();
    for (const { counts } of components) {
        totals.total += counts.total;
        totals.done += counts.done;
        totals.in_progress += counts.in_progress;
        totals.todo += counts.todo;
        totals.blocked += counts.blocked;
    }

    const completionPct = totals.total === 0
        ? 0.0
        : Math.round((totals.done / totals.total) * 1000) / 10;

    const summary = `${totals.done}/${totals.total} tasks done (${completionPct.toFixed(1)}%) — ${totals.blocked} blocked, ${totals.in_progress} in progress`;

    return { featureName, components, totals, completionPct, summary, warnings };
}
