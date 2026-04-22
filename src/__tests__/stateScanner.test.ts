import * as fs from 'fs/promises';
import * as path from 'path';
import { getExecutionPointer } from '../utils/stateScanner';

jest.mock('fs/promises');

describe('stateScanner', () => {
    const mockDir = '/mock/docs/artifacts';

    afterEach(() => {
        jest.resetAllMocks();
    });

    it('should return null when no files match', async () => {
        (fs.readdir as jest.Mock).mockResolvedValue(['other-file.txt', 'spec-mode.json']);

        const result = await getExecutionPointer(mockDir);
        expect(result).toBeNull();
    });

    it('should prioritize in_progress over todo', async () => {
        (fs.readdir as jest.Mock).mockResolvedValue([
            'spec-to-task-c1.json',
            'spec-to-task-c2.json'
        ]);

        const c1Data = JSON.stringify({
            component_id: 'C-1',
            tasks: [
                { id: 'T1', status: 'done' },
                { id: 'T2', status: 'todo' }
            ]
        });

        const c2Data = JSON.stringify({
            component_id: 'C-2',
            tasks: [
                { id: 'T3', status: 'in_progress' },
                { id: 'T4', status: 'todo' }
            ]
        });

        (fs.readFile as jest.Mock).mockImplementation((filePath) => {
            if (filePath.endsWith('spec-to-task-c1.json')) return Promise.resolve(c1Data);
            if (filePath.endsWith('spec-to-task-c2.json')) return Promise.resolve(c2Data);
            return Promise.reject(new Error('File not found'));
        });

        const result = await getExecutionPointer(mockDir);
        expect(result).not.toBeNull();
        expect(result?.componentId).toBe('C-2');
        expect(result?.task.id).toBe('T3');
        expect(result?.task.status).toBe('in_progress');
    });

    it('should return the first todo if no in_progress exists', async () => {
        (fs.readdir as jest.Mock).mockResolvedValue([
            'spec-to-task-c1.json',
            'spec-to-task-c2.json'
        ]);

        const c1Data = JSON.stringify({
            component_id: 'C-1',
            tasks: [
                { id: 'T1', status: 'done' },
                { id: 'T2', status: 'todo' }
            ]
        });

        const c2Data = JSON.stringify({
            component_id: 'C-2',
            tasks: [
                { id: 'T3', status: 'todo' }
            ]
        });

        (fs.readFile as jest.Mock).mockImplementation((filePath) => {
            if (filePath.endsWith('spec-to-task-c1.json')) return Promise.resolve(c1Data);
            if (filePath.endsWith('spec-to-task-c2.json')) return Promise.resolve(c2Data);
            return Promise.reject(new Error('File not found'));
        });

        const result = await getExecutionPointer(mockDir);
        expect(result).not.toBeNull();
        expect(result?.componentId).toBe('C-1');
        expect(result?.task.id).toBe('T2');
    });

    it('should skip a todo task whose cross_component_dependencies are not done', async () => {
        const componentsPath = path.join(mockDir, 'components');

        (fs.readdir as jest.Mock).mockImplementation((dirPath: string, options?: any) => {
            if (dirPath === componentsPath && options?.withFileTypes) {
                return Promise.resolve([
                    { name: 'C-3', isDirectory: () => true },
                    { name: 'C-9', isDirectory: () => true },
                ]);
            }
            if (dirPath === path.join(componentsPath, 'C-3')) return Promise.resolve(['tasks-C-3.json']);
            if (dirPath === path.join(componentsPath, 'C-9')) return Promise.resolve(['tasks-C-9.json']);
            return Promise.resolve([]);
        });

        // C-3: TASK-A done, TASK-B todo but cross-dep on C-9/TASK-X (not done), TASK-C todo with no cross-deps
        const c3Data = JSON.stringify({
            component_id: 'C-3',
            tasks: [
                { id: 'TASK-A', status: 'done', title: 'done task', description: '' },
                { id: 'TASK-B', status: 'todo', title: 'blocked by cross dep', description: '',
                  dependencies: ['TASK-A'],
                  cross_component_dependencies: [{ component: 'C-9', task_id: 'TASK-X' }] },
                { id: 'TASK-C', status: 'todo', title: 'no cross deps', description: '' },
            ]
        });
        // C-9: TASK-X is still todo (not done)
        const c9Data = JSON.stringify({
            component_id: 'C-9',
            tasks: [
                { id: 'TASK-X', status: 'todo', title: 'C-9 task', description: '' },
            ]
        });

        (fs.readFile as jest.Mock).mockImplementation((filePath: string) => {
            if (filePath.endsWith('C-3/tasks-C-3.json')) return Promise.resolve(c3Data);
            if (filePath.endsWith('C-9/tasks-C-9.json')) return Promise.resolve(c9Data);
            return Promise.reject(new Error('File not found'));
        });

        const result = await getExecutionPointer(mockDir);
        expect(result).not.toBeNull();
        // TASK-B must be skipped; TASK-C has no cross-component deps and should be returned
        expect(result?.componentId).toBe('C-3');
        expect(result?.task.id).toBe('TASK-C');
    });

    it('should return a todo task once all its cross_component_dependencies are done', async () => {
        const componentsPath = path.join(mockDir, 'components');

        (fs.readdir as jest.Mock).mockImplementation((dirPath: string, options?: any) => {
            if (dirPath === componentsPath && options?.withFileTypes) {
                return Promise.resolve([
                    { name: 'C-3', isDirectory: () => true },
                    { name: 'C-9', isDirectory: () => true },
                ]);
            }
            if (dirPath === path.join(componentsPath, 'C-3')) return Promise.resolve(['tasks-C-3.json']);
            if (dirPath === path.join(componentsPath, 'C-9')) return Promise.resolve(['tasks-C-9.json']);
            return Promise.resolve([]);
        });

        const c3Data = JSON.stringify({
            component_id: 'C-3',
            tasks: [
                { id: 'TASK-B', status: 'todo', title: 'dep satisfied', description: '',
                  cross_component_dependencies: [{ component: 'C-9', task_id: 'TASK-X' }] },
            ]
        });
        // C-9 TASK-X is now done
        const c9Data = JSON.stringify({
            component_id: 'C-9',
            tasks: [
                { id: 'TASK-X', status: 'done', title: 'C-9 task done', description: '' },
            ]
        });

        (fs.readFile as jest.Mock).mockImplementation((filePath: string) => {
            if (filePath.endsWith('C-3/tasks-C-3.json')) return Promise.resolve(c3Data);
            if (filePath.endsWith('C-9/tasks-C-9.json')) return Promise.resolve(c9Data);
            return Promise.reject(new Error('File not found'));
        });

        const result = await getExecutionPointer(mockDir);
        expect(result).not.toBeNull();
        expect(result?.componentId).toBe('C-3');
        expect(result?.task.id).toBe('TASK-B');
    });

    it('should order C-2 before C-10 (numeric, not lexicographic)', async () => {
        const componentsPath = path.join(mockDir, 'components');

        (fs.readdir as jest.Mock).mockImplementation((dirPath: string, options?: any) => {
            if (dirPath === componentsPath && options?.withFileTypes) {
                return Promise.resolve([
                    { name: 'C-1', isDirectory: () => true },
                    { name: 'C-10', isDirectory: () => true },
                    { name: 'C-2', isDirectory: () => true },
                ]);
            }
            if (dirPath === path.join(componentsPath, 'C-1')) return Promise.resolve(['tasks-C-1.json']);
            if (dirPath === path.join(componentsPath, 'C-2')) return Promise.resolve(['tasks-C-2.json']);
            if (dirPath === path.join(componentsPath, 'C-10')) return Promise.resolve(['tasks-C-10.json']);
            return Promise.resolve([]);
        });

        (fs.readFile as jest.Mock).mockImplementation((filePath: string) => {
            if (filePath.endsWith('C-1/tasks-C-1.json')) return Promise.resolve(JSON.stringify({ component_id: 'C-1', tasks: [{ id: 'T1', status: 'done' }] }));
            if (filePath.endsWith('C-2/tasks-C-2.json')) return Promise.resolve(JSON.stringify({ component_id: 'C-2', tasks: [{ id: 'T2', status: 'todo' }] }));
            if (filePath.endsWith('C-10/tasks-C-10.json')) return Promise.resolve(JSON.stringify({ component_id: 'C-10', tasks: [{ id: 'T3', status: 'todo' }] }));
            return Promise.reject(new Error('File not found'));
        });

        const result = await getExecutionPointer(mockDir);
        expect(result).not.toBeNull();
        expect(result?.componentId).toBe('C-2');
        expect(result?.task.id).toBe('T2');
    });

    it('should skip a todo task whose intra-component dependency is not done', async () => {
        const componentsPath = path.join(mockDir, 'components');

        (fs.readdir as jest.Mock).mockImplementation((dirPath: string, options?: any) => {
            if (dirPath === componentsPath && options?.withFileTypes) {
                return Promise.resolve([
                    { name: 'C-1', isDirectory: () => true },
                ]);
            }
            if (dirPath === path.join(componentsPath, 'C-1')) return Promise.resolve(['tasks-C-1.json']);
            return Promise.resolve([]);
        });

        // TASK-A is still todo; TASK-B depends on TASK-A; TASK-C has no deps and should be picked.
        const c1Data = JSON.stringify({
            component_id: 'C-1',
            tasks: [
                { id: 'TASK-A', status: 'todo', title: 'prereq', description: '' },
                { id: 'TASK-B', status: 'todo', title: 'blocked by intra-dep', description: '', dependencies: ['TASK-A'] },
                { id: 'TASK-C', status: 'todo', title: 'no deps', description: '' },
            ]
        });

        (fs.readFile as jest.Mock).mockImplementation((filePath: string) => {
            if (filePath.endsWith('C-1/tasks-C-1.json')) return Promise.resolve(c1Data);
            return Promise.reject(new Error('File not found'));
        });

        const result = await getExecutionPointer(mockDir);
        expect(result).not.toBeNull();
        // TASK-A is first-in-file todo and is picked (no deps).
        expect(result?.task.id).toBe('TASK-A');
    });

    it('should skip an in_progress task whose intra-component dependency is not done', async () => {
        const componentsPath = path.join(mockDir, 'components');

        (fs.readdir as jest.Mock).mockImplementation((dirPath: string, options?: any) => {
            if (dirPath === componentsPath && options?.withFileTypes) {
                return Promise.resolve([
                    { name: 'C-1', isDirectory: () => true },
                    { name: 'C-2', isDirectory: () => true },
                ]);
            }
            if (dirPath === path.join(componentsPath, 'C-1')) return Promise.resolve(['tasks-C-1.json']);
            if (dirPath === path.join(componentsPath, 'C-2')) return Promise.resolve(['tasks-C-2.json']);
            return Promise.resolve([]);
        });

        // C-1 TASK-B is in_progress but its intra-dep TASK-A is still todo → must be skipped.
        // C-2 TASK-Z is a plain todo that should be surfaced instead.
        const c1Data = JSON.stringify({
            component_id: 'C-1',
            tasks: [
                { id: 'TASK-A', status: 'todo', title: 'prereq still open', description: '' },
                { id: 'TASK-B', status: 'in_progress', title: 'stuck in_progress', description: '', dependencies: ['TASK-A'] },
            ]
        });
        const c2Data = JSON.stringify({
            component_id: 'C-2',
            tasks: [
                { id: 'TASK-Z', status: 'todo', title: 'legitimate next', description: '' },
            ]
        });

        (fs.readFile as jest.Mock).mockImplementation((filePath: string) => {
            if (filePath.endsWith('C-1/tasks-C-1.json')) return Promise.resolve(c1Data);
            if (filePath.endsWith('C-2/tasks-C-2.json')) return Promise.resolve(c2Data);
            return Promise.reject(new Error('File not found'));
        });

        const result = await getExecutionPointer(mockDir);
        expect(result).not.toBeNull();
        // TASK-A (C-1) is a valid todo ahead of C-2 — it gets picked first.
        expect(result?.componentId).toBe('C-1');
        expect(result?.task.id).toBe('TASK-A');
    });

    it('should handle invalid JSON gracefully', async () => {
        (fs.readdir as jest.Mock).mockResolvedValue([
            'spec-to-task-c1.json'
        ]);

        (fs.readFile as jest.Mock).mockResolvedValue('invalid-json');

        const result = await getExecutionPointer(mockDir);
        expect(result).toBeNull();
    });
});
