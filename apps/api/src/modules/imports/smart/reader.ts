import { recoverLists } from './assistant';
/** 复用一个隔离的 CPU 工作线程，限制排队数、堆和每个文件的执行时间。 */
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  semanticCatalog,
  targets,
  suggestFields,
} from '../parsers/sheet-field-matching';
import { inferTarget } from './decision';
import type { SemanticMatchDto, SmartFieldDto } from '../dto/smart-review.dto';
import { Worker } from 'node:worker_threads';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { preflightXlsxZip } from '../parsers/xlsx-zip-preflight';
import type { SmartSheetDto, SmartReviewDto } from '../dto/smart-review.dto';

let worker: Worker | undefined;
let queue = Promise.resolve();
let pending = 0;
export const version = 'smart-6/m2-3146e6a1/bge-75c43b06';
export const fingerprint = (bytes: Buffer | string) =>
  createHash('sha256').update(bytes).digest('hex');

/** 线程异常或超时即丢弃实例，不能把上一个请求的结果交给下一个批次。 */
function run<T>(
  request: Buffer | { queries: { target: string; label: string }[] },
) {
  return new Promise<T>((resolveResult, reject) => {
    const thread = (worker ??= new Worker(
      resolve(__dirname, '../../../../recognition/worker.ts'),
      {
        workerData: semanticCatalog,
        resourceLimits: { maxOldGenerationSizeMb: 512 },
        execArgv: ['--experimental-strip-types'],
      },
    ));
    thread.ref();
    const stop = () => {
      clearTimeout(timer);
      thread.off('message', receive);
      thread.off('error', fail);
      thread.off('exit', fail);
      thread.unref();
    };
    const fail = () => {
      stop();
      worker = undefined;
      void thread.terminate();
      reject(
        new ServiceUnavailableException('识别超时或资源不足，请拆分文件后重试'),
      );
    };
    const receive = ({ result, error }: { result: T; error?: string }) => {
      stop();
      if (error) reject(new BadRequestException(error));
      else resolveResult(result);
    };
    const timer = setTimeout(fail, 30000);
    thread
      .once('error', fail)
      .once('exit', fail)
      .once('message', receive)
      .postMessage(request);
  });
}

/** 共用串行工作队列，确保同一推理会话的结果对应当前请求。 */
async function enqueue<T>(request: Parameters<typeof run>[0]) {
  if (pending >= 4)
    throw new ServiceUnavailableException('识别任务繁忙，请稍后重试');
  pending++;
  const job = queue.then(() => run<T>(request));
  queue = job.then(
    () => undefined,
    () => undefined,
  );
  try {
    return await job;
  } finally {
    pending--;
  }
}

/** 在解压前验证文件，模型故障仍保留可供人工划区的稀疏原表。 */
export async function recognize(buffer: Buffer): Promise<SmartReviewDto> {
  if (buffer.length > 5 * 1024 * 1024)
    throw new BadRequestException('文件不能超过 5 MB');
  preflightXlsxZip(buffer);
  const sheets = await enqueue<SmartSheetDto[]>(buffer);
  if (!sheets.some((s) => s.cells.length))
    throw new BadRequestException('工作簿没有有效内容');
  for (const sheet of sheets) {
    sheet.excluded = [];
    recoverLists(sheet);
  }
  await matchHeaders(sheets);
  return { version, sheets, operations: 0, links: [] };
}

/** 仅对规则未识别的原始表头进行推理。按台账和标签去重，手工划区后重新绑定来源。 */
export async function matchHeaders(sheets: SmartSheetDto[], range?: string) {
  const known = new Map<string, boolean>();
  const pendingHeaders = new Map<
    string,
    { query: { target: string; label: string }; fields: SmartFieldDto[] }
  >();
  for (const sheet of sheets)
    for (const region of sheet.regions) {
      if (
        sheet.degraded ||
        region.excluded ||
        (range && range !== region.range)
      )
        continue;
      const targetKey = region.target ?? inferTarget(region);
      const target = targets.find((t) => t.key === targetKey);
      if (!target) continue;
      for (const record of region.records)
        for (const f of record.fields) {
          const label = f.label;
          if (
            f.field ||
            f.excluded ||
            f.semantic?.target === target.key ||
            label.length > 80
          )
            continue;
          const query = { target: target.key, label };
          const id = JSON.stringify(query);
          if (!known.has(id))
            known.set(
              id,
              !!suggestFields('', [label.split(' / ').at(-1)!], target)[0],
            );
          if (known.get(id)) continue;
          if (!pendingHeaders.has(id) && pendingHeaders.size >= 256) continue;
          const item = pendingHeaders.get(id) ?? {
            query,
            fields: [] as SmartFieldDto[],
          };
          item.fields.push(f);
          pendingHeaders.set(id, item);
        }
    }
  const groups = [...pendingHeaders.values()];
  if (!groups.length) return;
  const matches = await enqueue<(SemanticMatchDto | undefined)[]>({
    queries: groups.map((g) => g.query),
  });
  groups.forEach((g, i) => {
    for (const f of g.fields) f.semantic = matches[i];
  });
}
