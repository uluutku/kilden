/** Asks a model behind an OpenAI-compatible address, such as Ollama or LM Studio. */
import fs from 'node:fs';
import { config, resolvePath } from '../config.ts';
import { expandHome } from './home.ts';

const TIMEOUT_MS = 180_000;

export async function askLocalModel(prompt: string, signal?: AbortSignal): Promise<string> {
  const { url, model, keyFile } = config.writer.local;
  const key = keyFile && fs.readFileSync(resolvePath(expandHome(keyFile)), 'utf8').trim();
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${url.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        'content-type': 'application/json',
        ...(key && { authorization: `Bearer ${key}` }),
      },
      body: JSON.stringify({
        model,
        temperature: 0.6,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
  } catch (error) {
    throw new Error(`The local model did not answer (${url}): ${(error as Error).message}`);
  }
  if (!response.ok) {
    // The body can hold private details of the server, so it only goes to the log.
    console.error(`Local model ${response.status}:`, (await response.text()).slice(0, 200));
    throw new Error(
      `The local model answered with an error (${response.status}). Details are in the studio log.`,
    );
  }
  const answer = (await response.json()) as { choices: { message: { content: string } }[] };
  const content = answer.choices[0]?.message.content ?? '';
  return content.replace(/<think>[\s\S]*?<\/think>/g, '');
}
