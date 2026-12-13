/** @file 用本地 BGE INT8 对未识别的标签排序，记录候选得分和最终取舍。 */

import type { Axis, FieldKey, Choices, MapInput } from './types.ts';

import { fileURLToPath } from 'node:url';
import { fields, compatible, norm } from './fields.ts';

/** 一个候选业务键的相似度分解。分数用于同一标签下的排序，不代表填写正确的概率。 */
interface Ranking {
  /** 参与本次比较的业务字段键，已通过标签用途的初步筛选。 */
  key: FieldKey;
  /** 别名相似度与上下文相似度的加权和，用于最低分和领先幅度判断。 */
  score: number;
  /** 标签与该字段所有别名计算出的最高余弦相似度。省略时未提供这一分项。 */
  similarity?: number;
  /** 包含区域类型和相邻标签的查询与业务定义之间的余弦相似度。 */
  semantic?: number;
}

/** 一个待映射标签的模型决策明细。只记录实际交给模型处理的标签，供验收时解释接受或弃权。 */
interface Decision {
  /** 提供业务场景的工作表原名，例如签约表或收款表。 */
  sheet: string;
  /** 本次查询的来源标签，含可能存在的多级表头文本。 */
  label: string;
  /** 标签所在的表单或明细记录方向，参与上下文向量编码。 */
  region: Axis | 'form';
  /** 按完整表头序列取得的前后相邻标签，边界处缺少的邻居会被省略。 */
  neighbors: string[];
  /** 到账类标签同时得到工作表名或相邻字段支持时为真，仅比较实收字段并使用对应阈值。 */
  receipt: boolean;
  /** 明确表示租金的标签为真，排序时排除押金候选。混合含义的标签不启用此限制。 */
  rentOnly: boolean;
  /** 本次判断实际使用的最低分，达到该分数还需满足领先幅度及业务约束。 */
  minimum: number;
  /** 按综合分降序保存的前三个候选，无可用候选时为空数组。 */
  ranked: Ranking[];
  /** accepted 表示接受。其他原因包括分数过低、分差过小、上下文冲突或业务口径冲突。 */
  reason: string;
  /** 交给映射阶段的业务键。null 或 undefined 表示没有自动选择，仍可能另有复核建议。 */
  selected: string | null | undefined;
}

/** 本机推理和评分配置。模型版本、精度、线程数与业务阈值随验收结果一同记录。 */
export const settings = {
  model: 'Xenova/bge-small-zh-v1.5',
  revision: '75c43b069aac4d136ba6bc1122f995fedcfd2781',
  dtype: 'int8',
  device: 'cpu',
  threads: 2,
  contextual: {
    aliasWeight: 0.85,
    minimum: 0.74,
    margin: 0.03,
    receiptMinimum: 0.65,
  },
} as const;

/** 检查工作表用途、同表头已占用的字段和水电类别是否冲突。 */
function contextAllows(
  key: FieldKey,
  label: string,
  sheet: string,
  headers: string[],
) {
  const text = norm(label);
  if (
    /房东|业主|出租方|余额|剩余|欠款|欠缴|应退|退款|退还|到期|结束|本期|本次抄表|当前读数/.test(
      text,
    )
  )
    return false;
  if (/房东|业主/.test(sheet)) return false;
  if (
    /账单|月结|收款/.test(sheet) &&
    ['rentAmount', 'depositAmount', 'startDate'].includes(key)
  )
    return false;
  if (
    /合同|租约/.test(sheet) &&
    ['receivedAmount', 'receivableAmount'].includes(key)
  )
    return false;
  if (
    headers.some(
      (h) =>
        h !== label && fields[key].aliases.some((a) => norm(a) === norm(h)),
    )
  )
    return false;
  if (
    (/水/.test(text) && key === 'powerBaseline') ||
    (/电/.test(text) && key === 'waterBaseline')
  )
    return false;
  return true;
}

