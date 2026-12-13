/** @file 定义导入用例及依赖契约。具体规则、模型和文件格式由装配入口提供。 */

import { ImportPlan, ReviewBatch } from './domain.ts';
import type {
  Area,
  Block,
  Draft,
  Layout,
  Mapping,
  Options,
  Prepared,
  Region,
  RegionIssue,
  Resolver,
  Sheet,
  SourceRecord,
} from './types.ts';

/** 结构分析只依赖工作表内容，不接触用户确认、房源目录或模型。 */
export interface StructureAnalysis {
  /** 按工作表分出候选区域，返回顺序决定报告中的区域顺序。空表应返回空数组。 */
  splitRegions(sheet: Sheet): Area[];
  /**
   * 解释一个区域的类型与方向。无法安全展开时返回 unknown 以及可供复核的原因。
   * @param sheet 区域所属的工作表，供检查表头和候选位置。
   * @param area 切区所得的边界及成员单元格。
   * @returns 区域报告、明细读取方案或结构问题。区域标识必须在工作簿内唯一。
   */
  classifyRegion(
    sheet: Sheet,
    area: Area,
  ): {
    /** 包含工作表、范围和识别类型的区域报告，未知结构也要返回。 */
    region: Region;
    /** 仅在识别为明细时提供，包含表头和读取方向，供后续展开记录。 */
    layout?: Layout;
    /** 结构不明确时提供的问题列表，缺省时由导入计划补上默认提示。 */
    issues?: RegionIssue[];
  };
  /** 结构明确后才调用。明细依 layout 展开，表单根据 area 生成候选，暂不应用用户确认。 */
  prepareRecords(
    sheet: Sheet,
    region: Region,
    layout: Layout | undefined,
    area: Area,
  ): Block;
}

/** 单条记录先选格、映射、校验，再按公寓目录匹配对象。 */
export interface RecordProcessing {
  /**
   * 从准备结果创建本轮独立的来源记录，不得把本轮状态写回可复用的明细模板。
   * @param blocks 只包含已判定的明细和表单区域。
   * @param feedback 可选的用户确认，表单选格必须仍是当前合法候选。
   * @param scope 公寓编码，用于限定表单指纹的复用范围。
   * @returns 按区域及记录顺序排列的来源记录，每条记录应有唯一标识。
   */
  extractRecords(
    blocks: Block[],
    feedback?: Options['feedback'],
    scope?: string,
  ): SourceRecord[];
  /**
   * 按原始字段顺序决定业务映射，并在来源字段上标注排除理由或复核建议。
   * @param record 当前来源记录，字段下标也是语义解析请求的 ID 来源。
   * @param resolver 可选的语义解析器，缺省时默认实现仅执行规则。
   * @param region 所属区域，提供模板方向和表单上下文。
   * @param options 本轮的用户确认、公寓等业务上下文。
   * @returns 与 record.fields 等长的数组，未决和已排除位置保留 null。
   */
  mapFields(
    record: SourceRecord,
    resolver: Resolver | undefined,
    region: Region,
    options: Options,
  ): Promise<(Mapping | null)[]>;
  /** 把按下标对齐的映射和值转换为一条草稿。每个已填键都应保留来源，校验问题写入草稿。 */
  validateRecord(record: SourceRecord, mappings: (Mapping | null)[]): Draft;
  /** 依据本轮房源目录就地更新草稿的房间 ID 或匹配问题。没有目录时跳过匹配。 */
  matchRoom(draft: Draft, options: Options): void;
}

/** 批量检查只接触已绑定来源的复核对象。 */
export interface BatchReview {
  /** 跨记录检查同一区域同一金额字段的异常值，向相关草稿追加提示并保留原值。 */
  flagOutliers(batch: ReviewBatch): void;
  /** 等待全部合同和账单草稿就绪后再建立关联。无法唯一匹配时记录原因，避免依赖输入先后顺序。 */
  linkBills(batch: ReviewBatch): void;
  /** 就地标注来源字段的复核风险。报告由批次随后统一校验并生成，此处无需渲染 HTML。 */
  buildPreview(batch: ReviewBatch): void;
}

