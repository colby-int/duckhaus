import { spawn } from 'node:child_process';

export interface CommandResult {
  stderr: string;
  stdout: string;
}

export class CommandError extends Error {
  constructor(
    message: string,
    public command: string,
    public args: readonly string[],
    public exitCode: number | null,
    public stdout: string,
    public stderr: string,
  ) {
    super(message);
    this.name = 'CommandError';
  }
}

export function runCommand(
  command: string,
  args: readonly string[],
  options: { cwd?: string; timeoutMs?: number } = {},
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    let timedOut = false;
    const timeout = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill('SIGKILL');
        }, options.timeoutMs)
      : null;

    child.on('error', (error) => {
      if (timeout) clearTimeout(timeout);
      reject(
        new CommandError(
          `Failed to spawn ${command}: ${error.message}`,
          command,
          args,
          null,
          stdout,
          stderr,
        ),
      );
    });

    child.on('close', (code) => {
      if (timeout) clearTimeout(timeout);

      if (timedOut) {
        reject(
          new CommandError(
            `${command} timed out after ${options.timeoutMs}ms`,
            command,
            args,
            code,
            stdout,
            stderr,
          ),
        );
        return;
      }

      if (code !== 0) {
        reject(
          new CommandError(
            `${command} exited with code ${code}`,
            command,
            args,
            code,
            stdout,
            stderr,
          ),
        );
        return;
      }

      resolve({ stderr, stdout });
    });
  });
}
