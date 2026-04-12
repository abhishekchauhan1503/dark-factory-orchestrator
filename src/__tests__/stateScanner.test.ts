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

    it('should handle invalid JSON gracefully', async () => {
        (fs.readdir as jest.Mock).mockResolvedValue([
            'spec-to-task-c1.json'
        ]);

        (fs.readFile as jest.Mock).mockResolvedValue('invalid-json');

        const result = await getExecutionPointer(mockDir);
        expect(result).toBeNull();
    });
});
