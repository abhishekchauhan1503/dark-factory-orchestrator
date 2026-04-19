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

    it('should handle invalid JSON gracefully', async () => {
        (fs.readdir as jest.Mock).mockResolvedValue([
            'spec-to-task-c1.json'
        ]);

        (fs.readFile as jest.Mock).mockResolvedValue('invalid-json');

        const result = await getExecutionPointer(mockDir);
        expect(result).toBeNull();
    });
});
