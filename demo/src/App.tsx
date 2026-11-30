import { useState, useCallback, useRef } from 'react';
import Header from './components/Header';
import InputPanel, { type DemoView } from './components/InputPanel';
import AnalyzerSettingsPanel, { type RecordingNotice } from './components/AnalyzerSettings';
import AnalyzerView, { type EntityFocusRequest } from './components/AnalyzerView';
import AnalyzerSidePanel from './components/AnalyzerSidePanel';
import AnnotatedView from './components/AnnotatedView';
import ChunkCards from './components/ChunkCards';
import ComparisonPanel from './components/ComparisonPanel';
import SummaryBar from './components/SummaryBar';
import { useChunker, type ChunkerConfig } from './hooks/useChunker';
import { useComparison } from './hooks/useComparison';
import { useAnalyzer, type AnalyzerSettings } from './hooks/useAnalyzer';
import { PRESETS, type PresetKey } from './data/sample-notes';
import { AZURE_RECORDINGS } from './data/recordings';
import { hasRecordingFor } from './utils/replayAdapter';
import { readUrlState } from './utils/urlState';

const DEFAULT_CONFIG: ChunkerConfig = {
  maxTokens: 512,
  preserveVitals: true,
  phiDetection: true,
  detectNegations: true,
  preserveMedications: true,
  detectTemporal: true,
  detectSeverity: true,
};

/** The demo opens on Compare with ED Triage, where the generic splitter visibly breaks vitals */
const DEFAULT_VIEW: DemoView = 'compare';
const DEFAULT_COMPARE_PRESET: PresetKey = 'triage';
/** Other views open on the Complex Note, which has a recorded Azure result for the Analyzer */
const DEFAULT_PRESET: PresetKey = 'complex';

/**
 * Max tokens the Compare view switches to the first time it opens, unless the
 * visitor already chose a size. Generic splitters rarely break anything at 512.
 */
const COMPARE_DEFAULT_TOKENS = 128;

/** Optional deep link, e.g. `?view=compare&preset=triage&tokens=128` */
const URL_STATE = readUrlState(window.location.search);
const INITIAL_VIEW: DemoView = URL_STATE.view ?? DEFAULT_VIEW;
const INITIAL_PRESET: PresetKey =
  URL_STATE.preset ?? (INITIAL_VIEW === 'compare' ? DEFAULT_COMPARE_PRESET : DEFAULT_PRESET);
const INITIAL_MAX_TOKENS =
  URL_STATE.maxTokens ?? (INITIAL_VIEW === 'compare' ? COMPARE_DEFAULT_TOKENS : DEFAULT_CONFIG.maxTokens);

/** Recorded Azure results exist for every sample note except ED Triage */
const isRecorded = (preset: PresetKey) => hasRecordingFor(AZURE_RECORDINGS, preset);

const DEFAULT_ANALYZER_SETTINGS: AnalyzerSettings = {
  provider: isRecorded(INITIAL_PRESET) ? 'recorded' : 'local',
  endpoint: '',
  apiKey: '',
  phiPolicy: 'mask',
  negationPolicy: 'either',
};

