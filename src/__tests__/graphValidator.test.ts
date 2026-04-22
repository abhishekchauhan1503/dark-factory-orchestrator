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

  describe('cross_component_dependencies validation', () => {
    it('should report an error when a cross-component dependency references a non-existent component', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-3.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      const mockFileContent = JSON.stringify({
        component_id: 'C-3',
        tasks: [
          {
            id: 'TASK-9',
            status: 'todo',
            title: 'Task with cross-dep on missing component',
            dependencies: [],
            cross_component_dependencies: [
              { component: 'C-99', task_id: 'TASK-1' }
            ]
          }
        ]
      });

      (fs.readFileSync as jest.Mock).mockReturnValue(mockFileContent);

      const result = validateFeatureDependencyGraph('/mock/workspace/feature');

      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThanOrEqual(1);
      expect(result.errors.some(e => e.includes("C-3.TASK-9") && e.includes("C-99") && e.includes("does not exist"))).toBe(true);
    });

    it('should report an error when a cross-component dependency references a non-existent task', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      // Two task files — readdirSync returns them both from the same directory
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-3.json', 'tasks-C-9.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      const c3Content = JSON.stringify({
        component_id: 'C-3',
        tasks: [
          {
            id: 'TASK-9',
            status: 'todo',
            title: 'References missing task in C-9',
            dependencies: [],
            cross_component_dependencies: [
              { component: 'C-9', task_id: 'TASK-MISSING' }
            ]
          }
        ]
      });
      const c9Content = JSON.stringify({
        component_id: 'C-9',
        tasks: [
          { id: 'TASK-1', status: 'todo', title: 'C-9 task', dependencies: [] }
        ]
      });

      (fs.readFileSync as jest.Mock).mockImplementation((filePath: string) => {
        if (filePath.endsWith('tasks-C-3.json')) return c3Content;
        if (filePath.endsWith('tasks-C-9.json')) return c9Content;
        throw new Error('Unknown file');
      });

      const result = validateFeatureDependencyGraph('/mock/workspace/feature');

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes("C-3.TASK-9") && e.includes("C-9.TASK-MISSING") && e.includes("does not exist"))).toBe(true);
    });

    it('should pass when all cross_component_dependencies reference existing tasks', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-3.json', 'tasks-C-9.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      const c3Content = JSON.stringify({
        component_id: 'C-3',
        tasks: [
          {
            id: 'TASK-9',
            status: 'todo',
            title: 'Valid cross-dep',
            dependencies: [],
            cross_component_dependencies: [
              { component: 'C-9', task_id: 'TASK-1' }
            ]
          }
        ]
      });
      const c9Content = JSON.stringify({
        component_id: 'C-9',
        tasks: [
          { id: 'TASK-1', status: 'todo', title: 'C-9 task', dependencies: [] }
        ]
      });

      (fs.readFileSync as jest.Mock).mockImplementation((filePath: string) => {
        if (filePath.endsWith('tasks-C-3.json')) return c3Content;
        if (filePath.endsWith('tasks-C-9.json')) return c9Content;
        throw new Error('Unknown file');
      });

      const result = validateFeatureDependencyGraph('/mock/workspace/feature');

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('runtime-state drift warnings', () => {
    it('flags multiple in_progress tasks across components', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-1.json', 'tasks-C-2.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      const c1 = JSON.stringify({
        component_id: 'C-1',
        tasks: [{ id: 'TASK-A', status: 'in_progress', title: 'a', dependencies: [] }],
      });
      const c2 = JSON.stringify({
        component_id: 'C-2',
        tasks: [{ id: 'TASK-B', status: 'in_progress', title: 'b', dependencies: [] }],
      });

      (fs.readFileSync as jest.Mock).mockImplementation((filePath: string) => {
        if (filePath.endsWith('tasks-C-1.json')) return c1;
        if (filePath.endsWith('tasks-C-2.json')) return c2;
        throw new Error('Unknown file');
      });

      const result = validateFeatureDependencyGraph('/mock/workspace/feature');
      expect(result.isValid).toBe(true);
      expect(result.warnings.some(w => w.includes('Multiple in_progress tasks') && w.includes('C-1/TASK-A') && w.includes('C-2/TASK-B'))).toBe(true);
    });

    it('flags an in_progress task whose intra-component dependency is not done', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-1.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      const c1 = JSON.stringify({
        component_id: 'C-1',
        tasks: [
          { id: 'TASK-A', status: 'todo', title: 'prereq', dependencies: [] },
          { id: 'TASK-B', status: 'in_progress', title: 'stuck', dependencies: ['TASK-A'] },
        ],
      });

      (fs.readFileSync as jest.Mock).mockReturnValue(c1);

      const result = validateFeatureDependencyGraph('/mock/workspace/feature');
      expect(result.isValid).toBe(true);
      expect(result.warnings.some(w => w.includes('C-1/TASK-B') && w.includes('intra-component') && w.includes('C-1/TASK-A'))).toBe(true);
    });

    it('flags an in_progress task whose cross-component dependency is not done', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-1.json', 'tasks-C-9.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      const c1 = JSON.stringify({
        component_id: 'C-1',
        tasks: [
          {
            id: 'TASK-A',
            status: 'in_progress',
            title: 'stuck on cross',
            dependencies: [],
            cross_component_dependencies: [{ component: 'C-9', task_id: 'TASK-X' }],
          },
        ],
      });
      const c9 = JSON.stringify({
        component_id: 'C-9',
        tasks: [{ id: 'TASK-X', status: 'todo', title: 'prereq', dependencies: [] }],
      });

      (fs.readFileSync as jest.Mock).mockImplementation((filePath: string) => {
        if (filePath.endsWith('tasks-C-1.json')) return c1;
        if (filePath.endsWith('tasks-C-9.json')) return c9;
        throw new Error('Unknown file');
      });

      const result = validateFeatureDependencyGraph('/mock/workspace/feature');
      expect(result.isValid).toBe(true);
      expect(result.warnings.some(w => w.includes('C-1/TASK-A') && w.includes('cross-component') && w.includes('C-9/TASK-X'))).toBe(true);
    });

    it('does not flag a legitimately in_progress task whose deps are all done', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['tasks-C-1.json']);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

      const c1 = JSON.stringify({
        component_id: 'C-1',
        tasks: [
          { id: 'TASK-A', status: 'done', title: 'prereq', dependencies: [] },
          { id: 'TASK-B', status: 'in_progress', title: 'runnable', dependencies: ['TASK-A'] },
        ],
      });

      (fs.readFileSync as jest.Mock).mockReturnValue(c1);

      const result = validateFeatureDependencyGraph('/mock/workspace/feature');
      expect(result.isValid).toBe(true);
      expect(result.warnings).toHaveLength(0);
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
