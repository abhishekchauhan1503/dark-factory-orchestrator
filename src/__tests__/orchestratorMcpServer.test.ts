import { OrchestratorMcpServer } from '../orchestratorMcpServer';
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";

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
});
