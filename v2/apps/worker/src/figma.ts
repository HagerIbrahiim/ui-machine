import { StopError, type DesignSource } from '@uim/core';
import { SentDesignSource } from '@uim/design-twin';
import { readData, type JobRow, type Sql } from '@uim/store';

/** A job's design: what its requester's own Figma plugin read. No other Figma is ever used. */
export function figmaFor(sql: Sql, job: Pick<JobRow, 'readIds'>): DesignSource {
  if (job.readIds.length === 0) throw new StopError('this screen has no design. Press Run again.');
  return new SentDesignSource(job.readIds.map((id) => () => readData(sql, id)));
}
