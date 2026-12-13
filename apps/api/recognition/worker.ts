/** 智能迁入工作线程。限制原始矩形与合并面积，只向主线程交付可序列化的来源证据。 */
import {
  createCatalogMatcher,
  type Catalog,
  type Query,
} from './core/catalog-matcher.ts';
import { parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { XLSX, readWorkbook, occupied } from './core/01-workbook.ts';
import { splitWithPolicy } from './core/02-regions.ts';
import { alias, fields } from './core/fields.ts';
import { classifyMixedForm } from './core/mixed-form.ts';
import { independentTables } from './core/table-cover.ts';
import { classifyRegion } from './core/03-layout.ts';
import { RegionPlanner } from './core/region-plans.ts';
import { createPipeline } from './core/pipeline.ts';
import { createBge } from './core/bge.ts';
import { AdoptionPolicy } from './core/adoption.ts';
import { decide, type Model } from './train/02-regions/model.ts';
import type { WorkBook, CellObject } from 'xlsx';
import type { Sheet } from './core/types.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
let model: Model | undefined;
let semantic: Awaited<ReturnType<typeof createBge>> | undefined;
let official: ReturnType<typeof createCatalogMatcher> | undefined;
let initialized = false;

/** 首次请求校验推理实现、词表、树与权重。校验或初始化失败时保留原件供手工划区。 */
async function initialize() {
  if (initialized) return;
  initialized = true;
  try {
    for (const line of read('runtime.sha256').toString().trim().split('\n')) {
      const [hash, path] = line.split('  ');
      if (createHash('sha256').update(read(path)).digest('hex') !== hash)
        return;
    }
    model = JSON.parse(
      read('train/02-regions/frozen.json').toString(),
    ) as Model;
    // 只扩展身份标签。租金、押金等跨主体同义词必须保留独立的业务验证。
    if (workerData) {
      const tenant = (workerData as Catalog)
        .find((t) => t.target === 'leases')
        ?.columns.find((c) => c.key === 'tenantName');
      for (const name of tenant?.names ?? [])
        if (!alias(name)) fields.tenantName.aliases.push(name);
    }
    semantic = await createBge();
    if (workerData)
      official = createCatalogMatcher(workerData as Catalog, semantic.embed);
  } catch {
    semantic = undefined;
  }
}

/** 防止伪造尺寸、合并重叠或覆盖非空值，避免按不可信范围分配空间。 */
function check(book: WorkBook) {
  if (!book.SheetNames.length || book.SheetNames.length > 12)
    throw Error('工作簿须包含 1 至 12 张表');
  let total = 0,
    merged = 0;
  for (const name of book.SheetNames) {
    const ws = book.Sheets[name];
    const seen = new Set<string>();
    for (const [ref, c] of Object.entries(ws)) {
      if (ref.startsWith('!')) continue;
      const { r, c: col } = XLSX.utils.decode_cell(ref);
      if (r < 0 || col < 0 || r >= 1002 || col >= 100 || ++total > 100000)
        throw Error('工作表超出 1002 行、100 列或全文件 10 万格限制');
      const cell = c as CellObject;
      if (cell.f && cell.v == null) cell.t = 'z';
    }
    for (const { s, e } of ws['!merges'] ?? []) {
      merged += (e.r - s.r + 1) * (e.c - s.c + 1);
      if (
        s.r < 0 ||
        s.c < 0 ||
        e.r < s.r ||
        e.c < s.c ||
        e.r >= 1002 ||
        e.c >= 100 ||
        merged > 200000
      )
        throw Error('合并范围异常或过大');
      for (let r = s.r; r <= e.r; r++)
        for (let c = s.c; c <= e.c; c++) {
          const ref = XLSX.utils.encode_cell({ r, c }),
            cell = ws[ref] as CellObject | undefined;
          if (
            seen.has(ref) ||
            ((r !== s.r || c !== s.c) &&
              (cell?.f || (cell?.v != null && cell.v !== '')))
          )
            throw Error(name + ' ' + ref + ' 合并范围重叠或覆盖数据');
          seen.add(ref);
        }
    }
  }
}

/** 同一份报告同时提供来源候选和独立策略证据。实验草稿及其对象关联不跨线程传递。 */
async function recognize(sheet: Sheet, hidden: boolean) {
  const cells = [...sheet.cells.values()]
    .filter((c) => occupied(c) || c.formula || c.ref.includes(':'))
    .map((c) => ({
      ref: c.ref,
      row: c.box.s.r + 1,
      col: c.box.s.c + 1,
      bottom: c.box.e.r + 1,
      right: c.box.e.c + 1,
      raw: c.raw,
      display: c.display,
      format: c.format,
      type: c.type,
      formula: c.formula,
      hidden: hidden || !!c.hidden,
      style: c.style,
    }));
  const base = { name: sheet.name, date1904: sheet.date1904, cells };
  const cuts: { range: string; score: number; accepted: boolean }[] = [];
  const range = XLSX.utils.encode_range.bind(XLSX.utils);
  const tree = model;
  const fallback = {
    ...base,
    regions: [],
    diagnostics: 'model_unavailable',
    degraded: true,
  };
  if (!tree) return fallback;
  try {
    const judge = (cut: Parameters<typeof decide>[0]) => decide(cut, tree, 0.5);
    const first = splitWithPolicy(
      sheet,
      (cut, area) => {
        const result = judge(cut);
        cuts.push({ range: range(area.box), ...result });
        return result.accepted;
      },
      true,
    );
    const { plan, stats } = new RegionPlanner(sheet, judge).select(
      first,
      cuts.reduce((s, c) => s + (c.accepted ? 1 - c.score : 0), 0),
    );
    const proposed = plan?.areas ?? first;
    const areas =
      !hidden &&
      stats.selected === 'fallback' &&
      !stats.vetoed &&
      !stats.exhausted
        ? proposed.flatMap((area) =>
            classifyRegion(sheet, area).region.kind === 'unknown'
              ? (independentTables(area) ?? [area])
              : [area],
          )
        : proposed;
    const pipeline = createPipeline({
      splitRegions: () => areas,
      classifyRegion:
        !hidden && !stats.vetoed && !stats.exhausted
          ? classifyMixedForm
          : classifyRegion,
    });
    const report = await pipeline.resolvePrepared(pipeline.prepare([sheet]), {
      resolver: semantic,
    });
    const decision = new AdoptionPolicy().decide(sheet, report, stats);
    const accepted = new Map(
      decision.accepted.map((a) => [a.record + '!' + a.origin.valueRef, a.key]),
    );
    const outliers = new Set(
      report.drafts.flatMap((d) =>
        d.issues
          .filter((i) => i.code === 'statistical_outlier')
          .map((i) => i.ref),
      ),
    );
    const regions = report.regions.map((r) => ({
      range: r.range,
      layout: r.axis ?? r.kind,
      header: r.headerLine ?? 1,
      reasons: decision.reviews
        .filter((v) => v.scope === 'region' && v.range === r.range)
        .map((v) => v.reason),
      records: report.records
        .filter((rec) => rec.regionId === r.id)
        .map((rec) => ({
          id: rec.id,
          fields: rec.fields
            .filter((f) => f.status !== 'blank')
            .map((f) => ({
              label: f.label,
              labels: f.labelRefs,
              ref: f.valueRef ?? '',
              candidates: [
                ...new Set([
                  ...(f.valueRef ? [f.valueRef] : []),
                  ...(f.candidates ?? [])
                    .filter((c) => !c.missing)
                    .map((c) => c.id),
                ]),
              ],
              accepted:
                alias(f.label) || alias(f.label.split(' / ').at(-1))
                  ? accepted.get(rec.id + '!' + f.valueRef)
                  : undefined,
              suggestion: f.suggestion,
              reason:
                f.valueRef && outliers.has(f.valueRef)
                  ? 'outlier'
                  : (f.reason ?? f.risk),
            })),
        })),
    }));
    return {
      ...base,
      regions,
      degraded: !semantic,
      diagnostics: JSON.stringify({
        stats,
        initialRanges: proposed.map((a) => range(a.box)),
        semantic: semantic?.decisions.slice(0, 200),
        layouts: report.regions.map((r) => ({
          range: r.range,
          scores: r.scores,
        })),
        cuts,
        first: first.map((a) => range(a.box)),
        selected: areas.map((a) => range(a.box)),
        choices: plan?.choices.map((c) => c.score),
      }),
    };
  } catch {
    return fallback;
  } finally {
    if (semantic) semantic.decisions.length = 0;
  }
}

/** 只读缓存值，绝不计算用户公式。 */
export async function inspect(bytes: Uint8Array) {
  const book = XLSX.read(Buffer.from(bytes), {
    type: 'buffer',
    cellStyles: true,
    cellNF: true,
    sheetStubs: true,
    cellFormula: true,
  });
  check(book);
  await initialize();
  const sheets = [];
  for (const [i, sheet] of readWorkbook(book).entries())
    sheets.push(await recognize(sheet, !!book.Workbook?.Sheets?.[i]?.Hidden));
  return sheets;
}
/** 串行完成一次文件识别或表头匹配，再将该请求的结果回传给服务端。 */
async function respond(request: Uint8Array | { queries: Query[] }) {
  try {
    if ('queries' in request) {
      await initialize();
      const matches = [];
      for (const query of request.queries)
        matches.push(await official?.(query));
      parentPort!.postMessage({ result: matches });
    } else parentPort!.postMessage({ result: await inspect(request) });
  } catch (e) {
    parentPort!.postMessage({
      error: e instanceof Error ? e.message : '识别失败',
    });
  }
}
parentPort?.on(
  'message',
  (request: Uint8Array | { queries: Query[] }) => void respond(request),
);
