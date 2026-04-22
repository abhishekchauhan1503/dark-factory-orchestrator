import * as fs from 'fs';
import * as path from 'path';

export interface TaskObject {
  id: string;
  status: string;
  title: string;
  description?: string;
  dependencies?: string[];
  [key: string]: any;
}

export interface TasksFile {
  workflow?: string;
  problem_id?: string;
  component_id: string;
  tasks: TaskObject[];
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
}

/**
 * Recursively locates all files matching tasks-*.json in a directory.
 */
function findTasksFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) {
    return fileList;
  }
  
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    if (fs.statSync(filePath).isDirectory()) {
      findTasksFiles(filePath, fileList);
    } else {
      if (file.startsWith('tasks-') && file.endsWith('.json')) {
        fileList.push(filePath);
      }
    }
  }
  return fileList;
}

/**
 * Validates the task dependency graph for a given feature directory.
 * @param docsDir The absolute path to the feature's specification component folder.
 */
export function validateFeatureDependencyGraph(docsDir: string): ValidationResult {
  const errors: string[] = [];
  
  try {
    const tasksFiles = findTasksFiles(docsDir);
    const parsedFiles: TasksFile[] = [];

    for (const filePath of tasksFiles) {
      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(content) as TasksFile;
        parsedFiles.push(parsed);
      } catch (e) {
        // Extract from spec: "Safely ignores syntax-broken JSON files without halting the entire validation execution."
        console.warn(`[GraphValidator] Ignoring malformed or unreadable file: ${filePath}`);
      }
    }

    const adjacencyList: Record<string, string[]> = {};

    const getUniversalKey = (compId: string, id: string) => {
      if (id.startsWith(`${compId}-`)) return id;
      if (id.includes('-TASK-')) return id; // Already looks like a universal formatting
      return `${compId}-${id}`;
    };

    for (const file of parsedFiles) {
      if (!file.component_id || !Array.isArray(file.tasks)) continue;

      for (const task of file.tasks) {
        if (!task || !task.id) continue;
        
        const nodeKey = getUniversalKey(file.component_id, task.id);
        const dependencies = Array.isArray(task.dependencies) ? task.dependencies : [];
        
        adjacencyList[nodeKey] = dependencies.map(dep => getUniversalKey(file.component_id, dep));
      }
    }

    const allNodeKeys = new Set(Object.keys(adjacencyList));

    for (const [nodeKey, dependencies] of Object.entries(adjacencyList)) {
      for (const dep of dependencies) {
        if (!allNodeKeys.has(dep)) {
          errors.push(`Missing dependency: Node '${nodeKey}' depends on '${dep}' which does not exist.`);
        }
        if (nodeKey === dep) {
          errors.push(`Self-dependency loop: Node '${nodeKey}' depends on itself.`);
        }
      }
    }

    // Validate cross_component_dependencies — referenced components and task IDs must exist
    for (const file of parsedFiles) {
      if (!file.component_id || !Array.isArray(file.tasks)) continue;
      for (const task of file.tasks) {
        if (!task || !task.id) continue;
        const crossDeps: Array<{ component: string; task_id: string }> = task.cross_component_dependencies || [];
        for (const dep of crossDeps) {
          const depFile = parsedFiles.find(f => f.component_id === dep.component);
          if (!depFile) {
            errors.push(`Cross-component dependency error: '${file.component_id}.${task.id}' references component '${dep.component}' which does not exist.`);
            continue;
          }
          const depTask = depFile.tasks.find((t: TaskObject) => t.id === dep.task_id);
          if (!depTask) {
            errors.push(`Cross-component dependency error: '${file.component_id}.${task.id}' references '${dep.component}.${dep.task_id}' which does not exist.`);
          }
        }
      }
    }

    const visitState: Record<string, number> = {};

    const detectCycle = (node: string, currentPath: string[]): boolean => {
      visitState[node] = 1; // visiting
      
      const deps = adjacencyList[node] || [];
      for (const dep of deps) {
        if (!allNodeKeys.has(dep)) continue; // ignore missing dependencies (handled above)
        
        if (visitState[dep] === 1) {
          const cyclePath = [...currentPath, dep].join(' -> ');
          errors.push(`Cyclic dependency detected: ${cyclePath}`);
          return true;
        }
        
        if (visitState[dep] !== 2) {
          currentPath.push(dep);
          const hasCycle = detectCycle(dep, currentPath);
          currentPath.pop();
          if (hasCycle) return true;
        }
      }
      
      visitState[node] = 2; // visited
      return false;
    };

    for (const node of allNodeKeys) {
      if (visitState[node] !== 2) {
        detectCycle(node, [node]);
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  } catch (error) {
    return {
      isValid: false,
      errors: [`Fatal error validating graph: ${(error as Error).message}`]
    };
  }
}
