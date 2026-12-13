/** @file 运行演示或完整验收，校验冻结文件并保存草稿、复核页和评分。 */

import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { ImportPipeline } from '../core/pipeline.ts';
import XLSX from 'xlsx';
import { settings as bgeSettings } from '../core/bge.ts';
import { pathToFileURL } from 'node:url';
import type { WorkBook } from 'xlsx';
import type { Report } from '../core/types.ts';
import { acceptanceBook } from '../data/workbooks.ts';
import { fixtureBook, gold } from '../data/cases.ts';
import { evaluate, assess } from './score.ts';

/** 评测器对被测实现的最小要求。真实值和标注只交给评分器，不能作为提取输入。 */
interface ImportTarget {
  /** 读取已落盘的合成工作簿，返回包含区域、来源、草稿和问题的报告。失败时拒绝 Promise。 */
  extractFile(path: string): Promise<Report>;
  /** 渲染同一轮提取的报告，返回离线预览文本，避免为生成预览重复提取。 */
  html(report: Report): string;
}

/** 在验收前后核验同一份清单，防止运行期间替换规则、样本或模型。 */
async function verify(manifest: string) {
  const hashes: Record<string, string> = {};
  for (const line of manifest.trim().split('\n')) {
    const [expected, file] = line.split('  ');
    const digest = createHash('sha256')
      .update(await readFile(file))
      .digest('hex');
    if (digest !== expected) throw Error('冻结文件变更：' + file);
    hashes[file] = digest;
  }

  return hashes;
}

/** 输入和预览输出共享同一运行目录，评分器无需知道文件路径。 */
class RunDirectory {
  /** 本次运行独享的目录，工作簿、报告、预览和评分按固定文件名写入。 */
  readonly path: string;

  /** 接收已由运行器创建的输出目录。 */
  constructor(path: string) {
    this.path = path;
  }

  /** 按给定文件名主体保存缩进后的 JSON，调用方无需附加扩展名。 */
  save(name: string, value: unknown) {
    return writeFile(
      this.path + '/' + name + '.json',
      JSON.stringify(value, null, 2) + '\n',
    );
  }

  /** 将合成工作簿写成 XLSX，返回被测入口实际读取的文件路径。 */
  async writeInput(book: WorkBook) {
    const path = this.path + '/synthetic.xlsx';
    await writeFile(
      path,
      XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
    );
    return path;
  }

  /** 并行保存同一报告的 JSON 和 HTML 表示，任一写入失败则向上抛错。 */
  async writePreview(report: Report, html: string) {
    await Promise.all([
      this.save('draft', report),
      writeFile(this.path + '/review.html', html),
    ]);
  }
}

/** 运行器只依赖提取和渲染接口，实验选择自己的数据、评分方法和验收条件。 */
export class ExperimentRunner {
  /** 当前被测实现，仅要求能从文件提取并将报告渲染为 HTML。 */
  private readonly pipeline: ImportTarget;
  /** 随完整验收结果保存的实验配置，应与本轮被测实现对应。 */
  private readonly settings: object;

  /** 注入被测提取器及与之对应的配置快照，完整验收时随指标一并保存。 */
  constructor(pipeline: ImportTarget, settings: object) {
    this.settings = settings;
    this.pipeline = pipeline;
  }

  /** 先写出合成工作簿，再从文件入口提取并保存同一轮报告与预览。 */
  private async extract(book: WorkBook, output: RunDirectory) {
    const report = await this.pipeline.extractFile(
      await output.writeInput(book),
    );
    await output.writePreview(report, this.pipeline.html(report));
    return report;
  }

  /** 为每次实验创建唯一输出目录，前缀用于区分演示和完整验收。 */
  private async directory(prefix: string) {
    await mkdir('data/out', { recursive: true });
    return new RunDirectory(await mkdtemp('data/out/' + prefix));
  }

  /** 执行演示用例，返回输出目录、区域类型、记录数以及值和坐标命中数。 */
  async demo() {
    const output = await this.directory('run-');
    const report = await this.extract(fixtureBook(), output);
    const metrics = evaluate(report, gold);
    await output.save('metrics', metrics);
    return {
      dir: output.path,
      regions: report.regions.map((r) => r.kind),
      records: report.records.length,
      ...metrics,
    };
  }

  /** 校验冻结清单并运行完整验收，返回摘要和失败原因。冻结内容不符时直接中止。 */
  async acceptance() {
    // 在创建工作簿前和评分后核对同一清单，避免混用两版实现。
    const manifest = await readFile(
      new URL('./frozen.sha256', import.meta.url),
      'utf8',
    );
    const hashes = await verify(manifest);
    const { book, templates, targets, truth } = acceptanceBook();
    const output = await this.directory('acceptance-');
    const report = await this.extract(book, output);
    const result = assess(report, truth, book.SheetNames.length);
    await verify(manifest);
    await Promise.all([
      output.save('metrics', { ...result, settings: this.settings, hashes }),
      output.save('truth', { templates, targets }),
    ]);
    return {
      dir: output.path,
      summary: result.summary,
      failures: result.failures,
    };
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  const demo = args[0] === '--demo';
  if (args.length > Number(demo))
    throw Error('请使用 npm run eval 或 npm run demo');

  const runner = new ExperimentRunner(new ImportPipeline(), bgeSettings);
  const result = demo ? await runner.demo() : await runner.acceptance();
  console.log(JSON.stringify(result, null, 2));
  if (result.failures.length) process.exitCode = 1;
}
