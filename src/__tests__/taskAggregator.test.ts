import * as fs from 'fs/promises';
import * as path from 'path';
import { aggregateTasks } from '../utils/taskAggregator';

jest.mock('fs/promises');

const PROJECT_ROOT = '/mock/project';
const FEATURE = 'my-feature';
const COMPONENTS_DIR = path.join(PROJECT_ROOT, 'specs', 'features', FEATURE, 'components');

function mockDirent(name: string, isDir: boolean) {
    return { name, isDirectory: () => isDir };
}

afterEach(() => jest.resetAllMocks());

// ── C-1-TASK-1: path resolution & discovery ──────────────────────────────────

describe('C-1-TASK-1: path resolution and discovery', () => {
    it('returns all-zero result with warning when components directory does not exist', async () => {
        (fs.access as jest.Mock).mockRejectedValue(new Error('ENOENT'));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.featureName).toBe(FEATURE);
        expect(result.totals.total).toBe(0);
        expect(result.totals.done).toBe(0);
        expect(result.totals.in_progress).toBe(0);
        expect(result.totals.todo).toBe(0);
        expect(result.totals.blocked).toBe(0);
        expect(result.completionPct).toBe(0.0);
        expect(result.warnings).toContain('components directory not found');
        expect(result.components).toHaveLength(0);
    });

    it('returns all-zero result with no warnings when components dir exists but is empty', async () => {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockResolvedValue([]);

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.totals.total).toBe(0);
        expect(result.warnings).toHaveLength(0);
        expect(result.components).toHaveLength(0);
    });

    it('reads and sorts component subdirectories lexicographically', async () => {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockImplementation((dir: string, opts?: any) => {
            if (opts?.withFileTypes && dir === COMPONENTS_DIR) {
                return Promise.resolve([
                    mockDirent('C-3', true),
                    mockDirent('C-1', true),
                    mockDirent('C-2', true),
                    mockDirent('README.md', false),
                ]);
            }
            return Promise.reject(new Error('unexpected readdir'));
        });
        (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify({ tasks: [{ id: 'T1', status: 'done' }] }));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        const ids = result.components.map(c => c.componentId);
        expect(ids).toEqual(['C-1', 'C-2', 'C-3']);
    });

    it('ignores non-directory entries in the components folder', async () => {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockImplementation((dir: string, opts?: any) => {
            if (opts?.withFileTypes && dir === COMPONENTS_DIR) {
                return Promise.resolve([
                    mockDirent('C-1', true),
                    mockDirent('some-file.json', false),
                ]);
            }
            return Promise.reject(new Error('unexpected readdir'));
        });
        (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify({ tasks: [{ id: 'T1', status: 'done' }] }));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        const ids = result.components.map(c => c.componentId);
        expect(ids).toEqual(['C-1']);
    });
});

// ── C-1-TASK-2: file parsing with error handling ─────────────────────────────

describe('C-1-TASK-2: per-component file parsing with error handling', () => {
    function setupOneComponent(componentId: string) {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockImplementation((dir: string, opts?: any) => {
            if (opts?.withFileTypes) return Promise.resolve([mockDirent(componentId, true)]);
            return Promise.resolve([]);
        });
    }

    it('skips a component with invalid JSON and adds a warning', async () => {
        setupOneComponent('C-1');
        (fs.readFile as jest.Mock).mockResolvedValue('not-valid-json{{{');

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.components).toHaveLength(0);
        expect(result.warnings.some(w => w.includes('C-1') && w.includes('invalid JSON'))).toBe(true);
    });

    it('skips a component whose task file is unreadable and adds a warning', async () => {
        setupOneComponent('C-1');
        (fs.readFile as jest.Mock).mockRejectedValue(new Error('ENOENT'));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.components).toHaveLength(0);
        expect(result.warnings.some(w => w.includes('C-1'))).toBe(true);
    });

    it('skips a component whose tasks field is not an array and adds a warning', async () => {
        setupOneComponent('C-1');
        (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify({ tasks: 'oops' }));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.components).toHaveLength(0);
        expect(result.warnings.some(w => w.includes('C-1') && w.includes("'tasks'"))).toBe(true);
    });

    it('continues aggregating remaining components after one fails', async () => {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockImplementation((dir: string, opts?: any) => {
            if (opts?.withFileTypes) {
                return Promise.resolve([mockDirent('C-1', true), mockDirent('C-2', true)]);
            }
            return Promise.resolve([]);
        });
        const goodData = JSON.stringify({ tasks: [{ id: 'T1', status: 'done' }] });
        (fs.readFile as jest.Mock).mockImplementation((p: string) => {
            if (p.includes('C-1')) return Promise.reject(new Error('ENOENT'));
            return Promise.resolve(goodData);
        });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.components).toHaveLength(1);
        expect(result.components[0]!.componentId).toBe('C-2');
        expect(result.warnings.some(w => w.includes('C-1'))).toBe(true);
    });
});

// ── C-1-TASK-3: status counting, totals, completion percentage ───────────────

