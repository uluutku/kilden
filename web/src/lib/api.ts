/** Calls to the studio's HTTP API. */
const HEADERS = { 'content-type': 'application/json', 'x-kilden': 'web' };
const MAX_REPORTS = 10;

let reports = 0;

export async function api<Result = unknown>(
  route: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<Result> {
  let response: Response;
  try {
    response = await fetch(`/api/${route}`, {
      method,
      headers: HEADERS,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the studio. Make sure it is running.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Unknown error');
  return result;
}

/** Writes a problem of the page to data/ui.log on this PC. It goes nowhere else. */
export function report(message: string): void {
  if (reports++ >= MAX_REPORTS) return;
  api('client-log', { message: message.slice(0, 1500) }).catch(() => {});
}

export function reportUncaughtErrors(): void {
  addEventListener('error', event =>
    report(`${event.message} ${event.filename}:${event.lineno} ${event.error?.stack ?? ''}`),
  );
  addEventListener('unhandledrejection', event =>
    report(`promise: ${event.reason?.stack ?? event.reason}`),
  );
}
