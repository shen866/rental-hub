import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';

const logger = new Logger('HTTP');

/** 只记录路由模板与系统 UUID，任何来自 URL、请求体或请求头的自由文本都不入日志。 */
export function requestContext(
  req: Request & { user?: { id: string } },
  res: Response,
) {
  const route = (req.route as { path?: unknown } | undefined)?.path;
  const ids = Object.values(req.params ?? {}).filter(
    (value) =>
      typeof value === 'string' &&
      /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value),
  );
  return {
    requestId: res.getHeader('X-Request-Id'),
    method: req.method,
    route: typeof route === 'string' ? route : 'unmatched',
    actorId: req.user?.id,
    targetIds: ids,
  };
}

/** 在鉴权之前分配追踪号，记录已完成或提前断开的请求，跳过健康探针成功日志。 */
export function requestLog(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.setHeader('X-Request-Id', randomUUID());
  res.once('close', () => {
    if (
      res.writableFinished &&
      res.statusCode < 400 &&
      req.path.startsWith('/api/health')
    )
      return;
    logger.log(
      JSON.stringify({
        ...requestContext(req, res),
        status: res.writableFinished ? res.statusCode : 499,
        durationMs: Date.now() - start,
      }),
    );
  });
  next();
}
