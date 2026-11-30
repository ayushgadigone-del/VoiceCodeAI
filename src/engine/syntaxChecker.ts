import type { CodeDiagnostic, ProgrammingLanguage } from '../types/ide';

interface BracketToken {
  char: '(' | '[' | '{';
  expected: ')' | ']' | '}';
  line: number;
  column: number;
}

const MATCHING_CLOSE: Record<'(' | '[' | '{', ')' | ']' | '}'> = {
  '(': ')',
  '[': ']',
  '{': '}',
};

const MATCHING_OPEN: Record<')' | ']' | '}', '(' | '[' | '{'> = {
  ')': '(',
  ']': '[',
  '}': '{',
};

const BRACKET_NAMES: Record<string, string> = {
  '(': 'opening parenthesis "("',
  ')': 'closing parenthesis ")"',
  '[': 'opening square bracket "["',
  ']': 'closing square bracket "]"',
  '{': 'opening curly brace "{"',
  '}': 'closing curly brace "}"',
};

function insertAtLineEnd(lines: string[], lineOneBased: number, textToAppend: string): string {
  const copy = [...lines];
  const idx = Math.min(Math.max(lineOneBased - 1, 0), copy.length - 1);
  copy[idx] = copy[idx] + textToAppend;
  return copy.join('\n');
}

function removeCharAt(lines: string[], lineOneBased: number, colOneBased: number): string {
  const copy = [...lines];
  const idx = lineOneBased - 1;
  if (idx >= 0 && idx < copy.length) {
    const line = copy[idx];
    const colIdx = colOneBased - 1;
    if (colIdx >= 0 && colIdx < line.length) {
      copy[idx] = line.slice(0, colIdx) + line.slice(colIdx + 1);
    }
  }
  return copy.join('\n');
}

