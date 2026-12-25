import { useLive } from '../../data/useLive';
import { getAISettings } from '../../ai/service';
import { DEFAULT_AI_SETTINGS, type AISettings } from '../../ai/types';

/** Live AI settings, so screens update as soon as AI is switched on or off. */
export function useAISettings(): AISettings {
  return useLive(getAISettings, [], DEFAULT_AI_SETTINGS);
}
