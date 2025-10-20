import { describe, it, expect } from 'vitest';
import { executeCommandTool } from '../tools/shell';
import type { ToolContext } from '../tools/base';
import * as path from 'path';

const testContext: ToolContext = {
  workingDirectory: path.join(__dirname, '../../sandbox')
};

describe('Shell Tool (Sandboxed)', () => {
  describe('Safety Features', () => {
    it('should have correct tool definition', () => {
      expect(executeCommandTool.definition.function.name).toBe('execute_command');
      expect(executeCommandTool.definition.function.parameters.required).toContain('command');
    });

    it('should block dangerous commands - rm', async () => {
      const result = await executeCommandTool.execute({ command: 'rm -rf file.txt' }, testContext);
      // rm is blocked at whitelist level (not in allowed commands)
      expect(result).toContain('Error');
      expect(result.toLowerCase()).toContain('rm');
    });

    it('should block dangerous commands - curl', async () => {
      const result = await executeCommandTool.execute({ command: 'curl https://example.com' }, testContext);
      // curl is blocked at whitelist level (not in allowed commands)
      expect(result).toContain('Error');
      expect(result.toLowerCase()).toContain('curl');
    });

    it('should block command chaining with semicolon', async () => {
      const result = await executeCommandTool.execute({ command: 'cat file.txt; ls' }, testContext);
      // Semicolon is in the dangerous patterns list
      expect(result).toContain('dangerous pattern');
      expect(result).toContain(';');
    });

    it('should block command chaining with pipes', async () => {
      const result = await executeCommandTool.execute({ command: 'cat file.txt | grep test' }, testContext);
      expect(result).toContain('dangerous pattern');
      expect(result).toContain('|');
    });

    it('should block redirects', async () => {
      const result = await executeCommandTool.execute({ command: 'echo test > file.txt' }, testContext);
      expect(result).toContain('dangerous pattern');
      expect(result).toContain('>');
    });

    it('should block command substitution', async () => {
      const result = await executeCommandTool.execute({ command: 'echo $(whoami)' }, testContext);
      expect(result).toContain('dangerous pattern');
      expect(result).toContain('$(');
    });

    it('should block non-whitelisted commands', async () => {
      const result = await executeCommandTool.execute({ command: 'python script.py' }, testContext);
      expect(result).toContain('not in the allowed list');
    });

    it('should return error for empty command', async () => {
      const result = await executeCommandTool.execute({ command: '' }, testContext);
      expect(result).toBe('Error: No command provided');
    });
  });

  describe('Allowed Commands', () => {
    it('should allow ls command', async () => {
      const result = await executeCommandTool.execute({ command: 'ls' }, testContext);
      // Should not contain error about being blocked
      expect(result).not.toContain('not in the allowed list');
      expect(result).not.toContain('dangerous pattern');
    });

    it('should allow pwd command', async () => {
      const result = await executeCommandTool.execute({ command: 'pwd' }, testContext);
      expect(result).not.toContain('not in the allowed list');
      expect(result).toContain('sandbox'); // Should be in sandbox directory
    });

    it('should allow echo command', async () => {
      const result = await executeCommandTool.execute({ command: 'echo "test"' }, testContext);
      expect(result).not.toContain('not in the allowed list');
      expect(result).toContain('test');
    });

    it('should allow whoami command', async () => {
      const result = await executeCommandTool.execute({ command: 'whoami' }, testContext);
      expect(result).not.toContain('not in the allowed list');
    });

    it('should allow date command', async () => {
      const result = await executeCommandTool.execute({ command: 'date' }, testContext);
      expect(result).not.toContain('not in the allowed list');
    });
  });

  describe('Execution Context', () => {
    it('should execute in sandbox directory', async () => {
      const result = await executeCommandTool.execute({ command: 'pwd' }, testContext);
      expect(result).toContain('sandbox');
    });

    it('should be able to list sandbox contents', async () => {
      const result = await executeCommandTool.execute({ command: 'ls test-data' }, testContext);
      // Should see test files without errors
      expect(result).not.toContain('Error');
    });

    it('should be able to read sandbox files', async () => {
      const result = await executeCommandTool.execute({ command: 'cat test-data/file1.txt' }, testContext);
      expect(result).not.toContain('Error');
      expect(result).toContain('STDOUT');
    });
  });
});
