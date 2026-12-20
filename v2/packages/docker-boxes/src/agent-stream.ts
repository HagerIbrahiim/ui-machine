import type { AgentResult } from '@uim/core';

interface ResultEvent {
  type: 'result';
  result?: string;
  is_error?: boolean;
  total_cost_usd?: number;
  api_error_status?: number | null;
}

const LIMIT = /usage limit|limit reached|out of (extra )?usage|rate.?limit|resets? at/i;

/** Reads Claude Code's stream-json output: its final message, its cost, and whether a usage limit stopped it. */
export function parseAgentStream(lines: string[], exitCode: number): AgentResult {
  let result: ResultEvent | null = null;
  for (const line of lines) {
    if (!line.includes('"type":"result"')) continue;
    try {
      const e = JSON.parse(line) as ResultEvent;
      if (e.type === 'result') result = e;
    } catch {
      // a partial line: ignore
    }
  }
  const text = result?.result ?? '';
  const usageLimited =
    result?.api_error_status === 429 ||
    (!!result?.is_error && LIMIT.test(text)) ||
    (!result && LIMIT.test(lines.join('\n').slice(-2000)));
  return {
    exitCode,
    finalMessage: text,
    costUsd: typeof result?.total_cost_usd === 'number' ? result.total_cost_usd : null,
    usageLimited,
  };
}
