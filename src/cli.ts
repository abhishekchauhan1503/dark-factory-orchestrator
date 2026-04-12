#!/usr/bin/env node
import { OrchestratorMcpServer } from './orchestratorMcpServer';

const server = new OrchestratorMcpServer();
server.start().catch((err) => {
    console.error("Failed to start Orchestrator MCP server:", err);
    process.exit(1);
});
