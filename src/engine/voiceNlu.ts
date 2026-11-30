import type { ProgrammingLanguage, VoiceIntent } from '../types/ide';

const LOW_CONFIDENCE_THRESHOLD = 0.35;

const DEVANAGARI_MAP: Array<[RegExp, string]> = [
  [/वेरिएबल/g, 'variable'],
  [/फंक्शन/g, 'function'],
  [/लूप/g, 'loop'],
  [/फॉर\s*लूप/g, 'for loop'],
  [/प्रिंट/g, 'print'],
  [/एरर/g, 'error'],
  [/डिलीट/g, 'delete'],
  [/अंडू/g, 'undo'],
  [/रीडू/g, 'redo'],
  [/चलाओ|रन\s*करो|रन/g, 'run'],
  [/समझाओ/g, 'explain'],
  [/बनाओ/g, 'banao'],
  [/लिखो/g, 'likho'],
  [/लगाओ/g, 'lagao'],
  [/करो/g, 'karo'],
  [/नाम/g, 'naam'],
  [/का/g, 'ka'],
  [/से/g, 'se'],
  [/तक/g, 'tak'],
  [/आखिरी\s*लाइन/g, 'aakhri line'],
  [/हाँ|हां|ठीक\s*है/g, 'yes'],
  [/नहीं|मत\s*करो/g, 'no'],
  [/कंडीशन/g, 'condition'],
  [/कोड/g, 'code'],
  [/ढूंढो/g, 'dhundo'],
];