/** 由提取用例创建并负责关闭的解析器。与外部传入的 Resolver 相比，还提供决策记录和释放方法。 */
export interface ModelSession extends Resolver {
  /** 本次会话累计的诊断信息。具体结构由模型实现定义，默认提取时附在报告的 decisions 中。 */
  decisions: readonly unknown[];
  /** 异步释放会话占用的推理资源。调用方应在成功和异常路径上都等待释放完成。 */
  dispose(): Promise<unknown>;
}

/** 导入用例的依赖集合。组装时提供各组策略，应用层无需知道文件路径或模型实现。 */
export interface ImportServices {
  /** 负责从工作表到可复用候选块的结构分析策略。 */
  structure: StructureAnalysis;
  /** 负责从候选块得到来源记录，逐条映射、校验并匹配房间。 */
  records: RecordProcessing;
  /** 整批记录就绪后依次执行的异常检测、业务关联和预览标注策略。 */
  review: BatchReview;
  /** 校验外部确认文件并返回本轮使用的确认对象。版本、键名或值不合法时抛错。 */
  parseFeedback(value: unknown): NonNullable<Options['feedback']>;
  /** 可选的异步会话工厂。仅 extract 未收到外部解析器时调用，每次调用应返回独立会话。 */
  openModel?: () => Promise<ModelSession>;
}

/** 用例只组织对象协作。准备一次后，可针对不同确认文件反复重验。 */
export class ImportService {
  /** 实例独立持有的结构、记录、复核策略以及可选模型工厂。 */
  private readonly services: ImportServices;

  /** 绑定本实例使用的服务集合，模型延迟到提取时创建。 */
  constructor(services: ImportServices) {
    this.services = services;
  }

  /** 按工作表顺序建立可复用的导入计划。未知区域仅记录问题，不生成记录块。 */
  prepare(sheets: Sheet[]): ImportPlan {
    const { structure } = this.services;
    const plan = new ImportPlan();
    for (const sheet of sheets) {
      for (const area of structure.splitRegions(sheet)) {
        const { region, layout, issues } = structure.classifyRegion(
          sheet,
          area,
        );
        plan.add(
          region,
          () => structure.prepareRecords(sheet, region, layout, area),
          issues,
        );
      }
    }
    return plan;
  }

  /** 基于已有区域和候选重新生成报告。本轮可更换用户确认和外部解析器，不自动加载模型。 */
  async resolvePrepared(plan: Prepared, options: Options = {}) {
    const { records, review } = this.services;
    const { resolver, apartmentCode } = options;
    const feedback =
      options.feedback && this.services.parseFeedback(options.feedback);
    const batch = new ReviewBatch(plan);
    const context = feedback ? { ...options, feedback } : options;

    for (const record of records.extractRecords(
      plan.blocks,
      feedback,
      apartmentCode,
    )) {
      const region = batch.regionFor(record);
      const mappings = await records.mapFields(
        record,
        resolver,
        region,
        context,
      );
      const draft = records.validateRecord(record, mappings);
      records.matchRoom(draft, context);
      batch.add(record, draft);
    }

    // 跨记录判断必须等待整批完成，账单可能出现在合同之前。
    review.flagOutliers(batch);
    review.linkBills(batch);
    review.buildPreview(batch);
    return batch.report(resolver?.mode ?? 'rules');
  }

  /** 只关闭当前用例创建的模型。外部传入的会话由其所有者管理。 */
  async extract(sheets: Sheet[], options: Options = {}) {
    const plan = this.prepare(sheets);
    const { openModel } = this.services;
    if (options.resolver || !openModel)
      return this.resolvePrepared(plan, options);

    const resolver = await openModel();
    try {
      const report = await this.resolvePrepared(plan, { ...options, resolver });
      return { ...report, decisions: resolver.decisions };
    } finally {
      await resolver.dispose();
    }
  }
}
