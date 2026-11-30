import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function localCodeRunnerPlugin(): Plugin {
  return {
    name: 'voicecode-local-runner',
    configureServer(server) {
      server.middlewares.use('/api/execute', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });

        req.on('end', async () => {
          res.setHeader('Content-Type', 'application/json');
          try {
            const { language, code } = JSON.parse(body || '{}') as {
              language?: string;
              code?: string;
            };

            if (!language || typeof code !== 'string') {
              res.statusCode = 400;
              res.end(JSON.stringify({ success: false, stderr: 'Missing language or code.' }));
              return;
            }

            if (language === 'python' || language === 'javascript') {
              const dir = await mkdtemp(join(tmpdir(), 'voicecode-'));
              try {
                const isPy = language === 'python';
                const filePath = join(dir, isPy ? 'main.py' : 'main.mjs');
                await writeFile(filePath, code, 'utf8');
                const cmd = isPy ? 'python' : 'node';

                const result = await new Promise<{
                  stdout: string;
                  stderr: string;
                  exitCode: number;
                }>((resolve) => {
                  execFile(cmd, [filePath], { timeout: 5000, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
                    if (err) {
                      const codeVal = typeof (err as { code?: unknown }).code === 'number'
                        ? (err as { code: number }).code
                        : 1;
                      resolve({
                        stdout: stdout || '',
                        stderr: stderr || err.message,
                        exitCode: codeVal,
                      });
                    } else {
                      resolve({ stdout: stdout || '', stderr: stderr || '', exitCode: 0 });
                    }
                  });
                });

                res.end(
                  JSON.stringify({
                    success: result.exitCode === 0,
                    stdout: result.stdout,
                    stderr: result.stderr,
                    mode: 'native',
                  }),
                );
              } finally {
                await rm(dir, { recursive: true, force: true });
              }
              return;
            }

            // For C, C++, Java: signal client to use its built-in educational interpreter/validator
            res.end(
              JSON.stringify({
                success: false,
                mode: 'unsupported-native',
                stderr: `Native compiler for ${language} not invoked; using built-in simulator.`,
              }),
            );
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                success: false,
                stderr: err instanceof Error ? err.message : 'Execution error',
              }),
            );
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localCodeRunnerPlugin()],
});