/** 复查业务口径，阻止把汇总、其他期间或其他主体的值填入相似字段。 */
function businessConflict(key: FieldKey, label: string) {
  const text = norm(label);
  if (
    /合计|小计|总计|累计|汇总|差额|滞纳|违约|待退|已退|抵扣|欠收|未收|未到账|未入账|预收|应付|实付|出租人|联系人|经办人/.test(
      text,
    )
  )
    return true;
  if (key.endsWith('Baseline')) {
    const meter = key === 'waterBaseline' ? '水' : '电';
    return (
      !text.includes(meter) ||
      !/上期|上次|上月|期初|初始|起始|前次/.test(text) ||
      /本月|当月|当前|本次|用量|费用|单价/.test(text)
    );
  }
  if (key === 'rentAmount')
    return /到账|入账|已收|收款|应缴|应交|实缴|收取/.test(text);
  if (key === 'depositAmount') return /退|结余|可用|扣除|实缴/.test(text);
  if (key === 'startDate') return !/开始|起租|起始|生效/.test(text);
  if (key === 'tenantName') return !/承租|租客|租户|住户/.test(text);
  if (key === 'receivedAmount' || key === 'receivableAmount') {
    if (/押金|保证金|水费|电费/.test(text)) return true;
    if (key === 'receivedAmount')
      return !/实收|已收|到账|入账|实际收款/.test(text);
    return !/应收/.test(text);
  }

  return key === 'roomNo' && !/房|室/.test(text);
}

// 向量已归一化，点积即余弦相似度。
const dot = (a: Float32Array, b: Float32Array) =>
  a.reduce((sum, x, i) => sum + x * b[i], 0);

/** 将一段文本异步编码为归一化浮点向量。当前 BGE 实现使用 512 维 CLS 向量。 */
type Embed = (text: string) => Promise<Float32Array>;
/** 单个业务字段的索引项。别名逐个编码，字段定义单独编码，便于两类相似度分别计分。 */
type Entry = {
  /** 与索引项唯一对应的业务字段键。 */
  key: FieldKey;
  /** 每个字段别名对应一个归一化向量，查询时取相似度最高的一项。 */
  vectors: Float32Array[];
  /** 首选别名与业务定义联合编码的向量，用于衡量上下文相似度。 */
  definition: Float32Array;
};

/** 索引和查询缓存仅属于本次模型会话。排序只计算相似度，不决定是否自动填入。 */
class FieldIndex {
  /** 本次会话预计算的业务键、别名向量和定义向量。 */
  private readonly entries: Entry[] = [];
  /** 按查询文本缓存归一化向量，跨记录复用相同标签和上下文。 */
  private readonly cache = new Map<string, Float32Array>();
  /** 本次会话绑定的编码函数，负责提供相同维度的向量。 */
  private readonly embed: Embed;

  /** 只保存编码器，由 build 完成索引初始化后再提供查询。 */
  private constructor(embed: Embed) {
    this.embed = embed;
  }

  /** 依次编码字段别名和定义，全部完成后返回可查询的索引。 */
  static async build(embed: Embed) {
    const index = new FieldIndex(embed);
    for (const [key, field] of Object.entries(fields)) {
      const vectors = [];
      for (const alias of field.aliases) vectors.push(await embed(alias));
      const definition = await embed(
        field.aliases[0] + '：' + field.definition,
      );
      index.entries.push({ key: key as FieldKey, vectors, definition });
    }

    return index;
  }

  /** 按完整文本查询会话缓存，未命中时编码并保存结果。 */
  private async vector(text: string) {
    const cached = this.cache.get(text);
    if (cached) return cached;

    const vector = await this.embed(text);
    // 限制常驻服务保留的查询向量，淘汰不影响排序与阈值。
    if (this.cache.size >= 2048) this.cache.clear();
    this.cache.set(text, vector);
    return vector;
  }

  /** 用 label 比较别名，用 query 比较定义。仅对 allow 允许的业务键计分，按综合分降序返回。 */
  async rank(label: string, query: string, allow: (key: FieldKey) => boolean) {
    const vector = await this.vector(label);
    const context = await this.vector(query);
    const { aliasWeight } = settings.contextual;

    // 别名取最高相似度，字段定义与带布局和邻居的查询向量比较。
    return this.entries
      .filter(({ key }) => allow(key))
      .map(({ key, vectors, definition }) => {
        const similarity = Math.max(...vectors.map((v) => dot(v, vector)));
        const semantic = dot(definition, context);
        const score = aliasWeight * similarity + (1 - aliasWeight) * semantic;
        return { key, score, similarity, semantic };
      })
      .sort((a, b) => b.score - a.score);
  }
}

