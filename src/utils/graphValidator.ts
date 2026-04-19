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

    // TODO: Build adjacency list and check for self-dependencies, missing dependencies, and cycles.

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
