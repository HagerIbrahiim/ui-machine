/** The job cannot produce something correct. The reason is shown to the user as is. */
export class StopError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'StopError';
  }
}

/** Claude's usage limit was reached. The queue pauses; the job is not failed. */
export class UsageLimitError extends Error {
  constructor(readonly detail: string) {
    super(`Claude usage limit reached: ${detail}`);
    this.name = 'UsageLimitError';
  }
}

/** The job was cancelled (by a user, or by the time limit). Nothing was pushed. */
export class CancelledError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'CancelledError';
  }
}
