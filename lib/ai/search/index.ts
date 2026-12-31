import { tool } from 'ai';
import { z } from 'zod';
import type { Reserve } from '../../usage';
import { searchProvider } from './providers';

function unavailable(reason: string) {
  return { available: false, reason, message: 'Web search is currently unavailable. Do not retry this turn.' };
}

export function searchTool(reserve: Reserve, provider = searchProvider()) {
  let blocked = false;
  return tool({
    description: 'Search the web for factual information. Cite the returned URLs alongside supported claims.',
    inputSchema: z.object({ query: z.string().trim().min(1).max(400) }),
    execute: async ({ query }, { abortSignal }) => {
      if (!provider || blocked) return unavailable('unavailable');
      try {
        const settle = await reserve(provider.reserveMicros, 'search');
        if (typeof settle !== 'function') {
          blocked = true;
          return unavailable(settle);
        }
        const timeout = AbortSignal.timeout(15000);
        const signal = abortSignal ? AbortSignal.any([abortSignal, timeout]) : timeout;
        const { usedMicros, ...result } = await provider.search(query, signal);
        if (usedMicros != null) await settle(usedMicros);
        return { available: true, ...result };
      } catch {
        blocked = true;
        return unavailable('search_failed');
      }
    },
  });
}
