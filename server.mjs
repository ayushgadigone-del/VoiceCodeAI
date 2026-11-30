import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const DIST_DIR = resolve('dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

async function handleExecute(req, res) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
  }
  res.setHeader('Content-Type', 'application/json');
  try {
    const { language, code } = JSON.parse(body || '{}');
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
        const cmd = isPy ? 'python3' : 'node';

        const result = await new Promise((resolveRun) => {
          execFile(cmd, [filePath], { timeout: 5000, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
            if (err) {
              resolveRun({
                stdout: stdout || '',
                stderr: stderr || err.message,
                exitCode: typeof err.code === 'number' ? err.code : 1,
              });
            } else {
              resolveRun({ stdout: stdout || '', stderr: stderr || '', exitCode: 0 });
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

    res.end(
      JSON.stringify({
        success: false,
        mode: 'unsupported-native',
        stderr: `Native compiler for ${language} not invoked; using built-in simulator.`,
      }),
    );
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ success: false, stderr: err instanceof Error ? err.message : 'Execution error' }));
  }
}

async function serveStatic(urlPath, res) {
  const cleanPath = urlPath.split('?')[0].replace(/^\/+/, '');
  let filePath = resolve(DIST_DIR, cleanPath || 'index.html');

  // Prevent path traversal outside dist/
  if (!filePath.startsWith(DIST_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  try {
    const info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = join(filePath, 'index.html');
    }
  } catch {
    filePath = join(DIST_DIR, 'index.html');
  }

  const data = await readFile(filePath);
  const ext = extname(filePath);
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  res.end(data);
}

const server = createServer((req, res) => {
  if (req.url === '/api/execute' && req.method === 'POST') {
    void handleExecute(req, res);
    return;
  }
  void serveStatic(req.url || '/', res).catch((err) => {
    res.statusCode = 500;
    res.end(err instanceof Error ? err.message : 'Server error');
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`VoiceCode AI listening on http://0.0.0.0:${PORT}`);
});
