import type { Queryable } from "./db";

export interface RateDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Fixed-window rate limit stored in Postgres, so the limit holds across serverless instances.
 * Each call counts one hit. Hits above `limit` in the current window are refused.
 * The single upsert is atomic per bucket.
 */
export async function consumeRateLimit(
  db: Queryable,
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<RateDecision> {
  const { rows } = await db.query<{ hits: number; retry_after: number }>(
    `insert into public.rate_limits as r (bucket, window_started_at, hits)
     values ($1, now(), 1)
     on conflict (bucket) do update set
       window_started_at = case when r.window_started_at <= now() - make_interval(secs => $2::int)
                                then now() else r.window_started_at end,
       hits = case when r.window_started_at <= now() - make_interval(secs => $2::int)
                   then 1 else r.hits + 1 end
     returning hits,
       greatest(1, ceil(extract(epoch from (window_started_at + make_interval(secs => $2::int) - now()))))::int as retry_after`,
    [bucket, windowSeconds]
  );
  const row = rows[0];
  return { allowed: row.hits <= limit, retryAfterSeconds: row.retry_after };
}

/** Removes a bucket, used after a successful sign-in so the counter starts again. */
export async function clearRateLimit(db: Queryable, bucket: string): Promise<void> {
  await db.query("delete from public.rate_limits where bucket = $1", [bucket]);
}
