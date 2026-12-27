/** Reads the JSON object out of an answer, even with text around it. Null when there is none. */
export function extractJson(answer: string): Record<string, unknown> | null {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  return start < 0 || end < start ? null : JSON.parse(answer.slice(start, end + 1));
}

/** Reads the first fenced code block, or the whole answer when there is none. */
export const extractCode = (answer: string): string =>
  (/```(?:python)?\s*\n([\s\S]*?)```/.exec(answer)?.[1] ?? answer).trim();
