export const MODEL_ID = 'gpt-6-luna';
export const EFFORTS = ['none', 'low', 'medium', 'high'] as const;
export type Effort = (typeof EFFORTS)[number];
export const DEFAULT_EFFORT: Effort = 'low';

export function isEffort(value: unknown): value is Effort {
  return EFFORTS.some((effort) => value === effort);
}

// Reasoning and visible output share the generation budget.
export function generationOptions(reasoningEffort: Effort, artifact = false) {
  const extra = { none: 0, low: 1024, medium: 3072, high: 6144 }[reasoningEffort];
  return {
    maxOutputTokens: (artifact ? 32_000 : 2_000) + extra,
    providerOptions: {
      openai: {
        reasoningEffort,
        ...(reasoningEffort !== 'none' && { reasoningSummary: 'auto' as const }),
        store: false,
        promptCacheOptions: { mode: 'explicit' as const, ttl: '30m' as const },
      },
    },
  };
}
