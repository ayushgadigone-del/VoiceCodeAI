import type { DemoStep, ProgrammingLanguage, SpokenLanguage } from '../types/ide';

export interface LanguageMeta {
  id: ProgrammingLanguage;
  name: string;
  extension: string;
  monacoId: string;
  starterCode: string;
}

export const PROGRAMMING_LANGUAGES: Record<ProgrammingLanguage, LanguageMeta> = {
  python: {
    id: 'python',
    name: 'Python',
    extension: 'main.py',
    monacoId: 'python',
    starterCode: `# Welcome to VoiceCode AI (Python)
# Speak naturally in English, Hindi, or Hinglish

def greet(name):
    print(f"Hello, {name}!")

greet("Developer")
`,
  },
  javascript: {
    id: 'javascript',
    name: 'JavaScript',
    extension: 'index.js',
    monacoId: 'javascript',
    starterCode: `// Welcome to VoiceCode AI (JavaScript)
// Speak naturally in English, Hindi, or Hinglish

function greet(name) {
  console.log(\`Hello, \${name}!\`);
}

greet("Developer");
`,
  },
  c: {
    id: 'c',
    name: 'C',
    extension: 'main.c',
    monacoId: 'c',
    starterCode: `// Welcome to VoiceCode AI (C)
#include <stdio.h>

int main() {
    printf("Hello from VoiceCode AI!\\n");
    return 0;
}
`,
  },
  cpp: {
    id: 'cpp',
    name: 'C++',
    extension: 'main.cpp',
    monacoId: 'cpp',
    starterCode: `// Welcome to VoiceCode AI (C++)
#include <iostream>
using namespace std;

int main() {
    cout << "Hello from VoiceCode AI!" << endl;
    return 0;
}
`,
  },
  java: {
    id: 'java',
    name: 'Java',
    extension: 'Main.java',
    monacoId: 'java',
    starterCode: `// Welcome to VoiceCode AI (Java)
public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from VoiceCode AI!");
    }
}
`,
  },
};

export const SPOKEN_LANGUAGES: Record<
  SpokenLanguage,
  { id: SpokenLanguage; label: string; bcp47: string; hint: string }
> = {
  'en-IN': {
    id: 'en-IN',
    label: 'English (India / Global)',
    bcp47: 'en-IN',
    hint: 'Try: "Create a variable named age" or "Write a for loop from 1 to 10"',
  },
  'hi-IN': {
    id: 'hi-IN',
    label: 'Hindi (हिन्दी)',
    bcp47: 'hi-IN',
    hint: 'Try: "age naam ka variable banao" or "1 se 10 tak for loop likho"',
  },
  hinglish: {
    id: 'hinglish',
    label: 'Hinglish (Hindi + English)',
    bcp47: 'en-IN',
    hint: 'Try: "ek if else condition lagao" or "aakhri line delete karo"',
  },
};

export const DEMO_SCENARIOS: DemoStep[] = [
  {
    label: '1. Create variable (English)',
    spokenLanguage: 'en-IN',
    transcript: 'Create a variable named age equals 21',
    confidence: 0.94,
    description: 'Generates a typed or dynamic variable declaration for age = 21.',
  },
  {
    label: '2. For loop (Hinglish)',
    spokenLanguage: 'hinglish',
    transcript: '1 se 10 tak for loop likho',
    confidence: 0.91,
    description: 'Understands Hinglish ("1 se 10 tak") and writes a 1..10 loop.',
  },
  {
    label: '3. If-else condition (English)',
    spokenLanguage: 'en-IN',
    transcript: 'Add an if-else condition',
    confidence: 0.93,
    description: 'Inserts a clean if-else block in the active programming language.',
  },
  {
    label: '4. Trigger syntax error (Demo)',
    spokenLanguage: 'en-IN',
    transcript: 'print open bracket "Testing bracket check"',
    confidence: 0.89,
    description: 'Intentionally leaves a closing parenthesis missing so the AI detects and explains it.',
  },
  {
    label: '5. Fix detected error (Voice)',
    spokenLanguage: 'en-IN',
    transcript: 'Fix it',
    confidence: 0.96,
    description: 'Accepts the AI-suggested syntax fix via voice.',
  },
  {
    label: '6. Explain code (Hinglish)',
    spokenLanguage: 'hinglish',
    transcript: 'Is function ko samjhao',
    confidence: 0.9,
    description: 'Reads out a plain-language explanation of the current code.',
  },
  {
    label: '7. Run program (English)',
    spokenLanguage: 'en-IN',
    transcript: 'Run the code',
    confidence: 0.95,
    description: 'Executes the code and reads out the program output.',
  },
  {
    label: '8. Low confidence test',
    spokenLanguage: 'en-IN',
    transcript: 'mumble blurr something',
    confidence: 0.41,
    description: 'Simulates noisy speech (<62% confidence) and verifies code is preserved.',
  },
];
