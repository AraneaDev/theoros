import { describe, it } from 'vitest';
import { exec } from 'node:child_process';
import util from 'node:util';

const execAsync = util.promisify(exec);

describe('Build Configuration', () => {
  it('should compile the application without errors', async () => {
    // This runs the actual build process (vue-tsc && vite build)
    // It verifies that all dependencies, TS types, and CSS/PostCSS configs are valid.
    // We check exit code (via exec throwing on non-zero) rather than stderr content
    // since stderr may contain warnings that aren't actual errors.
    try {
      const { stderr } = await execAsync('npm run build', {
        cwd: process.cwd(),
        timeout: 300000 // 5 minute timeout (the build takes ~100s on a busy machine)
      });

      // Optionally log warnings for visibility (but don't fail on them)
      if (stderr && stderr.trim()) {
        console.log('Build warnings (non-fatal):', stderr);
      }
    } catch (error: any) {
      // exec throws when the command exits with non-zero code
      // This means the build actually failed
      throw new Error(
        `Build failed with exit code ${error.code || 'unknown'}\n` +
        `Stdout: ${error.stdout || '(none)'}\n` +
        `Stderr: ${error.stderr || '(none)'}`,
        { cause: error }
      );
    }
  }, 310000);
});