describe('C-1-TASK-3: status counting and completion percentage', () => {
    function setupComponents(componentData: Record<string, object>) {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockImplementation((dir: string, opts?: any) => {
            if (opts?.withFileTypes) {
                return Promise.resolve(Object.keys(componentData).map(id => mockDirent(id, true)));
            }
            return Promise.resolve([]);
        });
        (fs.readFile as jest.Mock).mockImplementation((p: string) => {
            for (const [id, data] of Object.entries(componentData)) {
                if (p.includes(id)) return Promise.resolve(JSON.stringify(data));
            }
            return Promise.reject(new Error('not found'));
        });
    }

    it('counts each status correctly across a single component', async () => {
        setupComponents({
            'C-1': {
                tasks: [
                    { id: 'T1', status: 'done' },
                    { id: 'T2', status: 'in_progress' },
                    { id: 'T3', status: 'todo' },
                    { id: 'T4', status: 'blocked' },
                ],
            },
        });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.totals).toEqual({ total: 4, done: 1, in_progress: 1, todo: 1, blocked: 1 });
    });

    it('aggregates totals correctly across multiple components', async () => {
        setupComponents({
            'C-1': { tasks: [{ id: 'T1', status: 'done' }, { id: 'T2', status: 'done' }] },
            'C-2': { tasks: [{ id: 'T3', status: 'todo' }, { id: 'T4', status: 'in_progress' }] },
        });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.totals.total).toBe(4);
        expect(result.totals.done).toBe(2);
        expect(result.totals.todo).toBe(1);
        expect(result.totals.in_progress).toBe(1);
    });

    it('computes completionPct as done/total*100 rounded to one decimal', async () => {
        setupComponents({
            'C-1': { tasks: [{ id: 'T1', status: 'done' }, { id: 'T2', status: 'done' }, { id: 'T3', status: 'todo' }] },
        });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.completionPct).toBe(66.7);
    });

    it('returns completionPct 0.0 when total is 0', async () => {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockResolvedValue([]);

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.completionPct).toBe(0.0);
    });

    it('returns completionPct 100.0 when all tasks are done', async () => {
        setupComponents({ 'C-1': { tasks: [{ id: 'T1', status: 'done' }, { id: 'T2', status: 'done' }] } });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.completionPct).toBe(100.0);
    });

    it('returns completionPct 0.0 when all tasks are blocked', async () => {
        setupComponents({ 'C-1': { tasks: [{ id: 'T1', status: 'blocked' }, { id: 'T2', status: 'blocked' }] } });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.completionPct).toBe(0.0);
        expect(result.totals.blocked).toBe(2);
    });

    it('classifies unknown status as todo and appends a warning', async () => {
        setupComponents({ 'C-1': { tasks: [{ id: 'T1', status: 'wip' }] } });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.totals.todo).toBe(1);
        expect(result.warnings.some(w => w.includes('wip'))).toBe(true);
    });

    it('provides per-component breakdown', async () => {
        setupComponents({
            'C-1': { tasks: [{ id: 'T1', status: 'done' }] },
            'C-2': { tasks: [{ id: 'T2', status: 'todo' }, { id: 'T3', status: 'blocked' }] },
        });

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        const c1 = result.components.find(c => c.componentId === 'C-1')!;
        expect(c1.counts).toEqual({ total: 1, done: 1, in_progress: 0, todo: 0, blocked: 0 });

        const c2 = result.components.find(c => c.componentId === 'C-2')!;
        expect(c2.counts).toEqual({ total: 2, done: 0, in_progress: 0, todo: 1, blocked: 1 });
    });
});

// ── C-1-TASK-4: summary string and AggregateResult contract ─────────────────

describe('C-1-TASK-4: summary string and AggregateResult schema', () => {
    it('produces the correct summary string format', async () => {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockImplementation((dir: string, opts?: any) => {
            if (opts?.withFileTypes) return Promise.resolve([mockDirent('C-1', true)]);
            return Promise.resolve([]);
        });
        (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify({
            tasks: [
                { id: 'T1', status: 'done' },
                { id: 'T2', status: 'done' },
                { id: 'T3', status: 'in_progress' },
                { id: 'T4', status: 'blocked' },
                { id: 'T5', status: 'todo' },
            ],
        }));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.summary).toBe('2/5 tasks done (40.0%) — 1 blocked, 1 in progress');
    });

    it('returns empty warnings array when all files parse cleanly', async () => {
        (fs.access as jest.Mock).mockResolvedValue(undefined);
        (fs.readdir as jest.Mock).mockImplementation((dir: string, opts?: any) => {
            if (opts?.withFileTypes) return Promise.resolve([mockDirent('C-1', true)]);
            return Promise.resolve([]);
        });
        (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify({ tasks: [{ id: 'T1', status: 'done' }] }));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result.warnings).toHaveLength(0);
    });

    it('AggregateResult contains all required fields', async () => {
        (fs.access as jest.Mock).mockRejectedValue(new Error('ENOENT'));

        const result = await aggregateTasks({ projectRoot: PROJECT_ROOT, featureName: FEATURE });

        expect(result).toHaveProperty('featureName');
        expect(result).toHaveProperty('components');
        expect(result).toHaveProperty('totals');
        expect(result).toHaveProperty('completionPct');
        expect(result).toHaveProperty('summary');
        expect(result).toHaveProperty('warnings');
    });
});
