/** @file 导入领域对象。准备结果可以复用，每轮复核独立维护来源、草稿和关联。 */

import type {
  Block,
  Draft,
  FieldKey,
  Origin,
  Prepared,
  Region,
  RegionIssue,
  Report,
  SourceField,
  SourceRecord,
} from './types.ts';

/** 只有结构明确的区域能拥有记录块。区域级问题在没有记录时也必须保留。 */
export class ImportPlan implements Prepared {
  /** 识别顺序中的全部区域，包括只能交给用户判断的区域。 */
  readonly regions: Region[] = [];
  /** 结构明确的记录块，允许少于区域总数。 */
  readonly blocks: Block[] = [];
  /** 无法安全展开时保留的区域级提示，重验时复制到独立批次。 */
  readonly issues: RegionIssue[] = [];
  /** 已登记的区域标识，用于在展开记录之前发现重复区域。 */
  readonly #ids = new Set<string>();

  /** 登记唯一的区域标识。仅当结构明确时才调用 prepareBlock，未知区域使用 warnings 或默认原因。 */
  add(region: Region, prepareBlock: () => Block, warnings?: RegionIssue[]) {
    if (this.#ids.has(region.id)) throw Error('区域标识重复：' + region.id);
    this.#ids.add(region.id);
    this.regions.push(region);

    if (region.kind === 'unknown') {
      if (warnings?.length) this.issues.push(...warnings);
      else this.issues.push({ regionId: region.id, code: 'review_region' });
      return;
    }

    this.blocks.push(prepareBlock());
  }
}

/** 来源与草稿是同一个复核对象的两面，只有在输出报告时才拆成两个数组。 */
export class ReviewItem {
  /** 当前批次中选格、映射和风险判断所依据的来源记录。 */
  readonly record: SourceRecord;
  /** 与 record.id 绑定的业务草稿，可在批量检查时补充问题和关联。 */
  readonly draft: Draft;

  /** 将来源与草稿绑定。记录标识不同会立即抛错，避免批量检查处理错位数据。 */
  constructor(record: SourceRecord, draft: Draft) {
    this.record = record;
    this.draft = draft;
    this.checkIdentity();
  }

  /** 确认草稿始终指向绑定的来源记录，防止后续策略更改归属。 */
  private checkIdentity() {
    if (this.record.id !== this.draft.sourceRecordId)
      throw Error('草稿与来源记录不一致：' + this.record.id);
  }

  /** 同值异址很常见，必须同时核对工作表、值坐标和标签坐标。 */
  private matches(field: SourceField, origin: Origin) {
    return (
      field.sheet === origin.sheet &&
      field.valueRef === origin.valueRef &&
      field.labelRefs.some((ref) => origin.labelRefs.includes(ref))
    );
  }

  /** 核对当前字段的工作表、值格与标签是否能对应草稿中任一已采用来源。 */
  uses(field: SourceField) {
    return Object.values(this.draft.sources).some((origin) =>
      this.matches(field, origin),
    );
  }

  /** 批量策略可以补充问题和关联，不能留下失去来源的值或借用其他记录的格子。 */
  verify() {
    this.checkIdentity();
    const { fields, sources } = this.draft;
    const keys = new Set([...Object.keys(fields), ...Object.keys(sources)]);
    for (const name of keys) {
      const key = name as FieldKey;
      const origin = sources[key];
      if (
        !Object.hasOwn(fields, key) ||
        !origin ||
        origin.sheet !== this.record.sheet ||
        !this.record.fields.some(
          (f) => f.status === 'selected' && this.matches(f, origin),
        )
      )
        throw Error('草稿字段缺少对应来源：' + this.record.id + '/' + key);
    }
  }
}

/** 每轮复核独立保存区域、问题与一一对应的来源和草稿。 */
export class ReviewBatch {
  /** 按区域标识查询本轮的区域副本，隔离不同重验的修改。 */
  private readonly regions: Map<string, Region>;
  /** 从准备结果复制的结构问题，不混入单条草稿的字段问题。 */
  private readonly issues: RegionIssue[];
  /** 按来源记录 ID 唯一保存复核对象，迭代顺序与加入顺序相同。 */
  private readonly items = new Map<string, ReviewItem>();

  /** 复制本次重验所需的区域及问题，记录和草稿在后续逐条加入。 */
  constructor(plan: Prepared) {
    // 重验结果允许用户修改，不能让一次预览的修改污染下一轮。
    this.regions = new Map(
      structuredClone(plan.regions).map((region) => [region.id, region]),
    );
    this.issues = structuredClone(plan.issues);
  }

  /** 按记录的区域标识取回结构，区域缺失、未判定或工作表不同均会抛错。 */
  regionFor(record: SourceRecord) {
    const region = this.regions.get(record.regionId);
    if (!region || region.kind === 'unknown' || region.sheet !== record.sheet)
      throw Error('记录缺少可用的所属区域：' + record.id);
    return region;
  }

  /** 向批次加入同一条记录的来源与草稿。重复记录或身份不符时拒绝加入。 */
  add(record: SourceRecord, draft: Draft) {
    this.regionFor(record);
    if (this.items.has(record.id)) throw Error('来源记录重复：' + record.id);
    this.items.set(record.id, new ReviewItem(record, draft));
  }

  /** 按加入顺序遍历成对的来源与草稿，供跨记录校验、关联和预览共同使用。 */
  [Symbol.iterator]() {
    return this.items.values();
  }

  /** 检查替换策略的最终结果，禁止跨记录借用坐标或只写值不写来源。 */
  report(mode: string): Report {
    const records = [];
    const drafts = [];
    for (const item of this) {
      item.verify();
      records.push(item.record);
      drafts.push(item.draft);
    }

    return {
      version: 1,
      mode,
      writeEnabled: false,
      regions: [...this.regions.values()],
      records,
      drafts,
      issues: this.issues,
    };
  }
}
