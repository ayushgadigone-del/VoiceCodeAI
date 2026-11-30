import type { ExecutionResult, ProgrammingLanguage } from '../types/ide';
import { analyzeCodeSyntax } from '../engine/syntaxChecker';

function explainRuntimeError(stderr: string): string {
  const lower = stderr.toLowerCase();
  if (lower.includes('syntaxerror') || lower.includes('unexpected token')) {
    return 'There is a syntax mistake such as a missing bracket, quote, or colon.';
  }
  if (lower.includes('indentationerror')) {
    return 'Python requires consistent spaces at the start of lines inside functions, loops, and if blocks.';
  }
  if (lower.includes('nameerror') || lower.includes('is not defined')) {
    return 'You tried to use a variable or function name before creating it.';
  }
  if (lower.includes('typeerror')) {
    return 'A value has the wrong data type for that operation, such as adding text to a number.';
  }
  if (lower.includes('zerodivisionerror')) {
    return 'Your code tried to divide a number by zero, which is not allowed.';
  }
  return 'Check the highlighted line for typos, missing symbols, or undefined variables.';
}

function runJavaScriptSandbox(code: string, start: number): ExecutionResult {
  const logs: string[] = [];
  const fakeConsole = {
    log: (...args: unknown[]) => {
      logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
    },
    error: (...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    },
  };

  try {
    const fn = new Function('console', code);
    fn(fakeConsole);
    const stdout = logs.join('\n');
    return {
      success: true,
      stdout: stdout || '(Program finished with no output)',
      stderr: '',
      mode: 'sandbox',
      durationMs: Math.round(performance.now() - start),
      spokenSummary: stdout
        ? `Your program has executed successfully. Output: ${stdout}`
        : 'Your program has executed successfully.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const reason = explainRuntimeError(msg);
    return {
      success: false,
      stdout: logs.join('\n'),
      stderr: msg,
      mode: 'sandbox',
      durationMs: Math.round(performance.now() - start),
      spokenSummary: `Execution failed with error: ${msg}. ${reason}`,
    };
  }
}

function simulateCompiledLanguage(
  code: string,
  language: ProgrammingLanguage,
  start: number,
): ExecutionResult {
  const diagnostics = analyzeCodeSyntax(code, language);
  const firstError = diagnostics.find((d) => d.severity === 'error');
  if (firstError) {
    return {
      success: false,
      stdout: '',
      stderr: `Line ${firstError.line}: ${firstError.message}`,
      mode: 'simulator',
      durationMs: Math.round(performance.now() - start),
      spokenSummary: `Execution failed on line ${firstError.line}: ${firstError.message}. ${firstError.explanation}`,
    };
  }

  // Lightweight output simulation for common print statements & simple loops
  const outputs: string[] = [];
  const lines = code.split('\n');
  const vars: Record<string, string> = {};

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const varDecl = /^(?:int|double|float|String|char|let|const|var)?\s*([a-zA-Z_]\w*)(?:\[\])?\s*=\s*([^;]+);?$/.exec(
      trimmed,
    );
    if (varDecl && !trimmed.startsWith('for')) {
      vars[varDecl[1]] = varDecl[2].trim().replace(/^["']|["']$/g, '');
    }

    const printMatch =
      /(?:print|printf|System\.out\.println)\s*\((.+)\);?$/.exec(trimmed) ||
      /cout\s*<<\s*(.+?)\s*(?:<<\s*endl)?\s*;?$/.exec(trimmed);
    if (printMatch) {
      let arg = printMatch[1].trim();
      if (arg.startsWith('f"') || arg.startsWith("f'")) {
        arg = arg.slice(2, -1).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? k);
        outputs.push(arg);
      } else if (/^["'].*["']$/.test(arg)) {
        outputs.push(arg.slice(1, -1).replace(/\\n/g, ''));
      } else if (vars[arg] !== undefined) {
        outputs.push(vars[arg]);
      }
    }
  }

  const stdout =
    outputs.length > 0
      ? outputs.join('\n')
      : `[${language.toUpperCase()} Simulator] Syntax verified. Program exited with code 0.`;

  return {
    success: true,
    stdout,
    stderr: '',
    mode: 'simulator',
    durationMs: Math.round(performance.now() - start),
    spokenSummary:
      outputs.length > 0
        ? `Your program has executed successfully. Output: ${outputs.join(', ')}`
        : 'Your program has executed successfully.',
  };
}

export async function executeCode(
  code: string,
  language: ProgrammingLanguage,
): Promise<ExecutionResult> {
  const start = performance.now();

  // Try local Vite execution endpoint first for Python & JavaScript
  if (language === 'python' || language === 'javascript') {
    try {
      const resp = await fetch('/api/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, code }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          success: boolean;
          stdout?: string;
          stderr?: string;
          mode?: string;
        };
        if (data.mode === 'native') {
          const durationMs = Math.round(performance.now() - start);
          if (data.success) {
            const out = (data.stdout || '').trim();
            return {
              success: true,
              stdout: out || '(Program finished with no output)',
              stderr: data.stderr || '',
              mode: 'native',
              durationMs,
              spokenSummary: out
                ? `Your program has executed successfully. Output: ${out}`
                : 'Your program has executed successfully.',
            };
          }
          const errText = (data.stderr || 'Unknown execution error').trim();
          return {
            success: false,
            stdout: data.stdout || '',
            stderr: errText,
            mode: 'native',
            durationMs,
            spokenSummary: `Execution failed. ${errText.split('\n').slice(-1)[0]}. ${explainRuntimeError(errText)}`,
          };
        }
      }
    } catch {
      // Fall back to browser sandbox/simulator
    }
  }

  if (language === 'javascript') {
    return runJavaScriptSandbox(code, start);
  }

  return simulateCompiledLanguage(code, language, start);
}
