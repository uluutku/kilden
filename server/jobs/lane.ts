import { Cancelled } from '../errors.ts';

interface Waiting {
  start: () => void;
}

/** Runs one task at a time, in the order they arrived. A cancelled task leaves the line at once. */
export class Lane {
  #busy = false;
  readonly #waiting: Waiting[] = [];

  async run<Result>(signal: AbortSignal, task: () => Promise<Result>): Promise<Result> {
    if (this.#busy) await this.#waitForTurn(signal);
    this.#busy = true;
    try {
      if (signal.aborted) throw new Cancelled();
      return await task();
    } finally {
      const next = this.#waiting.shift();
      // The lane stays busy while it is handed over, so nobody can slip in between.
      if (next) next.start();
      else this.#busy = false;
    }
  }

  #waitForTurn(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const entry: Waiting = { start: resolve };
      this.#waiting.push(entry);
      const leave = () => {
        const index = this.#waiting.indexOf(entry);
        if (index < 0) return;
        this.#waiting.splice(index, 1);
        reject(new Cancelled());
      };
      if (signal.aborted) leave();
      else signal.addEventListener('abort', leave, { once: true });
    });
  }
}

/** Jobs that need different things run side by side; two jobs never share the GPU. */
export const lanes = { writer: new Lane(), gpu: new Lane(), blender: new Lane() };

export type LaneName = keyof typeof lanes;
