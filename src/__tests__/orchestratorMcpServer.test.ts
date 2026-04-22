import { OrchestratorMcpServer } from '../orchestratorMcpServer';
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import * as fs from 'fs';

jest.mock('fs', () => ({
    ...jest.requireActual('fs'),
    existsSync: jest.fn().mockReturnValue(true)
}));

jest.mock("@modelcontextprotocol/sdk/server/index.js", () => {
    return {
        Server: jest.fn().mockImplementation(() => {
            return {
                setRequestHandler: jest.fn(),
                connect: jest.fn(),
                close: jest.fn()
            };
        })
    };
});

describe('OrchestratorMcpExtension_TestSuite', () => {
    let mockSetRequestHandler: jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        // Extract the mocked setRequestHandler to intercept callbacks
        const mockServerInstance = (Server as jest.Mock).mock.results?.[0]?.value;
        if (!mockServerInstance) {
            // If it wasn't instantiated yet, we'll get it after new OrchestratorMcpServer()
        }
    });

    describe('C-2-TASK-1: Validate schema request type handlers restrict invalid payload types', () => {
        it('should throw missing property errors enforcing graceful internal server recovery mechanisms', async () => {
            const orchestrator = new OrchestratorMcpServer();
            
            // Re-fetch the mock instance after instantiation
            const results = (Server as jest.Mock).mock.results;
            if (!results || results.length === 0) throw new Error("Server mock not instantiated");
            const serverInstance = results[0]!.value;
            mockSetRequestHandler = serverInstance.setRequestHandler;

            // Find the CallToolRequestSchema handler
            const callToolCall = mockSetRequestHandler.mock.calls.find(call => call[0] === CallToolRequestSchema);
            expect(callToolCall).toBeDefined();

            const handler = callToolCall[1];

            // Craft a malformed request missing 'featureName'
            const maliciousRequest = {
                params: {
                    name: 'validate_task_graph',
                    arguments: {
                        projectRoot: '/some/dir'
                        // missing featureName
                    }
                }
            };

            const response = await handler(maliciousRequest, {} as any);
            
            expect(response.isError).toBe(true);
            expect(response.content[0].type).toBe('text');
            expect(response.content[0].text).toContain('Missing required arguments: projectRoot and featureName for validate_task_graph');
        });
    });

    describe('C-2-TASK-1/2/3: get_progress_report tool', () => {
        let aggregateTasksMock: jest.SpyInstance;

        beforeEach(() => {
            jest.clearAllMocks();
            const aggregatorModule = require('../utils/taskAggregator');
            aggregateTasksMock = jest.spyOn(aggregatorModule, 'aggregateTasks');
        });

        afterEach(() => {
            aggregateTasksMock.mockRestore();
        });

        function getHandler() {
            new OrchestratorMcpServer();
            const results = (Server as jest.Mock).mock.results;
            const serverInstance = results[results.length - 1]!.value;
            const callToolCall = serverInstance.setRequestHandler.mock.calls
                .find((call: any[]) => call[0] === CallToolRequestSchema);
            return callToolCall[1] as Function;
        }

        it('returns error when projectRoot is missing', async () => {
            const handler = getHandler();
            const res = await handler({ params: { name: 'get_progress_report', arguments: { featureName: 'my-feature' } } }, {} as any);
            expect(res.isError).toBe(true);
            expect(res.content[0].text).toContain('projectRoot is required');
        });

        it('returns error when featureName is missing', async () => {
            const handler = getHandler();
            const res = await handler({ params: { name: 'get_progress_report', arguments: { projectRoot: '/root' } } }, {} as any);
            expect(res.isError).toBe(true);
            expect(res.content[0].text).toContain('featureName is required');
        });

        it('returns error when featureName contains path traversal sequences', async () => {
            const handler = getHandler();
            const res = await handler({ params: { name: 'get_progress_report', arguments: { projectRoot: '/root', featureName: '../etc/passwd' } } }, {} as any);
            expect(res.isError).toBe(true);
            expect(res.content[0].text).toContain('path traversal');
        });

        it('returns structured progress report on success', async () => {
            aggregateTasksMock.mockResolvedValue({
                featureName: 'my-feature',
                components: [{ componentId: 'C-1', counts: { total: 2, done: 2, in_progress: 0, todo: 0, blocked: 0 } }],
                totals: { total: 2, done: 2, in_progress: 0, todo: 0, blocked: 0 },
                completionPct: 100.0,
                summary: '2/2 tasks done (100.0%) — 0 blocked, 0 in progress',
                warnings: []
            });

            const handler = getHandler();
            const res = await handler({ params: { name: 'get_progress_report', arguments: { projectRoot: '/root', featureName: 'my-feature' } } }, {} as any);

            expect(res.isError).toBeUndefined();
            expect(res.content[0].text).toBe('2/2 tasks done (100.0%) — 0 blocked, 0 in progress');
            expect(res.structuredContent.featureName).toBe('my-feature');
            expect(res.structuredContent.completionPct).toBe(100.0);
            expect(res.structuredContent.warnings).toHaveLength(0);
        });

        it('appends warning note to text when warnings are present', async () => {
            aggregateTasksMock.mockResolvedValue({
                featureName: 'my-feature',
                components: [],
                totals: { total: 0, done: 0, in_progress: 0, todo: 0, blocked: 0 },
                completionPct: 0.0,
                summary: '0/0 tasks done (0.0%) — 0 blocked, 0 in progress',
                warnings: ['C-1: invalid JSON in task file', 'C-2: task file not found or unreadable']
            });

            const handler = getHandler();
            const res = await handler({ params: { name: 'get_progress_report', arguments: { projectRoot: '/root', featureName: 'my-feature' } } }, {} as any);

            expect(res.content[0].text).toContain('2 warnings');
            expect(res.content[0].text).toContain('structuredContent.warnings');
            expect(res.structuredContent.warnings).toHaveLength(2);
        });

        it('returns error response when aggregateTasks throws', async () => {
            aggregateTasksMock.mockRejectedValue(new Error('disk read failure'));

            const handler = getHandler();
            const res = await handler({ params: { name: 'get_progress_report', arguments: { projectRoot: '/root', featureName: 'my-feature' } } }, {} as any);

            expect(res.isError).toBe(true);
            expect(res.content[0].text).toContain('Internal error during aggregation');
            expect(res.content[0].text).toContain('disk read failure');
        });
    });

    describe('C-2-TASK-2: Simulate validated workflow graph outputs', () => {
        let validateFeatureDependencyGraphMock: jest.SpyInstance;

        beforeEach(() => {
            const graphValidatorModule = require('../utils/graphValidator');
            validateFeatureDependencyGraphMock = jest.spyOn(graphValidatorModule, 'validateFeatureDependencyGraph');
        });

        afterEach(() => {
            validateFeatureDependencyGraphMock.mockRestore();
            jest.restoreAllMocks();
        });

        it('should correctly format success and failure error mapping string arrays', async () => {
            const orchestrator = new OrchestratorMcpServer();
            
            const results = (Server as jest.Mock).mock.results;
            if (!results || results.length === 0) throw new Error("Server mock not instantiated");
            const serverInstance = results[results.length - 1]!.value;
            mockSetRequestHandler = serverInstance.setRequestHandler;

            const callToolCall = mockSetRequestHandler.mock.calls.find(call => call[0] === CallToolRequestSchema);
            const handler = callToolCall[1];

            // 1. Test success mapping
            validateFeatureDependencyGraphMock.mockReturnValue({ isValid: true, errors: [], warnings: [] });
            const successRequest = {
                params: {
                    name: 'validate_task_graph',
                    arguments: { projectRoot: '/root', featureName: 'test-success' }
                }
            };
            const successRes = await handler(successRequest, {} as any);
            expect(successRes.content[0].text).toBe('Execution graph validation passed. Tasks are clear for processing.');

            // 2. Test failure formatting mapping
            validateFeatureDependencyGraphMock.mockReturnValue({
                isValid: false,
                errors: ['Deadlock loop detected', 'Missing feature ABC'],
                warnings: [],
            });
            const failRequest = {
                params: {
                    name: 'validate_task_graph',
                    arguments: { projectRoot: '/root', featureName: 'test-fail' }
                }
            };
            const failRes = await handler(failRequest, {} as any);
            expect(failRes.content[0].text).toContain('Graph validation failed with 2 errors:');
            expect(failRes.content[0].text).toContain('1. Deadlock loop detected');
            expect(failRes.content[0].text).toContain('2. Missing feature ABC');
        });
    });
});
