import { PRESETS, type PresetKey } from '../data/sample-notes';
import type { DemoView } from '../components/InputPanel';

/** Initial demo state read from the page URL, so a post can link straight to a scenario */
export interface UrlState {
  view?: DemoView;
  preset?: PresetKey;
  maxTokens?: number;
}

const VIEWS: readonly DemoView[] = ['chunks', 'compare', 'analyzer'];

/** Same bounds and step as the Max Tokens slider */
const MIN_TOKENS = 128;
const MAX_TOKENS = 2048;
const TOKEN_STEP = 64;

/**
 * Read `?view=compare&preset=triage&tokens=128` from a query string.
 * Unknown or out-of-range values are ignored, so a bad link still opens
 * the default demo.
 */
export function readUrlState(search: string): UrlState {
  const params = new URLSearchParams(search);
  const state: UrlState = {};

  const view = params.get('view');
  if (view !== null && (VIEWS as readonly string[]).includes(view)) {
    state.view = view as DemoView;
  }

  const preset = params.get('preset');
  if (preset !== null && Object.prototype.hasOwnProperty.call(PRESETS, preset)) {
    state.preset = preset as PresetKey;
  }

  const tokensParam = params.get('tokens');
  const tokens = tokensParam === null ? NaN : Number(tokensParam);
  if (
    Number.isInteger(tokens) &&
    tokens >= MIN_TOKENS &&
    tokens <= MAX_TOKENS &&
    (tokens - MIN_TOKENS) % TOKEN_STEP === 0
  ) {
    state.maxTokens = tokens;
  }

  return state;
}
