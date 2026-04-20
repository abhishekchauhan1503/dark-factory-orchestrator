import { validateFeatureDependencyGraph } from '../utils/graphValidator';
import * as fs from 'fs';

jest.mock('fs');

describe('GraphValidatorEngine', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('C-1-TASK-1: Establish test boundaries and assert successful DAG mappings', () => {
    it('should natively assess recursive self-dependency graph validity handling pure DAG mapping correctly', () => {
      // Mock directory reading
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      // Simulate findTasksFiles finding one tasks file
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-1.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      // Simulate a valid DAG: Task 1 depends on Task 2.
      const mockFileContent = JSON.stringify({
        component_id: 'C-1',
        tasks: [
          {
            id: 'C-1-TASK-1',
            status: 'todo',
            title: 'Task 1',
            dependencies: ['C-1-TASK-2']
          },
          {
            id: 'C-1-TASK-2',
            status: 'todo',
            title: 'Task 2',
            dependencies: []
          }
        ]
      });

      (fs.readFileSync as jest.Mock).mockReturnValue(mockFileContent);

      const result = validateFeatureDependencyGraph('/mock/workspace/feature/components');
      
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('C-1-TASK-2: Verify missing dependency topology catches', () => {
    it('should explicitly catch missing dependency constraints natively stringifying error payloads', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-1.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      // Simulate a malicious tree: Task 1 depends on NON_EXISTENT_TASK
      const mockFileContent = JSON.stringify({
        component_id: 'C-1',
        tasks: [
          {
            id: 'C-1-TASK-1',
            status: 'todo',
            title: 'Task 1',
            dependencies: ['NON_EXISTENT_TASK']
          }
        ]
      });

      (fs.readFileSync as jest.Mock).mockReturnValue(mockFileContent);

      const result = validateFeatureDependencyGraph('/mock/workspace/feature/components');
      
      expect(result.isValid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toBe("Missing dependency: Node 'C-1-TASK-1' depends on 'C-1-NON_EXISTENT_TASK' which does not exist.");
    });
  });

  describe('C-1-TASK-3: Assert exhaustive circular logic cycle trapping', () => {
    it('should halt DFS recursion securely and report circular structural paths natively', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-1.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      // Simulate a cycle tree: Task A -> Task B -> Task A
      const mockFileContent = JSON.stringify({
        component_id: 'C-1',
        tasks: [
          {
            id: 'C-1-TASK-A',
            status: 'todo',
            title: 'Task A',
            dependencies: ['C-1-TASK-B']
          },
          {
            id: 'C-1-TASK-B',
            status: 'todo',
            title: 'Task B',
            dependencies: ['C-1-TASK-A']
          }
        ]
      });

      (fs.readFileSync as jest.Mock).mockReturnValue(mockFileContent);

      const result = validateFeatureDependencyGraph('/mock/workspace/feature/components');
      
      expect(result.isValid).toBe(false);
      // Because we visit both A and B in an undirected cyclic way, it might report multiple cycle paths (A->B->A and B->A->B depending on object root map).
      expect(result.errors.length).toBeGreaterThanOrEqual(1);
      expect(result.errors.some(err => err.includes('Cyclic dependency detected: C-1-TASK-A -> C-1-TASK-B -> C-1-TASK-A') || err.includes('Cyclic dependency detected: C-1-TASK-B -> C-1-TASK-A -> C-1-TASK-B'))).toBe(true);
    });
  });
});
