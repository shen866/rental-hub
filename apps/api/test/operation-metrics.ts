import type { DataSource } from 'typeorm';

export const waves = 20;
export const waveIntervalMs = 1000;
export const quietMs = 10000;
export const loadBudgetMs = waves * waveIntervalMs;

/** 慢请求可延长窗口，不能用原计划结束时间截断最后一次响应后的观察期。 */
export function sampleDeadline(start: number, finished: number) {
  return Math.max(start + loadBudgetMs, finished) + quietMs;
}

// 按毫秒分桶。超时以上归入末桶，最大值单独保留。
export function latency() {
  const histogram = new Uint32Array(10002);
  let size = 0,
    maxMs = 0;
  function percentile(fraction: number) {
    let left = Math.ceil(size * fraction);
    return histogram.findIndex((n) => (left -= n) <= 0);
  }
  return {
    add(ms: number) {
      const rounded = Math.ceil(ms);
      histogram[Math.min(rounded, histogram.length - 1)]++;
      maxMs = Math.max(maxMs, rounded);
      size++;
    },
    p95: () => percentile(0.95),
    summary: () => ({
      requests: size,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      maxMs,
    }),
  };
}

export function endpoints() {
  const metrics = new Map<
    string,
    ReturnType<typeof latency> & { failures: number; timeouts: number }
  >();
  return {
    observe(path: string, ms: number, failed: boolean, timeout: boolean) {
      let value = metrics.get(path);
      if (!value) {
        value = { ...latency(), failures: 0, timeouts: 0 };
        metrics.set(path, value);
      }
      value.add(ms);
      if (failed) value.failures++;
      if (timeout) value.timeouts++;
    },
    summary: () =>
      Object.fromEntries(
        Array.from(metrics, ([path, v]) => [
          path,
          { ...v.summary(), failures: v.failures, timeouts: v.timeouts },
        ]),
      ),
  };
}

/** 统计本窗口新投递的付款事件及上窗仍待投递的事件。数据库时间保留微秒，避免每轮重扫全部历史。 */
export function eventMonitor(db: DataSource) {
  let since = '-infinity';
  let carried: string[] = [];
  return async (day: string) => {
    const [row] = await db.query<
      {
        cutoff: string;
        pendingIds: string[];
        oldestPendingMs: number | null;
        dispatched: number;
        dispatchP95Ms: number | null;
        dispatchMaxMs: number | null;
        stalled: number;
        finished: number;
        retries: number;
      }[]
    >(
      `
    WITH delays AS (
      SELECT EXTRACT(epoch FROM ("dispatchedAt"-"createdAt"::timestamptz))*1000 AS ms
      FROM outbox_events WHERE status='DISPATCHED' AND "eventType"='disbursement.recorded'
        AND ("createdAt">=$2::timestamp OR id=ANY($3::uuid[]))
    ), queue AS (
      SELECT COALESCE(array_agg(id) FILTER(WHERE status='PENDING'),'{}') AS "pendingIds",
        ceil(EXTRACT(epoch FROM (now()-min("createdAt") FILTER(WHERE status='PENDING')::timestamptz))*1000)::int AS "oldestPendingMs",
        count(*) FILTER(WHERE status='FAILED' OR "createdAt"<now()-interval '5 minutes')::int AS stalled
      FROM outbox_events WHERE status IN ('PENDING','FAILED')
    )
    SELECT localtimestamp::text AS cutoff, queue.*,
      (SELECT count(*)::int FROM delays) AS dispatched,
      (SELECT ceil(percentile_disc(0.95) WITHIN GROUP (ORDER BY ms))::int FROM delays) AS "dispatchP95Ms",
      (SELECT ceil(max(ms))::int FROM delays) AS "dispatchMaxMs",
      (SELECT count(*)::int FROM apartment_jobs WHERE day=$1 AND "finishedAt" IS NOT NULL) AS finished,
      (SELECT count(*)::int FROM apartment_jobs WHERE day=$1 AND attempts>1) AS retries
    FROM queue`,
      [day, since, carried],
    );
    const { cutoff, pendingIds, ...metrics } = row;
    since = cutoff;
    carried = pendingIds;
    return { ...metrics, pending: pendingIds.length };
  };
}