function normalizeSpeech(raw: string): string {
  let text = raw.trim();
  for (const [pattern, replacement] of DEVANAGARI_MAP) {
    text = text.replace(pattern, replacement);
  }
  return text
    .replace(/\bfar loop\b/gi, 'for loop')
    .replace(/\bsemi\s+colon\b/gi, 'semicolon')
    .replace(/\bif[\s-]+else\b/gi, 'if-else')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatIdentifier(rawName: string, language: ProgrammingLanguage): string {
  const words = rawName
    .replace(/[^a-zA-Z0-9_\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return 'myVar';
  if (words.length === 1) return words[0].replace(/^(\d)/, '_$1');

  if (language === 'python' || language === 'c') {
    return words.map((w) => w.toLowerCase()).join('_');
  }
  return words
    .map((w, idx) =>
      idx === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
    )
    .join('');
}

function inferLiteralType(value: string): 'int' | 'double' | 'string' | 'bool' {
  const v = value.trim();
  if (/^(true|false)$/i.test(v)) return 'bool';
  if (/^-?\d+$/.test(v)) return 'int';
  if (/^-?\d+\.\d+$/.test(v)) return 'double';
  return 'string';
}

function formatLiteralValue(value: string, language: ProgrammingLanguage): string {
  const v = value.trim();
  if (!v) return language === 'python' ? '0' : '0';
  if (/^-?\d+(\.\d+)?$/.test(v)) return v;
  if (/^(true|false)$/i.test(v)) {
    if (language === 'python') return v.toLowerCase() === 'true' ? 'True' : 'False';
    return v.toLowerCase();
  }
  const stripped = v.replace(/^["']|["']$/g, '');
  return `"${stripped}"`;
}

function buildVariableCode(
  name: string,
  value: string | undefined,
  language: ProgrammingLanguage,
): string {
  const id = formatIdentifier(name, language);
  const val = value ? formatLiteralValue(value, language) : '0';
  const type = value ? inferLiteralType(value) : 'int';

  switch (language) {
    case 'python':
      return `${id} = ${val}`;
    case 'javascript':
      return `let ${id} = ${val};`;
    case 'c': {
      if (type === 'string') return `char ${id}[] = ${val};`;
      if (type === 'double') return `double ${id} = ${val};`;
      return `int ${id} = ${val};`;
    }
    case 'cpp': {
      if (type === 'string') return `string ${id} = ${val};`;
      if (type === 'double') return `double ${id} = ${val};`;
      if (type === 'bool') return `bool ${id} = ${val};`;
      return `int ${id} = ${val};`;
    }
    case 'java': {
      if (type === 'string') return `String ${id} = ${val};`;
      if (type === 'double') return `double ${id} = ${val};`;
      if (type === 'bool') return `boolean ${id} = ${val};`;
      return `int ${id} = ${val};`;
    }
  }
}

function buildForLoopCode(
  start: number,
  end: number,
  varName: string,
  language: ProgrammingLanguage,
): string {
  const v = formatIdentifier(varName || 'i', language);
  switch (language) {
    case 'python':
      return `for ${v} in range(${start}, ${end + 1}):\n    print(${v})`;
    case 'javascript':
      return `for (let ${v} = ${start}; ${v} <= ${end}; ${v}++) {\n  console.log(${v});\n}`;
    case 'c':
      return `for (int ${v} = ${start}; ${v} <= ${end}; ${v}++) {\n    printf("%d\\n", ${v});\n}`;
    case 'cpp':
      return `for (int ${v} = ${start}; ${v} <= ${end}; ${v}++) {\n    cout << ${v} << endl;\n}`;
    case 'java':
      return `for (int ${v} = ${start}; ${v} <= ${end}; ${v}++) {\n    System.out.println(${v});\n}`;
  }
}

function buildWhileLoopCode(condition: string, language: ProgrammingLanguage): string {
  const cond = condition || 'count < 5';
  switch (language) {
    case 'python':
      return `while ${cond}:\n    print("Looping")\n    break`;
    case 'javascript':
      return `while (${cond}) {\n  console.log("Looping");\n  break;\n}`;
    case 'c':
      return `while (${cond}) {\n    printf("Looping\\n");\n    break;\n}`;
    case 'cpp':
      return `while (${cond}) {\n    cout << "Looping" << endl;\n    break;\n}`;
    case 'java':
      return `while (${cond}) {\n    System.out.println("Looping");\n    break;\n}`;
  }
}

function buildIfElseCode(condition: string, language: ProgrammingLanguage): string {
  const cond = condition || 'age >= 18';
  switch (language) {
    case 'python':
      return `if ${cond}:\n    print("Condition is true")\nelse:\n    print("Condition is false")`;
    case 'javascript':
      return `if (${cond}) {\n  console.log("Condition is true");\n} else {\n  console.log("Condition is false");\n}`;
    case 'c':
      return `if (${cond}) {\n    printf("Condition is true\\n");\n} else {\n    printf("Condition is false\\n");\n}`;
    case 'cpp':
      return `if (${cond}) {\n    cout << "Condition is true" << endl;\n} else {\n    cout << "Condition is false" << endl;\n}`;
    case 'java':
      return `if (${cond}) {\n    System.out.println("Condition is true");\n} else {\n    System.out.println("Condition is false");\n}`;
  }
}

function buildFunctionCode(name: string, language: ProgrammingLanguage): string {
  const fn = formatIdentifier(name || 'myFunction', language);
  switch (language) {
    case 'python':
      return `def ${fn}():\n    print("Inside ${fn}")`;
    case 'javascript':
      return `function ${fn}() {\n  console.log("Inside ${fn}");\n}`;
    case 'c':
      return `void ${fn}() {\n    printf("Inside ${fn}\\n");\n}`;
    case 'cpp':
      return `void ${fn}() {\n    cout << "Inside ${fn}" << endl;\n}`;
    case 'java':
      return `public static void ${fn}() {\n    System.out.println("Inside ${fn}");\n}`;
  }
}

function buildPrintCode(rawArg: string, language: ProgrammingLanguage): string {
  const trimmed = rawArg.trim();
  const isQuoted = /^["'].*["']$/.test(trimmed);
  const isVar = /^[a-zA-Z_]\w*$/.test(trimmed);
  const expr = isQuoted ? trimmed : isVar ? trimmed : `"${trimmed}"`;

  switch (language) {
    case 'python':
      return `print(${expr})`;
    case 'javascript':
      return `console.log(${expr});`;
    case 'c':
      return isVar
        ? `printf("%d\\n", ${expr});`
        : `printf(${expr});`;
    case 'cpp':
      return `cout << ${expr} << endl;`;
    case 'java':
      return `System.out.println(${expr});`;
  }
}

function applySpokenOperators(text: string): string {
  return text
    .replace(/\bopen bracket\b|\bopen parenthesis\b/gi, '(')
    .replace(/\bclose bracket\b|\bclosing bracket\b|\bclose parenthesis\b/gi, ')')
    .replace(/\bopen curly brace\b|\bopen brace\b/gi, '{')
    .replace(/\bclose curly brace\b|\bclose brace\b/gi, '}')
    .replace(/\bsemicolon\b/gi, ';')
    .replace(/\bcolon\b/gi, ':')
    .replace(/\bdouble quotes?\b/gi, '"')
    .replace(/\bsingle quotes?\b/gi, "'")
    .replace(/\bgreater than or equal to\b/gi, '>=')
    .replace(/\bless than or equal to\b/gi, '<=')
    .replace(/\bgreater than\b/gi, '>')
    .replace(/\bless than\b/gi, '<')
    .replace(/\bequal to\b|\bequals\b/gi, '=')
    .replace(/\bplus\b/gi, '+')
    .replace(/\bminus\b/gi, '-')
    .replace(/\btimes\b|\bmultiplied by\b/gi, '*')
    .replace(/\bdivided by\b/gi, '/');
}

export function explainCodePlainLanguage(code: string, language: ProgrammingLanguage): string {
  const lines = code
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'));

  if (lines.length === 0) {
    return 'The editor is currently empty. Try saying "Create a variable named age" to start coding.';
  }

  const parts: string[] = [`This is a ${language.toUpperCase()} program with ${lines.length} active lines.`];
  const fnMatch = code.match(/(?:def|function|void|int|public static void)\s+([a-zA-Z_]\w*)\s*\(/);
  if (fnMatch) {
    parts.push(`It defines a function named "${fnMatch[1]}".`);
  }

  const loopCount = lines.filter((l) => /^(for|while)\b/.test(l)).length;
  if (loopCount > 0) {
    parts.push(`It contains ${loopCount} loop${loopCount > 1 ? 's' : ''} to repeat instructions.`);
  }

  const ifCount = lines.filter((l) => /^if\b/.test(l)).length;
  if (ifCount > 0) {
    parts.push(`It uses ${ifCount} conditional check${ifCount > 1 ? 's' : ''} to make decisions.`);
  }

  const printCount = lines.filter((l) => /(print|console\.log|printf|cout|System\.out\.println)/.test(l)).length;
  if (printCount > 0) {
    parts.push(`It outputs results ${printCount} time${printCount > 1 ? 's' : ''}.`);
  }

  return parts.join(' ');
}

export interface InterpretOptions {
  transcript: string;
  confidence: number;
  language: ProgrammingLanguage;
  hasPendingConfirmation: boolean;
  hasPendingDiagnostic: boolean;
}

export function interpretVoiceCommand(opts: InterpretOptions): VoiceIntent {
  const { transcript, confidence, language, hasPendingConfirmation, hasPendingDiagnostic } = opts;
  const normalized = normalizeSpeech(transcript);
  const lower = normalized.toLowerCase();

  // 1. Low confidence guard — never alter code on noisy/uncertain speech
  if (confidence < LOW_CONFIDENCE_THRESHOLD || !normalized) {
    return {
      action: 'unclear',
      transcript,
      confidence,
      spokenFeedback: "I couldn't understand that completely. Could you repeat the instruction?",
    };
  }

  // 2. Confirmation / Diagnostic acceptance or rejection
  if (/^(yes|yeah|yep|confirm|accept|fix|fix it|apply|apply fix|haan|ha|theek hai|kar do|sahi hai)$/i.test(lower)) {
    if (hasPendingConfirmation) {
      return {
        action: 'confirm_pending',
        transcript,
        confidence,
        spokenFeedback: 'Confirmed. Executing your requested change.',
      };
    }
    if (hasPendingDiagnostic) {
      return {
        action: 'accept_suggestion',
        transcript,
        confidence,
        spokenFeedback: 'Suggestion applied. Your code has been updated.',
      };
    }
  }

  if (/^(no|nope|reject|ignore|cancel|nahi|mat karo|chhodo)$/i.test(lower)) {
    if (hasPendingConfirmation) {
      return {
        action: 'cancel_pending',
        transcript,
        confidence,
        spokenFeedback: 'Action cancelled. Your original code has been preserved.',
      };
    }
    if (hasPendingDiagnostic) {
      return {
        action: 'reject_suggestion',
        transcript,
        confidence,
        spokenFeedback: 'Suggestion dismissed.',
      };
    }
    return {
      action: 'cancel_pending',
      transcript,
      confidence,
      spokenFeedback: 'Cancelled.',
    };
  }

  // 3. Control commands (stop, repeat, undo, redo, run, errors, explain, delete)
  if (/\b(stop listening|mic off|band karo|mute)\b/i.test(lower)) {
    return {
      action: 'stop_listening',
      transcript,
      confidence,
      spokenFeedback: 'Microphone paused.',
    };
  }

  if (/\b(repeat|say again|phir se bolo|dobara bolo)\b/i.test(lower)) {
    return {
      action: 'repeat_feedback',
      transcript,
      confidence,
      spokenFeedback: '',
    };
  }

  if (/\b(undo|wapas jao|pichla hatao)\b/i.test(lower)) {
    return {
      action: 'undo',
      transcript,
      confidence,
      spokenFeedback: 'Last change has been undone.',
    };
  }

  if (/\b(redo|phir se lao)\b/i.test(lower)) {
    return {
      action: 'redo',
      transcript,
      confidence,
      spokenFeedback: 'Change has been redone.',
    };
  }

  if (/\b(run|execute|chalao|run karo)\b/i.test(lower) && /\b(code|program|file|ise|karo|chalao)?\b/i.test(lower)) {
    return {
      action: 'run_code',
      transcript,
      confidence,
      spokenFeedback: 'Running your code now.',
    };
  }

  if (/\b(find errors|check errors|errors|error dhundo|galti dhundo|check code)\b/i.test(lower)) {
    return {
      action: 'find_errors',
      transcript,
      confidence,
      spokenFeedback: 'Scanning your code for syntax errors.',
    };
  }

  if (/\b(explain|samjhao|batao)\b/i.test(lower)) {
    return {
      action: 'explain_code',
      transcript,
      confidence,
      spokenFeedback: 'Analyzing your code.',
    };
  }

  // Destructive clear all -> requires confirmation
  if (/\b(clear all|delete all|delete everything|sab delete|pura code hatao|clear editor)\b/i.test(lower)) {
    return {
      action: 'clear_code',
      transcript,
      confidence,
      requiresConfirmation: true,
      confirmationPrompt:
        'Are you sure you want to delete all code in the editor? Say yes to confirm or no to cancel.',
      spokenFeedback:
        'Are you sure you want to delete all code in the editor? Say yes to confirm or no to cancel.',
    };
  }

  if (/\b(delete|remove|hatao)\b.*\b(last line|aakhri line|final line|line)\b/i.test(lower)) {
    return {
      action: 'delete_last_line',
      transcript,
      confidence,
      spokenFeedback: 'The last line has been deleted.',
    };
  }

  // 4. Intentional spoken-punctuation / raw print test (e.g. "print open bracket ...")
  if (/^print\s+open\s+bracket\b/i.test(lower)) {
    const raw = applySpokenOperators(normalized).replace(/^print\s+/i, 'print');
    const codeSnippet = language === 'python' ? raw : raw.replace(/^print/, 'console.log');
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet,
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 5. Variable creation (English + Hinglish)
  // e.g. "create a variable named age", "create variable age equals 21", "age naam ka variable banao"
  const hinglishVar = /^([a-zA-Z_][\w\s]{0,30}?)\s+naam\s+ka\s+variable\s+(?:banao|create karo|likho)(?:\s+(?:value|equals|=)\s+(.+))?$/i.exec(
    normalized,
  );
  if (hinglishVar) {
    const codeSnippet = buildVariableCode(hinglishVar[1], hinglishVar[2], language);
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet,
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  const engVar = /(?:create|make|declare|add)\s+(?:a\s+)?variable\s+(?:named|called)?\s*([a-zA-Z_][\w\s]{0,30}?)(?:\s+(?:with value|equal to|equals|=|set to)\s+(.+))?$/i.exec(
    normalized,
  );
  if (engVar) {
    const codeSnippet = buildVariableCode(engVar[1], engVar[2], language);
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet,
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 6. For loop (English + Hinglish)
  // e.g. "write a for loop from 1 to 10", "1 se 10 tak for loop likho"
  const hinglishFor = /(\d+)\s+se\s+(\d+)\s+tak\s+(?:ek\s+)?for\s+loop/i.exec(normalized);
  if (hinglishFor) {
    const codeSnippet = buildForLoopCode(Number(hinglishFor[1]), Number(hinglishFor[2]), 'i', language);
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet,
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  const engFor = /for\s+loop(?:\s+(?:with|using)\s+([a-zA-Z_]\w*))?(?:\s+from\s+(\d+)\s+to\s+(\d+))?/i.exec(
    normalized,
  );
  if (engFor) {
    const varName = engFor[1] || 'i';
    const start = engFor[2] ? Number(engFor[2]) : 1;
    const end = engFor[3] ? Number(engFor[3]) : 10;
    const codeSnippet = buildForLoopCode(start, end, varName, language);
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet,
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 7. While loop
  if (/\bwhile\s+loop\b/i.test(lower)) {
    const condMatch = /\bwhile\s+loop\s+(?:while|when|for)?\s*(.+)$/i.exec(normalized);
    const cond = condMatch ? applySpokenOperators(condMatch[1]) : 'count < 5';
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildWhileLoopCode(cond, language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 8. If-else condition (English + Hinglish)
  if (/\bif-else\b|\bif\s+else\b|\bcondition\s+lagao\b/i.test(lower)) {
    const condMatch = /(?:condition|if-else|if else)\s+(?:for|where|when)?\s*(.+)$/i.exec(normalized);
    const rawCond = condMatch?.[1] && !/^(lagao|banao|likho|condition)$/i.test(condMatch[1].trim())
      ? applySpokenOperators(condMatch[1])
      : 'age >= 18';
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildIfElseCode(rawCond, language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 9. Function creation (English + Hinglish)
  const hinglishFn = /^([a-zA-Z_][\w\s]{0,30}?)\s+naam\s+ka\s+function\s+(?:banao|likho|create karo)$/i.exec(
    normalized,
  );
  if (hinglishFn) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildFunctionCode(hinglishFn[1], language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  const engFn = /(?:create|write|define|add)\s+(?:a\s+)?function\s+(?:named|called)?\s*([a-zA-Z_][\w\s]{0,30})$/i.exec(
    normalized,
  );
  if (engFn) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildFunctionCode(engFn[1], language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 10. Print statement (English + Hinglish)
  const hinglishPrint = /^(.+?)\s+print\s+karo$/i.exec(normalized);
  if (hinglishPrint) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildPrintCode(hinglishPrint[1], language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  const engPrint = /^(?:print|output|display|console log)\s+(.+)$/i.exec(normalized);
  if (engPrint) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildPrintCode(engPrint[1], language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 11. Comment
  const commentMatch = /^(?:add\s+comment|comment)\s+(.+)$/i.exec(normalized);
  if (commentMatch) {
    const prefix = language === 'python' ? '#' : '//';
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: `${prefix} ${commentMatch[1]}`,
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 12. Return statement
  const returnMatch = /^return\s+(.+)$/i.exec(normalized);
  if (returnMatch) {
    const semi = language === 'python' ? '' : ';';
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: `return ${applySpokenOperators(returnMatch[1])}${semi}`,
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 13. Direct variable assignment ("age = 20", "set age to 20", "ek variable banao age", "variable age")
  const directAssign = /^(?:set\s+)?([a-zA-Z_]\w*)\s*(?:=|equals|equal to|to)\s+(.+)$/i.exec(normalized);
  if (directAssign && !/^(if|for|while|print|return)$/i.test(directAssign[1])) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildVariableCode(directAssign[1], directAssign[2], language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  const shortVar = /^(?:ek\s+)?variable\s+(?:banao|likho|named|called)?\s*([a-zA-Z_][\w\s]{0,25})(?:\s+(?:value|equals|=)\s+(.+))?$/i.exec(
    normalized,
  );
  if (shortVar) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildVariableCode(shortVar[1], shortVar[2], language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // 14. Common beginner program intents ("hello world", "add two numbers", "if condition", "list/array")
  if (/\bhello\s+world\b/i.test(lower)) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildPrintCode('"Hello, World!"', language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  if (/\b(add|sum)\s+(?:of\s+)?two\s+numbers\b/i.test(lower)) {
    const snippets: Record<ProgrammingLanguage, string> = {
      python: 'a = 5\nb = 10\nprint(a + b)',
      javascript: 'let a = 5;\nlet b = 10;\nconsole.log(a + b);',
      c: 'int a = 5, b = 10;\nprintf("%d\\n", a + b);',
      cpp: 'int a = 5, b = 10;\ncout << (a + b) << endl;',
      java: 'int a = 5, b = 10;\nSystem.out.println(a + b);',
    };
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: snippets[language],
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  if (/\bif\s+condition\b|\badd\s+if\b/i.test(lower)) {
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: buildIfElseCode('age >= 18', language),
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  const listMatch = /(?:create|make|banao)\s+(?:a\s+|an\s+)?(?:list|array)\s+(?:named|called)?\s*([a-zA-Z_]\w*)?/i.exec(
    normalized,
  );
  if (listMatch) {
    const name = formatIdentifier(listMatch[1] || 'numbers', language);
    const snippets: Record<ProgrammingLanguage, string> = {
      python: `${name} = [1, 2, 3, 4, 5]`,
      javascript: `const ${name} = [1, 2, 3, 4, 5];`,
      c: `int ${name}[] = {1, 2, 3, 4, 5};`,
      cpp: `int ${name}[] = {1, 2, 3, 4, 5};`,
      java: `int[] ${name} = {1, 2, 3, 4, 5};`,
    };
    return {
      action: 'insert_code',
      transcript,
      confidence,
      codeSnippet: snippets[language],
      spokenFeedback: 'Your code has been added successfully.',
    };
  }

  // Fallback: unclear instruction — preserve existing code!
  return {
    action: 'unclear',
    transcript,
    confidence,
    spokenFeedback: "I couldn't understand that completely. Could you repeat the instruction?",
  };
}
