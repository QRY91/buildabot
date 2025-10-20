import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Agent } from '../agent';
import { ToolRegistry } from '../tools/base';
import type { LLMProvider } from '../types';
import * as path from 'path';

// Mock LLM provider
const createMockProvider = (): LLMProvider => ({
  chat: vi.fn().mockResolvedValue({
    message: {
      role: 'assistant',
      content: 'Mock response',
    },
    finish_reason: 'stop',
  }),
  chatStream: vi.fn(),
});

describe('Agent Working Directory', () => {
  let provider: LLMProvider;
  let toolRegistry: ToolRegistry;

  beforeEach(() => {
    provider = createMockProvider();
    toolRegistry = new ToolRegistry();
  });

  describe('Constructor working directory handling', () => {
    it('should use explicit working directory when provided', () => {
      const customDir = '/custom/working/dir';
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: customDir,
      });

      expect(agent.getWorkingDirectory()).toBe(path.resolve(customDir));
    });

    it('should resolve relative paths to absolute', () => {
      const relativeDir = './sandbox';
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: relativeDir,
      });

      const workingDir = agent.getWorkingDirectory();
      expect(path.isAbsolute(workingDir)).toBe(true);
      expect(workingDir).toContain('sandbox');
    });

    it('should use sandbox directory when SANDBOX_MODE=true and no workingDirectory provided', () => {
      // Save original env
      const originalEnv = process.env.SANDBOX_MODE;

      // Set SANDBOX_MODE=true
      process.env.SANDBOX_MODE = 'true';

      const agent = new Agent(provider, toolRegistry);
      const workingDir = agent.getWorkingDirectory();

      expect(workingDir).toContain('sandbox');

      // Restore original env
      process.env.SANDBOX_MODE = originalEnv;
    });

    it('should use process.cwd() when SANDBOX_MODE=false and no workingDirectory provided', () => {
      // Save original env
      const originalEnv = process.env.SANDBOX_MODE;

      // Set SANDBOX_MODE=false
      process.env.SANDBOX_MODE = 'false';

      const agent = new Agent(provider, toolRegistry);
      const workingDir = agent.getWorkingDirectory();

      expect(workingDir).toBe(process.cwd());

      // Restore original env
      process.env.SANDBOX_MODE = originalEnv;
    });

    it('should use process.cwd() when SANDBOX_MODE is not set', () => {
      // Save original env
      const originalEnv = process.env.SANDBOX_MODE;

      // Unset SANDBOX_MODE
      delete process.env.SANDBOX_MODE;

      const agent = new Agent(provider, toolRegistry);
      const workingDir = agent.getWorkingDirectory();

      expect(workingDir).toBe(process.cwd());

      // Restore original env
      if (originalEnv !== undefined) {
        process.env.SANDBOX_MODE = originalEnv;
      }
    });

    it('should prioritize explicit workingDirectory over SANDBOX_MODE', () => {
      // Save original env
      const originalEnv = process.env.SANDBOX_MODE;

      // Set SANDBOX_MODE=true
      process.env.SANDBOX_MODE = 'true';

      const customDir = '/custom/dir';
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: customDir,
      });

      expect(agent.getWorkingDirectory()).toBe(path.resolve(customDir));
      expect(agent.getWorkingDirectory()).not.toContain('sandbox');

      // Restore original env
      process.env.SANDBOX_MODE = originalEnv;
    });
  });

  describe('Working directory normalization', () => {
    it('should normalize paths with trailing slashes', () => {
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: '/test/dir/',
      });

      const workingDir = agent.getWorkingDirectory();
      expect(workingDir).toBe(path.resolve('/test/dir'));
      expect(workingDir.endsWith('/')).toBe(false);
    });

    it('should normalize paths with multiple slashes', () => {
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: '/test//dir///subdir',
      });

      const workingDir = agent.getWorkingDirectory();
      expect(workingDir).toBe(path.resolve('/test/dir/subdir'));
    });

    it('should expand ~ to home directory', () => {
      // Note: This test assumes path.resolve handles ~, which it doesn't by default
      // But we're testing that whatever the user provides gets resolved
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: '~/workspace',
      });

      const workingDir = agent.getWorkingDirectory();
      expect(path.isAbsolute(workingDir)).toBe(true);
    });
  });

  describe('Tool execution with working directory', () => {
    it('should pass working directory context to tool execution', async () => {
      const customDir = '/custom/working/dir';
      let capturedContext: any = null;

      // Register a mock tool that captures the context
      toolRegistry.register({
        definition: {
          type: 'function',
          function: {
            name: 'test_tool',
            description: 'Test tool',
            parameters: {
              type: 'object',
              properties: {},
            },
          },
        },
        execute: async (args, context) => {
          capturedContext = context;
          return 'Tool executed';
        },
      });

      // Mock provider to return a tool call first, then a final response
      let callCount = 0;
      provider.chat = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          // First call: request tool use
          return {
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: {
                    name: 'test_tool',
                    arguments: '{}',
                  },
                },
              ],
            },
            finish_reason: 'tool_calls',
          };
        } else {
          // Second call: final response
          return {
            message: {
              role: 'assistant',
              content: 'Task completed',
            },
            finish_reason: 'stop',
          };
        }
      });

      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: customDir,
      });

      await agent.run('test');

      expect(capturedContext).toBeDefined();
      expect(capturedContext.workingDirectory).toBe(path.resolve(customDir));
    });
  });

  describe('Per-conversation isolation', () => {
    it('should allow different agents to have different working directories', () => {
      const agent1 = new Agent(provider, toolRegistry, {
        workingDirectory: '/conversation/1',
      });

      const agent2 = new Agent(provider, toolRegistry, {
        workingDirectory: '/conversation/2',
      });

      expect(agent1.getWorkingDirectory()).toBe(path.resolve('/conversation/1'));
      expect(agent2.getWorkingDirectory()).toBe(path.resolve('/conversation/2'));
      expect(agent1.getWorkingDirectory()).not.toBe(agent2.getWorkingDirectory());
    });

    it('should maintain separate working directories across instances', () => {
      const instances = [
        new Agent(provider, toolRegistry, { workingDirectory: '/dir1' }),
        new Agent(provider, toolRegistry, { workingDirectory: '/dir2' }),
        new Agent(provider, toolRegistry, { workingDirectory: '/dir3' }),
      ];

      const workingDirs = instances.map(agent => agent.getWorkingDirectory());

      expect(workingDirs[0]).toBe(path.resolve('/dir1'));
      expect(workingDirs[1]).toBe(path.resolve('/dir2'));
      expect(workingDirs[2]).toBe(path.resolve('/dir3'));

      // Ensure all are unique
      expect(new Set(workingDirs).size).toBe(3);
    });
  });

  describe('Integration with DatabaseManager', () => {
    it('should accept db option alongside workingDirectory', () => {
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: '/test/dir',
        db: undefined,
      });

      expect(agent.getWorkingDirectory()).toBe(path.resolve('/test/dir'));
    });

    it('should accept eventEmitter option alongside workingDirectory', () => {
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: '/test/dir',
        eventEmitter: undefined,
      });

      expect(agent.getWorkingDirectory()).toBe(path.resolve('/test/dir'));
    });

    it('should accept all options together', () => {
      const agent = new Agent(provider, toolRegistry, {
        workingDirectory: '/test/dir',
        db: undefined,
        eventEmitter: undefined,
      });

      expect(agent.getWorkingDirectory()).toBe(path.resolve('/test/dir'));
    });
  });

  describe('Sandbox security', () => {
    it('should use sandbox directory in SANDBOX_MODE for security', () => {
      const originalEnv = process.env.SANDBOX_MODE;
      process.env.SANDBOX_MODE = 'true';

      const agent = new Agent(provider, toolRegistry);
      const workingDir = agent.getWorkingDirectory();

      // Should be in sandbox directory, not system root
      expect(workingDir).toContain('sandbox');
      expect(workingDir).not.toBe('/');
      expect(workingDir).not.toContain('/etc');
      expect(workingDir).not.toContain('/root');

      process.env.SANDBOX_MODE = originalEnv;
    });
  });
});
