# VoiceCode AI

An accessible, VS Code-inspired voice-driven IDE built with React, TypeScript, and Monaco Editor. Designed for low-vision students and software developers, supporting **English**, **Hindi**, and **Hinglish** voice commands across **Python**, **JavaScript**, **C**, **C++**, and **Java**.

## Key Features

- **Multilingual Voice-to-Code**: Speak naturally in English, Hindi, or Hinglish (e.g., `"Create a variable named age"`, `"1 se 10 tak for loop likho"`, `"Add an if-else condition"`, `"Is function ko samjhao"`).
- **Accessible VS Code-Inspired Workspace**: Powered by Monaco Editor with adjustable font size (`13px`–`28px`), **High Contrast Mode (`hc-black`)**, keyboard shortcuts, ARIA live regions, and Text-to-Speech (`speechSynthesis`) feedback.
- **Continuous Syntax & Error Detection**: Real-time checks for missing brackets, unclosed quotes, missing semicolons, missing Python colons/indentation, and assignment-in-condition bugs, with spoken explanations and 1-click/voice-accepted auto-fixes.
- **Safety & Noise Resilience**: WebRTC noise suppression, confidence-score gating (preserves original code and asks to repeat when confidence is low), and confirmation prompts before destructive actions.
- **Code Execution Console**: Runs Python and JavaScript via the local Vite `/api/execute` runner (or browser JS sandbox) and simulates C, C++, and Java with plain-language error explanations.
- **Interactive Demo Mode**: Test the full voice-coding, error-detection, and execution workflow even without microphone permissions.

## Running Locally

```bash
npm install
npm run dev
```

## Keyboard Shortcuts

- `Alt + M`: Toggle microphone listening
- `Ctrl + Enter`: Run code
- `Alt + E`: Explain current code aloud
- `Alt + F`: Accept top AI syntax fix
