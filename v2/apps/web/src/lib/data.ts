import 'server-only';
import { designWait, type DesignWait, type Sql } from '@uim/store';

export interface ScreenRow {
  id: string;
  screenName: string;
  repo: string;
  provider: string;
  status: string;
  step: string | null;
  reason: string | null;
  createdAt: Date;
  prUrl: string | null;
  /** Set while the job waits for its design from the requester's Figma. */
  design: DesignWait | null;
  /** The number of the first state that has a picture. */
  picture: number | null;
}

/** The user's own jobs ("My screens"), newest first. */
export async function myScreens(sql: Sql, userId: number): Promise<ScreenRow[]> {
  const rows = await sql<Array<Omit<ScreenRow, 'design'>>>`
    SELECT j.id, j.request->>'screenName' AS "screenName", p.repo, p.provider, j.status, j.step, j.reason,
           j.created_at AS "createdAt", j.result->>'prUrl' AS "prUrl",
           (SELECT min(s.n)::int - 1 FROM jsonb_array_elements(j.result->'states') WITH ORDINALITY AS s (state, n)
            WHERE s.state->>'sideBySidePng' IS NOT NULL) AS picture
    FROM jobs j JOIN projects p ON p.id = j.project_id
    WHERE j.user_id = ${userId} ORDER BY j.created_at DESC LIMIT 30`;
  return Promise.all(
    rows.map(async (r) => ({ ...r, design: r.status === 'queued' ? await designWait(sql, r.id) : null })),
  );
}
