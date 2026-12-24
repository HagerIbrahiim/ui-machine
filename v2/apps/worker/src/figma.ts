import { StopError, type DesignSource } from '@uim/core';
import { SentDesignSource } from '@uim/design-twin';
import { readData, type JobRow, type Sql } from '@uim/store';

/**
 * Where a job's design comes from. A website job has what its requester's own Figma plugin read, and never uses
 * another Figma. null: a command line job, which has no person and uses the machine's own Figma box.
 */
export function figmaFor(sql: Sql, job: Pick<JobRow, 'userId' | 'readIds'>): DesignSource | null {
  if (job.readIds.length > 0) return new SentDesignSource(job.readIds.map((id) => () => readData(sql, id)));
  if (job.userId === null) return null;
  throw new StopError('this screen has no design. Press Run again.');
}