export default function App() {
  const [activePreset, setActivePreset] = useState<PresetKey>(INITIAL_PRESET);
  const [text, setText] = useState(PRESETS[INITIAL_PRESET].note);
  const [config, setConfig] = useState<ChunkerConfig>({ ...DEFAULT_CONFIG, maxTokens: INITIAL_MAX_TOKENS });
  const [view, setView] = useState<DemoView>(INITIAL_VIEW);
  const [analyzerSettings, setAnalyzerSettings] = useState<AnalyzerSettings>(DEFAULT_ANALYZER_SETTINGS);
  // True while the Analyzer runs locally only because the sample has no recording
  const [autoLocal, setAutoLocal] = useState(
    AZURE_RECORDINGS.length > 0 && !isRecorded(INITIAL_PRESET),
  );
  // Once the visitor (or the URL) picks a size, the Compare view keeps it
  const tokensChosen = useRef(URL_STATE.maxTokens !== undefined || INITIAL_VIEW === 'compare');
  const [focusRequest, setFocusRequest] = useState<EntityFocusRequest | null>(null);
  const compareMode = view === 'compare';
  const analyzerMode = view === 'analyzer';

  const { result, detections, error } = useChunker(text, config);
  const { naiveResult, brokenPatterns, medDevKitBrokenPatterns } = useComparison(
    compareMode ? text : '',
    config.maxTokens,
    result,
  );

  const analyzer = useAnalyzer(text, analyzerSettings, analyzerMode);

  const handlePresetChange = useCallback(
    (key: PresetKey) => {
      setActivePreset(key);
      setText(PRESETS[key].note);
      // Run locally for a sample with no recording instead of showing a failed
      // Azure call, and switch back when the visitor picks a recorded sample.
      if (analyzerSettings.provider === 'recorded' && !isRecorded(key)) {
        setAutoLocal(true);
        setAnalyzerSettings({ ...analyzerSettings, provider: 'local' });
      } else if (analyzerSettings.provider === 'local' && autoLocal && isRecorded(key)) {
        setAutoLocal(false);
        setAnalyzerSettings({ ...analyzerSettings, provider: 'recorded' });
      }
    },
    [analyzerSettings, autoLocal],
  );

  const handleAnalyzerSettingsChange = useCallback(
    (next: AnalyzerSettings) => {
      // A provider the visitor picks themselves is never switched automatically
      if (next.provider !== analyzerSettings.provider) setAutoLocal(false);
      setAnalyzerSettings(next);
    },
    [analyzerSettings.provider],
  );

  const handleConfigChange = useCallback(
    (next: ChunkerConfig) => {
      if (next.maxTokens !== config.maxTokens) tokensChosen.current = true;
      setConfig(next);
    },
    [config.maxTokens],
  );

  const handleViewChange = useCallback((next: DemoView) => {
    if (next === 'compare' && !tokensChosen.current) {
      tokensChosen.current = true;
      setConfig((c) => ({ ...c, maxTokens: COMPARE_DEFAULT_TOKENS }));
    }
    setView(next);
  }, []);

  const handleSelectEntity = useCallback((index: number) => {
    setFocusRequest((prev) => ({ index, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  let recordingNotice: RecordingNotice = 'none';
  if (analyzerSettings.provider === 'local' && autoLocal) {
    recordingNotice = 'auto-local';
  } else if (analyzerSettings.provider === 'recorded') {
    if (AZURE_RECORDINGS.length === 0) {
      recordingNotice = 'no-recordings';
    } else if (
      text === PRESETS[activePreset].note &&
      !hasRecordingFor(AZURE_RECORDINGS, activePreset)
    ) {
      // A sample note that was never recorded (e.g. ED Triage)
      recordingNotice = 'no-preset-recording';
    } else if (
      analyzer.run?.mode === 'recorded' &&
      analyzer.run.analysis.metadata.providers.some((p) => p.status === 'failed')
    ) {
      recordingNotice = 'no-match';
    }
  }

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      <Header />

      {error && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-2 text-sm text-red-700">
          Error: {error}
        </div>
      )}

      <main className="flex-1 flex overflow-hidden">
        {/* Input Panel */}
        <div className="w-72 flex-shrink-0 border-r border-slate-200 bg-gray-50 overflow-auto">
          <InputPanel
            text={text}
            onTextChange={setText}
            activePreset={activePreset}
            onPresetChange={handlePresetChange}
            config={config}
            onConfigChange={handleConfigChange}
            view={view}
            onViewChange={handleViewChange}
          >
            {analyzerMode && (
              <AnalyzerSettingsPanel
                settings={analyzerSettings}
                onChange={handleAnalyzerSettingsChange}
                canAnalyze={analyzer.canAnalyze}
                loading={analyzer.loading}
                onAnalyze={analyzer.analyze}
                recordingNotice={recordingNotice}
              />
            )}
          </InputPanel>
        </div>

        {analyzerMode ? (
          <>
            <div className="flex-1 border-r border-slate-200 bg-white overflow-hidden">
              <AnalyzerView
                run={analyzer.run}
                loading={analyzer.loading}
                error={analyzer.error}
                provider={analyzerSettings.provider}
                hasText={text.trim() !== ''}
                focusRequest={focusRequest}
              />
            </div>
            <div className="w-96 flex-shrink-0 bg-gray-50 overflow-hidden">
              <AnalyzerSidePanel
                run={analyzer.run}
                loading={analyzer.loading}
                provider={analyzerSettings.provider}
                config={config}
                onSelectEntity={handleSelectEntity}
              />
            </div>
          </>
        ) : compareMode ? (
          /* Comparison View */
          <div className="flex-1 overflow-hidden">
            <ComparisonPanel
              result={result}
              naiveResult={naiveResult}
              brokenPatterns={brokenPatterns}
            />
          </div>
        ) : (
          <>
            {/* Annotated View */}
            <div className="flex-1 border-r border-slate-200 bg-white overflow-hidden">
              <AnnotatedView
                text={text}
                detections={detections}
                config={config}
              />
            </div>

            {/* Chunk Cards */}
            <div className="w-96 flex-shrink-0 bg-gray-50 overflow-hidden">
              <ChunkCards result={result} />
            </div>
          </>
        )}
      </main>

      <SummaryBar
        result={result}
        detections={detections}
        compareMode={compareMode}
        naiveResult={naiveResult}
        brokenPatterns={brokenPatterns}
        medDevKitBrokenPatterns={medDevKitBrokenPatterns}
        analyzerMode={analyzerMode}
        analysis={analyzer.run?.analysis}
      />
    </div>
  );
}
