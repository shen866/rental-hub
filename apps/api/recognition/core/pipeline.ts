/** @file 组合默认算法、本地模型、文件读取与 HTML 输出，对外提供原有调用入口。 */

import { ImportService } from './application.ts';
import type {
  StructureAnalysis,
  RecordProcessing,
  BatchReview,
  ModelSession,
} from './application.ts';
import type { Options, Report, Sheet } from './types.ts';
import { readFile, readWorkbook } from './01-workbook.ts';
import { splitRegions } from './02-regions.ts';
import { classifyRegion } from './03-layout.ts';
import { prepareRecords, extractRecords } from './04-records.ts';
import { mapFields } from './05-mapping.ts';
import { validateRecord, flagOutliers } from './06-validation.ts';
import { matchRoom, linkBills } from './07-associations.ts';
import { buildPreview, html as renderHtml } from './08-preview.ts';
import { parseFeedback } from './feedback.ts';
import { createBge } from './bge.ts';

export { readWorkbook };

/** 单阶段实验沿用扁平参数，应用层只依赖按职责划分的接口。 */
export interface Stages
  extends StructureAnalysis, RecordProcessing, BatchReview {
  /** 按工作簿顺序读取文件中的工作表，保留合并格、原值和显示格式。读取失败时抛错。 */
  readFile(file: string): Sheet[];
  /** 把已经校验的报告渲染成离线 HTML 字符串。写入文件由调用方负责。 */
  html(report: Report): string;
}

/** 在这里选择本机实现。传入自定义映射算法时由该算法自行管理模型。 */
export class ImportPipeline extends ImportService {
  /** 从文件路径读取有序工作表的实例级实现，可替换为测试读取器。 */
  private readonly read: Stages['readFile'];
  /** 当前实例使用的预览渲染器，允许单独替换展示方式。 */
  readonly html: Stages['html'];

  /**
   * 装配默认处理策略与调用方的覆盖项。
   * @param overrides 仅替换本实例指定的方法，其余阶段沿用默认实现。
   * @param openModel 默认映射器需要的模型工厂。自定义 mapFields 时不会自动调用。
   */
  constructor(
    overrides: Partial<Stages> = {},
    openModel: () => Promise<ModelSession> = createBge,
  ) {
    super({
      structure: {
        splitRegions: overrides.splitRegions ?? splitRegions,
        classifyRegion: overrides.classifyRegion ?? classifyRegion,
        prepareRecords: overrides.prepareRecords ?? prepareRecords,
      },
      records: {
        extractRecords: overrides.extractRecords ?? extractRecords,
        mapFields: overrides.mapFields ?? mapFields,
        validateRecord: overrides.validateRecord ?? validateRecord,
        matchRoom: overrides.matchRoom ?? matchRoom,
      },
      review: {
        flagOutliers: overrides.flagOutliers ?? flagOutliers,
        linkBills: overrides.linkBills ?? linkBills,
        buildPreview: overrides.buildPreview ?? buildPreview,
      },
      parseFeedback,
      openModel: overrides.mapFields ? undefined : openModel,
    });

    this.read = overrides.readFile ?? readFile;
    this.html = overrides.html ?? renderHtml;
  }

  /** 通过本实例的读取器载入工作簿，再应用本轮选项，返回可复核的报告。 */
  extractFile(file: string, options?: Options) {
    return this.extract(this.read(file), options);
  }
}

/** 对外保留可独立解构调用的函数接口。 */
export function createPipeline(overrides: Partial<Stages> = {}) {
  const pipeline = new ImportPipeline(overrides);
  return {
    prepare: pipeline.prepare.bind(pipeline),
    resolvePrepared: pipeline.resolvePrepared.bind(pipeline),
    extract: pipeline.extract.bind(pipeline),
    extractFile: pipeline.extractFile.bind(pipeline),
    html: pipeline.html,
  };
}

export const { prepare, resolvePrepared, extract, extractFile, html } =
  createPipeline();
