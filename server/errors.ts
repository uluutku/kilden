/** The user stopped the job. */
export class Cancelled extends Error {
  constructor() {
    super('Cancelled');
  }
}

/** An error the HTTP API answers with this status instead of 400. */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