/** 分数不足时仍可展示建议，违反业务约束的字段连建议也不展示。 */
function decide(
  ranked: Ranking[],
  minimum: number,
  label: string,
  payload: MapInput,
) {
  const [first, second] = ranked;
  const contextOK =
    first && contextAllows(first.key, label, payload.sheet, payload.headers);
  const allowed = contextOK && !businessConflict(first.key, label);

  let reason = 'accepted';
  if (!first || first.score < minimum) reason = 'low_similarity';
  else if (second && first.score - second.score < settings.contextual.margin)
    reason = 'close_scores';
  else if (!contextOK) reason = 'context_conflict';
  else if (!allowed) reason = 'business_conflict';

  const selected = reason === 'accepted' ? first.key : null;
  const suggestion = allowed && !selected ? first.key : undefined;
  return { reason, selected, suggestion };
}

/** 初始化本机 INT8 向量索引。调用方结束使用后必须调用 dispose。 */
export async function createBge() {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false;
  env.localModelPath = fileURLToPath(
    new URL('../train/05-mapping/', import.meta.url),
  );
  const extractor = await pipeline('feature-extraction', 'bge', {
    device: settings.device,
    dtype: settings.dtype,
    local_files_only: true,
    session_options: {
      intraOpNumThreads: settings.threads,
      interOpNumThreads: 1,
    },
  });

  async function embed(text: string) {
    const output = await extractor(text, { pooling: 'cls', normalize: true });
    if (output.data.length !== 512) throw Error('BGE 向量维度错误');
    return output.data as Float32Array;
  }

  // 建索引失败时调用方尚未取得映射器，必须在此处释放已加载的模型。
  try {
    const index = await FieldIndex.build(embed);
    return Object.assign(
      createResolver(index, () => extractor.dispose()),
      { embed },
    );
  } catch (error) {
    await extractor.dispose();
    throw error;
  }
}

/** 将单次查询的结果适配到阶段⑤的批量接口，保留本次会话的决策明细。 */
function createResolver(index: FieldIndex, dispose: () => Promise<unknown>) {
  const decisions: Decision[] = [];
  const suggestions = new Map<string, FieldKey>();

  async function resolver(payload: MapInput) {
    suggestions.clear();
    const result: Choices = {};

    for (const { id, label } of payload.inputs) {
      // 按原始表头位置取邻居，避免把筛选后的待识别字段误当成相邻列。
      const pos = Number(id);
      const neighbors = [
        payload.headers[pos - 1],
        payload.headers[pos + 1],
      ].filter(Boolean);
      const kind = { form: '表单', row: '逐行明细', column: '逐列明细' }[
        payload.region
      ];
      const query = label + '，' + kind + '，相邻字段：' + neighbors.join('、');

      // 只有表名或邻近字段也指向收款场景时，才将到账类标签限定为实收。
      const receipt =
        /^(已入账|已收|实际到账|已到账)(金额|款项)?$/.test(norm(label)) &&
        (/账单|收款|月结/.test(payload.sheet) ||
          neighbors.some((h) => /应收|实收/.test(h)));

      // 明确的租金名称不与押金竞争。混合词（如房租押金）保留原候选。
      const rentOnly = /^(房屋|每月|约定|合同)?(月租金?|房租|租金)$/.test(
        norm(label),
      );
      const ranked = await index.rank(label, query, (key) => {
        if (!compatible(key, label)) return false;
        if (receipt) return key === 'receivedAmount';
        return !rentOnly || key !== 'depositAmount';
      });

      const weights = settings.contextual;
      const minimum = receipt ? weights.receiptMinimum : weights.minimum;
      const { reason, selected, suggestion } = decide(
        ranked,
        minimum,
        label,
        payload,
      );
      if (suggestion) suggestions.set(id, suggestion);
      result[id] = selected;
      decisions.push({
        sheet: payload.sheet,
        label,
        region: payload.region,
        neighbors,
        receipt,
        rentOnly,
        minimum,
        ranked: ranked.slice(0, 3),
        reason,
        selected,
      });
    }

    return result;
  }

  resolver.suggestions = suggestions;
  resolver.mode = 'bge_context';
  resolver.decisions = decisions;
  resolver.dispose = dispose;
  return resolver;
}
