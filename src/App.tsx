import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import {
  AlertTriangle,
  Check,
  Code2,
  Contrast,
  Eye,
  HelpCircle,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEMO_SCENARIOS,
  PROGRAMMING_LANGUAGES,
  SPOKEN_LANGUAGES,
} from './data/languageTemplates';
import { analyzeCodeSyntax } from './engine/syntaxChecker';
import { explainCodePlainLanguage, interpretVoiceCommand } from './engine/voiceNlu';
import { executeCode } from './services/codeRunner';
import {
  isSpeechRecognitionSupported,
  speakText,
  stopSpeaking,
  VoiceRecognitionController,
} from './services/speechService';
import type {
  AccessibilitySettings,
  CodeDiagnostic,
  DemoStep,
  ExecutionResult,
  ProgrammingLanguage,
  SpokenLanguage,
  TranscriptEntry,
} from './types/ide';

type DockTab = 'problems' | 'console';

function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export default function App() {
  const [language, setLanguage] = useState<ProgrammingLanguage>('python');
  const [spokenLanguage, setSpokenLanguage] = useState<SpokenLanguage>('en-IN');
  const [code, setCode] = useState<string>(PROGRAMMING_LANGUAGES.python.starterCode);
  const [history, setHistory] = useState<string[]>([PROGRAMMING_LANGUAGES.python.starterCode]);
  const [historyIdx, setHistoryIdx] = useState<number>(0);

  const [accessibility, setAccessibility] = useState<AccessibilitySettings>({
    fontSize: 16,
    highContrast: false,
    ttsEnabled: true,
    ttsRate: 1.0,
    noiseSuppression: true,
    screenReaderVerbose: true,
  });

  const [isListening, setIsListening] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [demoMode, setDemoMode] = useState(() => !isSpeechRecognitionSupported());
  const [interimText, setInterimText] = useState('');
  const [manualCommand, setManualCommand] = useState('');
  const [lastSpokenMessage, setLastSpokenMessage] = useState(
    'Welcome to VoiceCode AI. Press Start Listening or try Demo Mode.',
  );
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([
    {
      id: 'init-1',
      timestamp: nowTime(),
      speaker: 'assistant',
      text: 'Welcome to VoiceCode AI. Select your spoken and coding language, then press Start Listening.',
      status: 'executed',
    },
  ]);

  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [pendingClearConfirm, setPendingClearConfirm] = useState(false);
  const [activeDockTab, setActiveDockTab] = useState<DockTab>('problems');
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const speechCtrlRef = useRef<VoiceRecognitionController | null>(null);
  const lastAlertedDiagIdRef = useRef<string | null>(null);

  const diagnostics = useMemo(() => {
    return analyzeCodeSyntax(code, language).filter((d) => !dismissedIds.has(d.id));
  }, [code, language, dismissedIds]);

  const announce = useCallback(
    (message: string, speak = true) => {
      setLastSpokenMessage(message);
      setLiveAnnouncement(message);
      if (speak) {
        speakText(message, accessibility.ttsEnabled, accessibility.ttsRate);
      }
    },
    [accessibility.ttsEnabled, accessibility.ttsRate],
  );

  const pushTranscript = useCallback(
    (entry: Omit<TranscriptEntry, 'id' | 'timestamp'>) => {
      setTranscripts((prev) => [
        {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowTime(),
        },
        ...prev.slice(0, 39),
      ]);
    },
    [],
  );

  const commitCodeChange = useCallback(
    (nextCode: string) => {
      setCode(nextCode);
      setDismissedIds(new Set());
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const updated = [...sliced, nextCode];
        setHistoryIdx(updated.length - 1);
        return updated;
      });
    },
    [historyIdx],
  );

  const handleUndo = useCallback(() => {
    if (historyIdx > 0) {
      const nextIdx = historyIdx - 1;
      setHistoryIdx(nextIdx);
      setCode(history[nextIdx]);
      announce('Last change has been undone.');
    } else {
      announce('Nothing to undo.');
    }
  }, [history, historyIdx, announce]);

  const handleRedo = useCallback(() => {
    if (historyIdx < history.length - 1) {
      const nextIdx = historyIdx + 1;
      setHistoryIdx(nextIdx);
      setCode(history[nextIdx]);
      announce('Change has been redone.');
    } else {
      announce('Nothing to redo.');
    }
  }, [history, historyIdx, announce]);

  // Sync Monaco markers whenever diagnostics or code change
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    const markers: Monaco.editor.IMarkerData[] = diagnostics.map((d) => ({
      severity:
        d.severity === 'error'
          ? monaco.MarkerSeverity.Error
          : monaco.MarkerSeverity.Warning,
      startLineNumber: d.line,
      startColumn: d.column,
      endLineNumber: d.endLine,
      endColumn: d.endColumn,
      message: `${d.message} — ${d.suggestion}`,
    }));
    monaco.editor.setModelMarkers(model, 'voicecode-ai', markers);
  }, [diagnostics, code]);

  // Proactively alert user when a new syntax error is detected
  useEffect(() => {
    const firstError = diagnostics.find((d) => d.severity === 'error');
    if (firstError && firstError.id !== lastAlertedDiagIdRef.current) {
      lastAlertedDiagIdRef.current = firstError.id;
      setActiveDockTab('problems');
      announce(firstError.spokenAlert);
      pushTranscript({
        speaker: 'assistant',
        text: `${firstError.spokenAlert} (${firstError.explanation})`,
        status: 'error',
      });
    } else if (!firstError) {
      lastAlertedDiagIdRef.current = null;
    }
  }, [diagnostics, announce, pushTranscript]);

  const applyDiagnosticFix = useCallback(
    (diag: CodeDiagnostic) => {
      if (!diag.fixedCode) return;
      commitCodeChange(diag.fixedCode);
      const msg = `Applied fix for line ${diag.line}: ${diag.message}.`;
      announce(msg);
      pushTranscript({ speaker: 'assistant', text: msg, status: 'executed' });
    },
    [commitCodeChange, announce, pushTranscript],
  );

  const rejectDiagnostic = useCallback(
    (diag: CodeDiagnostic) => {
      setDismissedIds((prev) => new Set(prev).add(diag.id));
      announce('Suggestion dismissed.');
    },
    [announce],
  );

  const handleRunCode = useCallback(async () => {
    setIsRunning(true);
    setActiveDockTab('console');
    const result = await executeCode(code, language);
    setExecutionResult(result);
    setIsRunning(false);
    announce(result.spokenSummary);
    pushTranscript({
      speaker: 'assistant',
      text: result.spokenSummary,
      status: result.success ? 'executed' : 'error',
    });
  }, [code, language, announce, pushTranscript]);

  const insertSnippetSmart = useCallback(
    (snippet: string) => {
      const trimmed = code.trimEnd();
      const nextCode = trimmed ? `${trimmed}\n${snippet}\n` : `${snippet}\n`;
      commitCodeChange(nextCode);
    },
    [code, commitCodeChange],
  );

  const processTranscript = useCallback(
    (rawText: string, confidence: number, spokenLangOverride?: SpokenLanguage) => {
      const activeSpoken = spokenLangOverride ?? spokenLanguage;
      const intent = interpretVoiceCommand({
        transcript: rawText,
        confidence,
        language,
        hasPendingConfirmation: pendingClearConfirm,
        hasPendingDiagnostic: diagnostics.length > 0,
      });

      pushTranscript({
        speaker: 'user',
        text: rawText,
        confidence,
        spokenLanguage: activeSpoken,
        status: intent.action === 'unclear' ? 'low-confidence' : 'recognized',
      });

      switch (intent.action) {
        case 'unclear': {
          announce(intent.spokenFeedback);
          pushTranscript({
            speaker: 'assistant',
            text: intent.spokenFeedback,
            status: 'low-confidence',
          });
          break;
        }
        case 'insert_code': {
          if (intent.codeSnippet) {
            insertSnippetSmart(intent.codeSnippet);
            announce(intent.spokenFeedback);
            pushTranscript({
              speaker: 'assistant',
              text: intent.spokenFeedback,
              status: 'executed',
            });
          }
          break;
        }
        case 'delete_last_line': {
          const lines = code.split('\n');
          if (lines.length > 0) {
            const next = lines.slice(0, -1).join('\n');
            commitCodeChange(next);
          }
          announce(intent.spokenFeedback);
          pushTranscript({ speaker: 'assistant', text: intent.spokenFeedback, status: 'executed' });
          break;
        }
        case 'clear_code': {
          setPendingClearConfirm(true);
          announce(intent.spokenFeedback);
          pushTranscript({ speaker: 'assistant', text: intent.spokenFeedback, status: 'recognized' });
          break;
        }
        case 'confirm_pending': {
          if (pendingClearConfirm) {
            setPendingClearConfirm(false);
            commitCodeChange('');
            announce('All code cleared.');
            pushTranscript({ speaker: 'assistant', text: 'All code cleared.', status: 'executed' });
          }
          break;
        }
        case 'cancel_pending': {
          setPendingClearConfirm(false);
          announce(intent.spokenFeedback);
          pushTranscript({ speaker: 'assistant', text: intent.spokenFeedback, status: 'executed' });
          break;
        }
        case 'accept_suggestion': {
          const topDiag = diagnostics.find((d) => d.fixedCode);
          if (topDiag) {
            applyDiagnosticFix(topDiag);
          } else {
            announce('There are no pending syntax suggestions to apply.');
          }
          break;
        }
        case 'reject_suggestion': {
          const topDiag = diagnostics[0];
          if (topDiag) {
            rejectDiagnostic(topDiag);
          }
          break;
        }
        case 'undo': {
          handleUndo();
          break;
        }
        case 'redo': {
          handleRedo();
          break;
        }
        case 'find_errors': {
          setActiveDockTab('problems');
          if (diagnostics.length === 0) {
            const okMsg = 'No syntax errors were found in your code.';
            announce(okMsg);
            pushTranscript({ speaker: 'assistant', text: okMsg, status: 'executed' });
          } else {
            const first = diagnostics[0];
            const msg = `Found ${diagnostics.length} issue${diagnostics.length > 1 ? 's' : ''}. ${first.spokenAlert} ${first.explanation}`;
            announce(msg);
            pushTranscript({ speaker: 'assistant', text: msg, status: 'error' });
          }
          break;
        }
        case 'explain_code': {
          const explanation = explainCodePlainLanguage(code, language);
          announce(explanation);
          pushTranscript({ speaker: 'assistant', text: explanation, status: 'executed' });
          break;
        }
        case 'run_code': {
          void handleRunCode();
          break;
        }
        case 'repeat_feedback': {
          announce(lastSpokenMessage);
          break;
        }
        case 'stop_listening': {
          speechCtrlRef.current?.stop();
          setIsListening(false);
          setIsPaused(false);
          announce(intent.spokenFeedback);
          break;
        }
      }
    },
    [
      spokenLanguage,
      language,
      pendingClearConfirm,
      diagnostics,
      pushTranscript,
      announce,
      insertSnippetSmart,
      code,
      commitCodeChange,
      applyDiagnosticFix,
      rejectDiagnostic,
      handleUndo,
      handleRedo,
      handleRunCode,
      lastSpokenMessage,
    ],
  );

  // Keep latest processTranscript in ref for speech callbacks
  const processRef = useRef(processTranscript);
  useEffect(() => {
    processRef.current = processTranscript;
  }, [processTranscript]);

  const startListening = useCallback(async (langOverride?: SpokenLanguage) => {
    if (demoMode && isSpeechRecognitionSupported()) {
      setDemoMode(false);
    } else if (demoMode) {
      announce("Browser speech recognition is unavailable here. Select a demo voice command or type one below.");
      return;
    }

    if (!speechCtrlRef.current) {
      speechCtrlRef.current = new VoiceRecognitionController();
    }

    const activeLang = langOverride ?? spokenLanguage;
    const started = await speechCtrlRef.current.start(
      activeLang,
      accessibility.noiseSuppression,
      {
        onInterim: (text) => setInterimText(text),
        onFinal: (text, conf) => {
          setInterimText('');
          processRef.current(text, conf);
        },
        onError: (errMsg) => {
          setIsListening(false);
          setDemoMode(true);
          announce(errMsg);
          pushTranscript({ speaker: 'system', text: errMsg, status: 'error' });
        },
        onEnd: () => {
          setIsListening(false);
        },
      },
    );

    if (started) {
      setIsListening(true);
      setIsPaused(false);
      announce("I'm listening. Tell me what code you want to write.");
      pushTranscript({
        speaker: 'assistant',
        text: "I'm listening. Tell me what code you want to write.",
        status: 'recognized',
      });
    }
  }, [demoMode, spokenLanguage, accessibility.noiseSuppression, announce, pushTranscript]);

  const stopListening = useCallback(() => {
    speechCtrlRef.current?.stop();
    setIsListening(false);
    setIsPaused(false);
    setInterimText('');
    announce('Microphone stopped.');
  }, [announce]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      void startListening();
    }
  }, [isListening, startListening, stopListening]);

  // Global keyboard shortcuts for accessibility
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleListening();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void handleRunCode();
      } else if (e.altKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        const explanation = explainCodePlainLanguage(code, language);
        announce(explanation);
      } else if (e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const top = diagnostics.find((d) => d.fixedCode);
        if (top) applyDiagnosticFix(top);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleListening, handleRunCode, code, language, announce, diagnostics, applyDiagnosticFix]);

  const handleLanguageChange = (nextLang: ProgrammingLanguage) => {
    setLanguage(nextLang);
    const starter = PROGRAMMING_LANGUAGES[nextLang].starterCode;
    setCode(starter);
    setHistory([starter]);
    setHistoryIdx(0);
    setExecutionResult(null);
    setDismissedIds(new Set());
    announce(`Switched programming language to ${PROGRAMMING_LANGUAGES[nextLang].name}.`);
  };

  const runDemoStep = (step: DemoStep) => {
    setSpokenLanguage(step.spokenLanguage);
    setInterimText(step.transcript);
    window.setTimeout(() => {
      setInterimText('');
      processTranscript(step.transcript, step.confidence, step.spokenLanguage);
    }, 350);
  };

  const handleEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
  };

  return (
    <div
      className={`ide-shell ${accessibility.highContrast ? 'high-contrast' : ''}`}
      style={{ '--ui-font-size': `${accessibility.fontSize}px` } as React.CSSProperties}
    >
      {/* Screen reader live announcement region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Top Command Bar */}
      <header className="top-bar" role="banner">
        <div className="brand-group">
          <div className="brand-logo" aria-hidden="true">
            VC
          </div>
          <div>
            <h1 className="brand-title">VoiceCode AI</h1>
          </div>
          <span className="brand-badge">Accessible Voice IDE</span>
        </div>

        <div className="toolbar-controls" role="toolbar" aria-label="Language and Accessibility Controls">
          <div className="control-group">
            <label htmlFor="spoken-lang-select" className="control-label">
              Spoken:
            </label>
            <select
              id="spoken-lang-select"
              className="select-input"
              value={spokenLanguage}
              onChange={(e) => {
                const val = e.target.value as SpokenLanguage;
                setSpokenLanguage(val);
                announce(`Spoken language set to ${SPOKEN_LANGUAGES[val].label}.`);
                if (isListening) {
                  speechCtrlRef.current?.stop();
                  void startListening(val);
                }
              }}
            >
              {Object.values(SPOKEN_LANGUAGES).map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="control-group">
            <label htmlFor="code-lang-select" className="control-label">
              Code:
            </label>
            <select
              id="code-lang-select"
              className="select-input"
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value as ProgrammingLanguage)}
            >
              {Object.values(PROGRAMMING_LANGUAGES).map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.name}
                </option>
              ))}
            </select>
          </div>

          <div className="control-group" aria-label="Font size controls">
            <Eye size={16} aria-hidden="true" />
            <button
              type="button"
              className="btn"
              aria-label="Decrease font size"
              onClick={() =>
                setAccessibility((a) => ({ ...a, fontSize: Math.max(13, a.fontSize - 2) }))
              }
            >
              A-
            </button>
            <span aria-live="off">{accessibility.fontSize}px</span>
            <button
              type="button"
              className="btn"
              aria-label="Increase font size"
              onClick={() =>
                setAccessibility((a) => ({ ...a, fontSize: Math.min(28, a.fontSize + 2) }))
              }
            >
              A+
            </button>
          </div>

          <button
            type="button"
            className={`btn ${accessibility.highContrast ? 'btn-active' : ''}`}
            aria-pressed={accessibility.highContrast}
            onClick={() =>
              setAccessibility((a) => {
                const next = !a.highContrast;
                announce(next ? 'High contrast mode enabled.' : 'High contrast mode disabled.');
                return { ...a, highContrast: next };
              })
            }
          >
            <Contrast size={16} aria-hidden="true" />
            High Contrast
          </button>

          <button
            type="button"
            className={`btn ${accessibility.ttsEnabled ? 'btn-active' : ''}`}
            aria-pressed={accessibility.ttsEnabled}
            onClick={() => {
              setAccessibility((a) => {
                const next = !a.ttsEnabled;
                if (!next) stopSpeaking();
                return { ...a, ttsEnabled: next };
              });
            }}
          >
            {accessibility.ttsEnabled ? (
              <Volume2 size={16} aria-hidden="true" />
            ) : (
              <VolumeX size={16} aria-hidden="true" />
            )}
            Voice Feedback
          </button>

          <button
            type="button"
            className={`btn ${demoMode ? 'btn-primary' : ''}`}
            aria-pressed={demoMode}
            onClick={() => setDemoMode((d) => !d)}
          >
            <Sparkles size={16} aria-hidden="true" />
            Demo Mode
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="workspace-grid">
        {/* Left Sidebar: Mic, Live Transcription, Demo Mode */}
        <aside className="voice-sidebar" aria-label="Voice Assistant and Transcription">
          <section className="panel-card" aria-labelledby="mic-panel-title">
            <div className="panel-header">
              <h2 id="mic-panel-title" className="panel-title">
                <Mic size={16} aria-hidden="true" />
                Voice Control
              </h2>
              <span
                className="brand-badge"
                title="WebRTC Noise Suppression & Echo Cancellation"
              >
                <ShieldCheck size={12} aria-hidden="true" />{' '}
                {accessibility.noiseSuppression ? 'Noise Filter ON' : 'Filter OFF'}
              </span>
            </div>

            <button
              type="button"
              className={`btn mic-hero-btn ${isListening ? 'mic-listening' : 'btn-primary'}`}
              onClick={toggleListening}
              aria-pressed={isListening}
            >
              {isListening ? (
                <>
                  <MicOff size={20} aria-hidden="true" />
                  Stop Listening (Alt+M)
                </>
              ) : (
                <>
                  <Mic size={20} aria-hidden="true" />
                  {demoMode ? 'Demo Mode Active (Click for Mic)' : 'Start Listening (Alt+M)'}
                </>
              )}
            </button>

            <div className="mic-sub-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (isListening) {
                    speechCtrlRef.current?.stop();
                    setIsListening(false);
                    setIsPaused(true);
                    announce('Listening paused.');
                  } else if (isPaused) {
                    void startListening();
                  }
                }}
                disabled={!isListening && !isPaused}
              >
                <Pause size={14} aria-hidden="true" />
                Pause
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => announce(lastSpokenMessage)}
              >
                <Volume2 size={14} aria-hidden="true" />
                Repeat
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  stopSpeaking();
                  setPendingClearConfirm(false);
                  setInterimText('');
                }}
              >
                <X size={14} aria-hidden="true" />
                Cancel
              </button>
            </div>

            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {SPOKEN_LANGUAGES[spokenLanguage].hint}
            </p>
          </section>

          {/* Live Transcription Panel */}
          <section className="panel-card" aria-labelledby="transcript-title">
            <div className="panel-header">
              <h2 id="transcript-title" className="panel-title">
                Live Transcription
              </h2>
              <button
                type="button"
                className="btn"
                style={{ padding: '0.2rem 0.5rem', fontSize: '0.78rem' }}
                onClick={() =>
                  setAccessibility((a) => ({ ...a, noiseSuppression: !a.noiseSuppression }))
                }
              >
                {accessibility.noiseSuppression ? 'Noise Supp: ON' : 'Noise Supp: OFF'}
              </button>
            </div>

            {interimText && (
              <div className="interim-box" aria-live="polite">
                <strong>Hearing:</strong> {interimText}
              </div>
            )}

            <form
              className="manual-command-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualCommand.trim()) return;
                processTranscript(manualCommand.trim(), 0.95);
                setManualCommand('');
              }}
            >
              <label htmlFor="manual-voice-input" className="sr-only">
                Type a voice command in English, Hindi, or Hinglish
              </label>
              <input
                id="manual-voice-input"
                type="text"
                className="text-input"
                placeholder="Type voice command (English/Hinglish)..."
                value={manualCommand}
                onChange={(e) => setManualCommand(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" aria-label="Send voice command">
                <Send size={16} aria-hidden="true" />
              </button>
            </form>

            <div className="transcript-list" role="log" aria-label="Voice command history">
              {transcripts.map((t) => (
                <div
                  key={t.id}
                  className={`transcript-item ${t.speaker} ${
                    t.status === 'low-confidence' ? 'low-confidence' : ''
                  }`}
                >
                  <div className="transcript-meta">
                    <span>
                      {t.speaker === 'user'
                        ? 'You'
                        : t.speaker === 'assistant'
                          ? 'VoiceCode AI'
                          : 'System'}
                    </span>
                    <span>
                      {t.confidence !== undefined
                        ? `${Math.round(t.confidence * 100)}% conf • `
                        : ''}
                      {t.timestamp}
                    </span>
                  </div>
                  <div>{t.text}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Interactive Demo Mode Scenarios */}
          {demoMode && (
            <section className="panel-card" aria-labelledby="demo-title">
              <div className="panel-header">
                <h2 id="demo-title" className="panel-title">
                  <Sparkles size={16} aria-hidden="true" />
                  Demo Voice Scenarios
                </h2>
              </div>
              <div className="demo-grid">
                {DEMO_SCENARIOS.map((step) => (
                  <button
                    key={step.label}
                    type="button"
                    className="btn demo-btn"
                    title={step.description}
                    onClick={() => runDemoStep(step)}
                  >
                    <span>
                      <strong>{step.label}</strong>
                      <br />
                      <small style={{ color: 'var(--text-secondary)' }}>
                        “{step.transcript}” ({Math.round(step.confidence * 100)}%)
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>

        {/* Right Column: Monaco Editor + Confirmation Banner + Bottom Console/Problems */}
        <main className="editor-column">
          <div className="editor-tabbar">
            <div className="file-tab">
              <Code2 size={16} aria-hidden="true" />
              <span>{PROGRAMMING_LANGUAGES[language].extension}</span>
              <span className="brand-badge">
                {diagnostics.length === 0
                  ? '0 Errors'
                  : `${diagnostics.length} Issue${diagnostics.length > 1 ? 's' : ''}`}
              </span>
            </div>

            <div className="editor-actions">
              <button
                type="button"
                className="btn"
                onClick={handleUndo}
                disabled={historyIdx <= 0}
                aria-label="Undo last change"
              >
                <RotateCcw size={15} aria-hidden="true" />
                Undo
              </button>
              <button
                type="button"
                className="btn"
                onClick={handleRedo}
                disabled={historyIdx >= history.length - 1}
                aria-label="Redo change"
              >
                <RotateCw size={15} aria-hidden="true" />
                Redo
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const explanation = explainCodePlainLanguage(code, language);
                  announce(explanation);
                  pushTranscript({ speaker: 'assistant', text: explanation, status: 'executed' });
                }}
              >
                <HelpCircle size={15} aria-hidden="true" />
                Explain (Alt+E)
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => void handleRunCode()}
                disabled={isRunning}
              >
                <Play size={15} aria-hidden="true" />
                {isRunning ? 'Running...' : 'Run Code (Ctrl+Enter)'}
              </button>
            </div>
          </div>

          {pendingClearConfirm && (
            <div className="confirmation-banner" role="alert">
              <span>
                <strong>Confirm Destructive Action:</strong> Clear all code in the editor?
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => processTranscript('yes', 1.0)}
                >
                  Yes, Clear All
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => processTranscript('no', 1.0)}
                >
                  Cancel (Keep Code)
                </button>
              </div>
            </div>
          )}

          <div className="monaco-wrapper" aria-label="Code Editor">
            <Editor
              height="100%"
              language={PROGRAMMING_LANGUAGES[language].monacoId}
              theme={accessibility.highContrast ? 'hc-black' : 'vs-dark'}
              value={code}
              onChange={(val) => {
                if (typeof val === 'string') {
                  commitCodeChange(val);
                }
              }}
              onMount={handleEditorMount}
              options={{
                fontSize: accessibility.fontSize + 1,
                lineHeight: Math.round((accessibility.fontSize + 1) * 1.5),
                minimap: { enabled: false },
                wordWrap: 'on',
                automaticLayout: true,
                scrollBeyondLastLine: false,
                accessibilitySupport: 'on',
                tabSize: 4,
              }}
            />
          </div>

          {/* Bottom Dock: Problems & AI Suggestions + Execution Console */}
          <section className="bottom-dock" aria-label="Diagnostics and Execution Console">
            <div className="dock-tabs">
              <div className="dock-tab-buttons" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeDockTab === 'problems'}
                  className={`btn ${activeDockTab === 'problems' ? 'btn-active' : ''}`}
                  onClick={() => setActiveDockTab('problems')}
                >
                  <AlertTriangle size={15} aria-hidden="true" />
                  Errors & Suggestions ({diagnostics.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeDockTab === 'console'}
                  className={`btn ${activeDockTab === 'console' ? 'btn-active' : ''}`}
                  onClick={() => setActiveDockTab('console')}
                >
                  <Terminal size={15} aria-hidden="true" />
                  Execution Console
                </button>
              </div>
            </div>

            <div className="dock-content" role="tabpanel">
              {activeDockTab === 'problems' ? (
                diagnostics.length === 0 ? (
                  <p style={{ margin: 0, color: 'var(--success)', fontWeight: 600 }}>
                    No syntax errors or missing brackets detected. Your code looks clean!
                  </p>
                ) : (
                  diagnostics.map((diag) => (
                    <div
                      key={diag.id}
                      className={`diagnostic-card ${diag.severity === 'warning' ? 'warning' : ''}`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <strong>
                          Line {diag.line}: {diag.message}
                        </strong>
                        <span className="brand-badge">{diag.severity.toUpperCase()}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.9rem' }}>
                        <strong>Why it happened:</strong> {diag.explanation}
                      </p>
                      <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                        <strong>Suggested fix:</strong> {diag.suggestion}
                      </p>
                      <div className="diagnostic-actions">
                        {diag.fixedCode && (
                          <button
                            type="button"
                            className="btn btn-success"
                            onClick={() => applyDiagnosticFix(diag)}
                          >
                            <Check size={14} aria-hidden="true" />
                            Accept Fix (Alt+F)
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn"
                          onClick={() => rejectDiagnostic(diag)}
                        >
                          <X size={14} aria-hidden="true" />
                          Reject
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() =>
                            announce(
                              `${diag.message} on line ${diag.line}. ${diag.explanation} Suggested fix: ${diag.suggestion}`,
                            )
                          }
                        >
                          <Volume2 size={14} aria-hidden="true" />
                          Read Aloud
                        </button>
                      </div>
                    </div>
                  ))
                )
              ) : executionResult ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong
                      style={{
                        color: executionResult.success ? 'var(--success)' : 'var(--danger)',
                      }}
                    >
                      {executionResult.success
                        ? 'Your program has executed successfully.'
                        : 'Program execution failed.'}{' '}
                      ({executionResult.mode} • {executionResult.durationMs}ms)
                    </strong>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => announce(executionResult.spokenSummary)}
                    >
                      <Volume2 size={14} aria-hidden="true" />
                      Read Output
                    </button>
                  </div>
                  {executionResult.stdout && (
                    <pre className="console-output">{executionResult.stdout}</pre>
                  )}
                  {executionResult.stderr && (
                    <pre className="console-output console-error">{executionResult.stderr}</pre>
                  )}
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    <strong>AI Summary:</strong> {executionResult.spokenSummary}
                  </p>
                </div>
              ) : (
                <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                  Press <strong>Run Code (Ctrl+Enter)</strong> or say <em>“Run the code”</em> to
                  execute your program and hear the output.
                </p>
              )}
            </div>
          </section>
        </main>
      </div>

      {/* Accessible Status Bar */}
      <footer className="status-bar" role="status">
        <span>
          {isListening
            ? 'MIC: LISTENING'
            : demoMode
              ? 'MODE: DEMO READY'
              : 'MIC: STANDBY'}{' '}
          | {PROGRAMMING_LANGUAGES[language].name} | {SPOKEN_LANGUAGES[spokenLanguage].label}
        </span>
        <span>Shortcuts: Alt+M (Mic) • Ctrl+Enter (Run) • Alt+E (Explain) • Alt+F (Fix)</span>
      </footer>
    </div>
  );
}