export function analyzeCodeSyntax(code: string, language: ProgrammingLanguage): CodeDiagnostic[] {
  const diagnostics: CodeDiagnostic[] = [];
  const lines = code.split('\n');
  const stack: BracketToken[] = [];
  let inBlockComment = false;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const lineNum = lineIdx + 1;
    let inString: '"' | "'" | '`' | null = null;
    let escaped = false;

    for (let colIdx = 0; colIdx < line.length; colIdx++) {
      const ch = line[colIdx];
      const next = line[colIdx + 1];
      const colNum = colIdx + 1;

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          colIdx++;
        }
        continue;
      }

      if (inString) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          continue;
        }
        if (ch === inString) {
          inString = null;
        }
        continue;
      }

      // Line comments
      if (language === 'python' && ch === '#') {
        break;
      }
      if (language !== 'python' && ch === '/' && next === '/') {
        break;
      }
      if (language !== 'python' && ch === '/' && next === '*') {
        inBlockComment = true;
        colIdx++;
        continue;
      }

      if (ch === '"' || ch === "'" || (language === 'javascript' && ch === '`')) {
        inString = ch;
        continue;
      }

      if (ch === '(' || ch === '[' || ch === '{') {
        stack.push({
          char: ch,
          expected: MATCHING_CLOSE[ch],
          line: lineNum,
          column: colNum,
        });
      } else if (ch === ')' || ch === ']' || ch === '}') {
        const top = stack[stack.length - 1];
        if (!top) {
          diagnostics.push({
            id: `extra-${lineNum}-${colNum}`,
            line: lineNum,
            column: colNum,
            endLine: lineNum,
            endColumn: colNum + 1,
            severity: 'error',
            message: `Unexpected ${BRACKET_NAMES[ch]}`,
            spokenAlert: `Possible syntax error detected on line ${lineNum}. There is an extra ${BRACKET_NAMES[ch]} with no matching opener. Would you like me to remove it?`,
            explanation: `A ${BRACKET_NAMES[ch]} was found on line ${lineNum}, but there is no matching ${BRACKET_NAMES[MATCHING_OPEN[ch]]} before it.`,
            suggestion: `Remove the extra "${ch}" on line ${lineNum}.`,
            fixedCode: removeCharAt(lines, lineNum, colNum),
          });
        } else if (top.expected !== ch) {
          diagnostics.push({
            id: `mismatch-${lineNum}-${colNum}`,
            line: lineNum,
            column: colNum,
            endLine: lineNum,
            endColumn: colNum + 1,
            severity: 'error',
            message: `Mismatched bracket: expected "${top.expected}" but found "${ch}"`,
            spokenAlert: `Possible syntax error detected. Expected a closing "${top.expected}" to match line ${top.line}, but found "${ch}" on line ${lineNum}. Would you like me to fix it?`,
            explanation: `The ${BRACKET_NAMES[top.char]} opened on line ${top.line} must be closed with "${top.expected}" before closing with "${ch}".`,
            suggestion: `Replace "${ch}" on line ${lineNum} with "${top.expected}".`,
            fixedCode: (() => {
              const copy = [...lines];
              const target = copy[lineIdx];
              copy[lineIdx] = target.slice(0, colIdx) + top.expected + target.slice(colIdx + 1);
              return copy.join('\n');
            })(),
          });
          stack.pop();
        } else {
          stack.pop();
        }
      }
    }

    // Check unclosed single-line string quote
    if (inString && inString !== '`') {
      diagnostics.push({
        id: `unclosed-str-${lineNum}`,
        line: lineNum,
        column: line.length + 1,
        endLine: lineNum,
        endColumn: line.length + 1,
        severity: 'error',
        message: `Unclosed string literal (${inString})`,
        spokenAlert: `Possible syntax error detected on line ${lineNum}. A closing quotation mark is missing. Would you like me to fix it?`,
        explanation: `You started a text string with ${inString} on line ${lineNum}, but forgot to close it at the end of the text.`,
        suggestion: `Add a closing ${inString} at the end of line ${lineNum}.`,
        fixedCode: insertAtLineEnd(lines, lineNum, inString),
      });
    }

    const trimmed = line.trim();

    // Python-specific checks
    if (language === 'python' && trimmed && !trimmed.startsWith('#')) {
      const pyHeaderMatch = /^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.exec(trimmed);
      if (pyHeaderMatch && !trimmed.endsWith(':') && !trimmed.endsWith('\\')) {
        // Avoid flagging single-line ternary or comprehension if it's not starting a block
        if (!trimmed.includes(':')) {
          diagnostics.push({
            id: `py-colon-${lineNum}`,
            line: lineNum,
            column: line.length + 1,
            endLine: lineNum,
            endColumn: line.length + 1,
            severity: 'error',
            message: `Missing colon ":" after "${pyHeaderMatch[1]}" statement`,
            spokenAlert: `Possible syntax error detected on line ${lineNum}. A colon is missing after the ${pyHeaderMatch[1]} statement. Would you like me to fix it?`,
            explanation: `In Python, every "${pyHeaderMatch[1]}" header line must end with a colon ":" to start the indented block below it.`,
            suggestion: `Add ":" at the end of line ${lineNum}.`,
            fixedCode: insertAtLineEnd(lines, lineNum, ':'),
          });
        }
      }

      // Check indentation on the line immediately following a Python block header
      if (lineIdx > 0) {
        const prevTrimmed = lines[lineIdx - 1].trim();
        const prevIndent = lines[lineIdx - 1].length - lines[lineIdx - 1].trimStart().length;
        const currIndent = line.length - line.trimStart().length;
        if (prevTrimmed.endsWith(':') && !prevTrimmed.startsWith('#') && currIndent <= prevIndent) {
          diagnostics.push({
            id: `py-indent-${lineNum}`,
            line: lineNum,
            column: 1,
            endLine: lineNum,
            endColumn: Math.max(2, line.length + 1),
            severity: 'error',
            message: 'IndentationError: expected an indented block',
            spokenAlert: `Possible indentation error detected on line ${lineNum}. The line after a colon must be indented. Would you like me to fix it?`,
            explanation: `Line ${lineNum - 1} ends with a colon ":", so line ${lineNum} needs 4 extra spaces of indentation to belong inside that block.`,
            suggestion: `Indent line ${lineNum} by 4 spaces.`,
            fixedCode: (() => {
              const copy = [...lines];
              copy[lineIdx] = ' '.repeat(prevIndent + 4) + trimmed;
              return copy.join('\n');
            })(),
          });
        }
      }

      // Python 2 style print without parentheses
      if (/^print\s+[^(=].*/.test(trimmed)) {
        const arg = trimmed.replace(/^print\s+/, '');
        const indent = line.slice(0, line.length - line.trimStart().length);
        diagnostics.push({
          id: `py-print-${lineNum}`,
          line: lineNum,
          column: 1,
          endLine: lineNum,
          endColumn: line.length + 1,
          severity: 'error',
          message: 'Missing parentheses in call to "print"',
          spokenAlert: `Possible syntax error on line ${lineNum}. In Python 3, print needs parentheses. Would you like me to fix it?`,
          explanation: `Python 3 requires print to be called as a function with parentheses, like print(${arg}).`,
          suggestion: `Wrap the print argument in parentheses.`,
          fixedCode: (() => {
            const copy = [...lines];
            copy[lineIdx] = `${indent}print(${arg})`;
            return copy.join('\n');
          })(),
        });
      }
    }

    // C / C++ / Java missing semicolon check
    if (
      (language === 'c' || language === 'cpp' || language === 'java') &&
      trimmed &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/*') &&
      !trimmed.startsWith('*') &&
      !trimmed.startsWith('#') &&
      !trimmed.startsWith('@')
    ) {
      const endsSafely = /[;{},:()]$/.test(trimmed);
      const isControlHeader = /^(if|else|for|while|switch|do|class|public|private|protected)\b/.test(trimmed);
      if (!endsSafely && !isControlHeader && !inString) {
        diagnostics.push({
          id: `semi-${lineNum}`,
          line: lineNum,
          column: line.length + 1,
          endLine: lineNum,
          endColumn: line.length + 1,
          severity: 'error',
          message: 'Missing semicolon ";"',
          spokenAlert: `Possible syntax error detected on line ${lineNum}. A semicolon is missing at the end of the statement. Would you like me to fix it?`,
          explanation: `In ${language.toUpperCase()}, statements must end with a semicolon ";" so the compiler knows where the instruction finishes.`,
          suggestion: `Add ";" at the end of line ${lineNum}.`,
          fixedCode: insertAtLineEnd(lines, lineNum, ';'),
        });
      }
    }

    // Assignment inside if condition warning
    const assignInIf = /\bif\s*\(\s*([a-zA-Z_]\w*)\s*=\s*([^=][^)]*)\)/.exec(line);
    if (assignInIf && language !== 'python') {
      diagnostics.push({
        id: `assign-if-${lineNum}`,
        line: lineNum,
        column: assignInIf.index + 1,
        endLine: lineNum,
        endColumn: assignInIf.index + assignInIf[0].length + 1,
        severity: 'warning',
        message: `Possible bug: assignment "=" used inside "if" condition instead of "=="`,
        spokenAlert: `Warning on line ${lineNum}. You used a single equals sign inside an if condition. Did you mean double equals for comparison?`,
        explanation: `A single "=" assigns a value, whereas "==" compares two values. Inside an "if" condition, you almost always want "==".`,
        suggestion: `Change "=" to "==" on line ${lineNum}.`,
        fixedCode: (() => {
          const copy = [...lines];
          copy[lineIdx] = line.replace(
            assignInIf[0],
            `if (${assignInIf[1]} == ${assignInIf[2].trim()})`,
          );
          return copy.join('\n');
        })(),
      });
    }
  }

  // Remaining unclosed brackets on stack (report innermost first)
  while (stack.length > 0) {
    const unclosed = stack.pop()!;
    const targetLine = unclosed.expected === '}' ? lines.length : unclosed.line;
    diagnostics.push({
      id: `unclosed-${unclosed.line}-${unclosed.column}`,
      line: unclosed.line,
      column: unclosed.column,
      endLine: unclosed.line,
      endColumn: unclosed.column + 1,
      severity: 'error',
      message: `Missing closing bracket "${unclosed.expected}"`,
      spokenAlert: `Possible syntax error detected. A closing bracket is missing. Would you like me to fix it?`,
      explanation: `You opened ${BRACKET_NAMES[unclosed.char]} on line ${unclosed.line}, column ${unclosed.column}, but never closed it with "${unclosed.expected}".`,
      suggestion: `Insert "${unclosed.expected}" ${unclosed.expected === '}' ? 'at the end of the block' : `at the end of line ${unclosed.line}`}.`,
      fixedCode:
        unclosed.expected === '}'
          ? `${code.trimEnd()}\n}`
          : insertAtLineEnd(lines, targetLine, unclosed.expected),
    });
  }

  return diagnostics.sort((a, b) => a.line - b.line || a.column - b.column);
}
