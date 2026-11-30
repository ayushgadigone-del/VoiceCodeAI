export type ProgrammingLanguage = 'python' | 'javascript' | 'c' | 'cpp' | 'java';

export type SpokenLanguage = 'en-IN' | 'hi-IN' | 'hinglish';

export type DiagnosticSeverity = 'error' | 'warning';

export interface CodeDiagnostic {
  id: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  severity: DiagnosticSeverity;
  message: string;
  spokenAlert: string;
  explanation: string;
  suggestion: string;
  fixedCode?: string;
}

export type VoiceActionType =
  | 'insert_code'
  | 'replace_code'
  | 'delete_last_line'
  | 'clear_code'
  | 'undo'
  | 'redo'
  | 'find_errors'
  | 'explain_code'
  | 'run_code'
  | 'accept_suggestion'
  | 'reject_suggestion'
  | 'confirm_pending'
  | 'cancel_pending'
  | 'repeat_feedback'
  | 'stop_listening'
  | 'unclear';

export interface VoiceIntent {
  action: VoiceActionType;
  transcript: string;
  confidence: number;
  codeSnippet?: string;
  spokenFeedback: string;
  requiresConfirmation?: boolean;
  confirmationPrompt?: string;
  pendingAction?: () => void;
}

export interface TranscriptEntry {
  id: string;
  timestamp: string;
  speaker: 'user' | 'assistant' | 'system';
  text: string;
  confidence?: number;
  spokenLanguage?: SpokenLanguage;
  status?: 'recognized' | 'low-confidence' | 'executed' | 'error';
}

export interface ExecutionResult {
  success: boolean;
  stdout: string;
  stderr: string;
  mode: 'native' | 'sandbox' | 'simulator';
  spokenSummary: string;
  durationMs: number;
}

export interface AccessibilitySettings {
  fontSize: number;
  highContrast: boolean;
  ttsEnabled: boolean;
  ttsRate: number;
  noiseSuppression: boolean;
  screenReaderVerbose: boolean;
}

export interface DemoStep {
  label: string;
  spokenLanguage: SpokenLanguage;
  transcript: string;
  confidence: number;
  description: string;
}
