import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { resolvePathInWorkingDir, isPathWithinWorkingDir } from '../tools/path-utils';

describe('Path Utilities', () => {
  const workingDir = '/test/sandbox';

  describe('resolvePathInWorkingDir', () => {
    describe('Valid paths', () => {
      it('should resolve simple relative path', () => {
        const result = resolvePathInWorkingDir('file.txt', workingDir);
        expect(result).toBe(path.join(workingDir, 'file.txt'));
      });

      it('should resolve nested relative path', () => {
        const result = resolvePathInWorkingDir('subdir/file.txt', workingDir);
        expect(result).toBe(path.join(workingDir, 'subdir/file.txt'));
      });

      it('should resolve current directory reference', () => {
        const result = resolvePathInWorkingDir('.', workingDir);
        expect(result).toBe(workingDir);
      });

      it('should resolve path with ./ prefix', () => {
        const result = resolvePathInWorkingDir('./file.txt', workingDir);
        expect(result).toBe(path.join(workingDir, 'file.txt'));
      });

      it('should handle deeply nested paths', () => {
        const result = resolvePathInWorkingDir('a/b/c/d/file.txt', workingDir);
        expect(result).toBe(path.join(workingDir, 'a/b/c/d/file.txt'));
      });

      it('should normalize path with redundant separators', () => {
        const result = resolvePathInWorkingDir('subdir//file.txt', workingDir);
        expect(result).toBe(path.join(workingDir, 'subdir/file.txt'));
      });

      it('should handle safe relative navigation within working dir', () => {
        const result = resolvePathInWorkingDir('a/../b/file.txt', workingDir);
        expect(result).toBe(path.join(workingDir, 'b/file.txt'));
      });
    });

    describe('Path traversal attacks', () => {
      it('should block single parent directory escape', () => {
        expect(() => resolvePathInWorkingDir('../file.txt', workingDir)).toThrow(
          'Security violation'
        );
      });

      it('should block multiple parent directory escapes', () => {
        expect(() => resolvePathInWorkingDir('../../../etc/passwd', workingDir)).toThrow(
          'Security violation'
        );
      });

      it('should block deeply nested escape attempt', () => {
        expect(() => resolvePathInWorkingDir('a/b/c/../../../../../../../../etc/passwd', workingDir)).toThrow(
          'Security violation'
        );
      });

      it('should handle backslashes as literal characters on Unix', () => {
        // On Unix systems, backslashes are literal characters, not path separators
        // So ..\\..\\file.txt is treated as a filename, not path traversal
        const result = resolvePathInWorkingDir('..\\..\\file.txt', workingDir);
        expect(result).toContain('file.txt');
      });

      it('should block absolute path outside working directory', () => {
        expect(() => resolvePathInWorkingDir('/etc/passwd', workingDir)).toThrow(
          'Security violation'
        );
      });

      it('should block path that resolves to parent of working directory', () => {
        expect(() => resolvePathInWorkingDir('..', workingDir)).toThrow(
          'Security violation'
        );
      });
    });

    describe('Edge cases', () => {
      it('should handle empty filename', () => {
        const result = resolvePathInWorkingDir('', workingDir);
        expect(result).toBe(workingDir);
      });

      it('should normalize working directory with trailing slash', () => {
        const result = resolvePathInWorkingDir('file.txt', workingDir + '/');
        expect(result).toBe(path.join(workingDir, 'file.txt'));
      });

      it('should work with relative working directory', () => {
        const relativeWorkingDir = './sandbox';
        const result = resolvePathInWorkingDir('file.txt', relativeWorkingDir);
        expect(result).toContain('sandbox');
        expect(result).toContain('file.txt');
      });

      it('should preserve file extension', () => {
        const result = resolvePathInWorkingDir('test.js', workingDir);
        expect(result).toBe(path.join(workingDir, 'test.js'));
      });

      it('should handle files without extension', () => {
        const result = resolvePathInWorkingDir('README', workingDir);
        expect(result).toBe(path.join(workingDir, 'README'));
      });

      it('should handle hidden files', () => {
        const result = resolvePathInWorkingDir('.gitignore', workingDir);
        expect(result).toBe(path.join(workingDir, '.gitignore'));
      });
    });

    describe('Error messages', () => {
      it('should include the attempted path in error message', () => {
        expect(() => resolvePathInWorkingDir('../../../etc/passwd', workingDir))
          .toThrow('../../../etc/passwd');
      });

      it('should include the working directory in error message', () => {
        expect(() => resolvePathInWorkingDir('../file.txt', workingDir))
          .toThrow(workingDir);
      });

      it('should indicate security violation', () => {
        expect(() => resolvePathInWorkingDir('../file.txt', workingDir))
          .toThrow('Security violation');
      });
    });
  });

  describe('isPathWithinWorkingDir', () => {
    it('should return true for valid relative path', () => {
      expect(isPathWithinWorkingDir('file.txt', workingDir)).toBe(true);
    });

    it('should return true for valid nested path', () => {
      expect(isPathWithinWorkingDir('subdir/file.txt', workingDir)).toBe(true);
    });

    it('should return false for parent directory escape', () => {
      expect(isPathWithinWorkingDir('../file.txt', workingDir)).toBe(false);
    });

    it('should return false for multiple escapes', () => {
      expect(isPathWithinWorkingDir('../../../etc/passwd', workingDir)).toBe(false);
    });

    it('should return false for absolute path outside working dir', () => {
      expect(isPathWithinWorkingDir('/etc/passwd', workingDir)).toBe(false);
    });

    it('should return true for current directory', () => {
      expect(isPathWithinWorkingDir('.', workingDir)).toBe(true);
    });

    it('should return true for empty path', () => {
      expect(isPathWithinWorkingDir('', workingDir)).toBe(true);
    });

    it('should return true for safe navigation within directory', () => {
      expect(isPathWithinWorkingDir('a/../b/file.txt', workingDir)).toBe(true);
    });

    it('should return false for complex escape attempt', () => {
      expect(isPathWithinWorkingDir('a/b/../../../../../../etc/passwd', workingDir)).toBe(false);
    });
  });

  describe('Integration scenarios', () => {
    it('should handle typical file write scenario', () => {
      const userInput = 'notes/daily.txt';
      const resolved = resolvePathInWorkingDir(userInput, workingDir);
      expect(resolved).toBe(path.join(workingDir, 'notes/daily.txt'));
    });

    it('should prevent malicious file read attempt', () => {
      const maliciousInput = '../../../../../../etc/shadow';
      expect(() => resolvePathInWorkingDir(maliciousInput, workingDir)).toThrow();
    });

    it('should validate before allowing file operation', () => {
      const userPath = 'data/config.json';
      if (isPathWithinWorkingDir(userPath, workingDir)) {
        const resolved = resolvePathInWorkingDir(userPath, workingDir);
        expect(resolved).toBe(path.join(workingDir, 'data/config.json'));
      }
    });

    it('should reject and prevent malicious operation', () => {
      const maliciousPath = '../../../root/.ssh/id_rsa';
      const isValid = isPathWithinWorkingDir(maliciousPath, workingDir);
      expect(isValid).toBe(false);
      expect(() => resolvePathInWorkingDir(maliciousPath, workingDir)).toThrow();
    });
  });
});
