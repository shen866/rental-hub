/** @file 阶段⑤。将来源标签映射到业务字段，保留排除依据、未决建议和最终匹配方式。 */

import type {
  SourceField,
  SourceRecord,
  Region,
  Resolver,
  Mapping,
  Options,
} from './types.ts';
import {
  alias,
  fields,
  compatible,
  exclusion,
  incompatibleValue,
} from './fields.ts';
import { mappingId, templateId, type Feedback } from './feedback.ts';

/** 一个实例仅解释一个模板的字段位置和用户确认，不持有模型资源。 */
class TemplateMapper {
  /** 由业务范围、工作表、方向和表头生成的模板指纹。 */
  private readonly template: string;
  /** 本轮确认文件中的字段映射表，缺省时只查规则。 */
  private readonly confirmations: Feedback['mappings'] | undefined;

  /** 为当前记录计算一次模板指纹，后续按字段位置生成映射标识。 */
  constructor(record: SourceRecord, region: Region, options: Options) {
    this.template = templateId(record, region, options.apartmentCode);
    this.confirmations = options.feedback?.mappings;
  }

  /** 按原始下标应用用户选择和别名规则。未命中或有冲突时返回 null，并在来源字段上保留原因。 */
  match(f: SourceField, i: number): Mapping | null {
    const id = mappingId(this.template, i);
    f.mappingId = id;
    const confirmed = this.confirmations?.[id];
    const leaf = f.label.split(' / ').at(-1)!;

    // 先以末级标签识别明确排除项，防止把父表头中的用途套到所有子列。
    const reason = exclusion(leaf);
    if (confirmed && !reason) f.confirmedMapping = confirmed;
    if (reason || confirmed === 'exclude') {
      f.exclusion = reason ?? '用户确认排除';
      return null;
    }

    // 按用户确认、完整表头别名、末级别名依次尝试。确认结果仍需通过业务和值检查。
    const key = confirmed ?? alias(f.label) ?? alias(leaf);
    if (!key) return null;
    if (
      !Object.hasOwn(fields, key) ||
      !compatible(key, f.label) ||
      incompatibleValue(key, f)
    ) {
      f.reason = 'business_or_sample_conflict';
      return null;
    }

    return { key, mapping: confirmed ? 'user' : 'alias' };
  }
}

/** 按输入顺序返回业务键。排除和未决位置保留 null，原因记录在来源字段上。 */
export async function mapFields(
  record: SourceRecord,
  resolver: Resolver | undefined,
  region: Region,
  options: Options = {},
): Promise<(Mapping | null)[]> {
  const mapper = new TemplateMapper(record, region, options);
  const mappings = record.fields.map((field, i) => mapper.match(field, i));
  if (!resolver) return mappings;

  const unknown = [];
  // 仅提交已经选到值且未命中规则的标签。ID 沿用原位置，分批后仍可定位相邻表头。
  for (const [i, f] of record.fields.entries()) {
    if (f.status === 'selected' && !mappings[i] && !f.exclusion && !f.reason)
      unknown.push({ id: String(i), label: f.label });
  }

  for (let start = 0; start < unknown.length; start += 32) {
    const inputs = unknown.slice(start, start + 32);
    const extra = await resolver({
      inputs,
      sheet: record.sheet,
      headers: record.fields.map((f) => f.label),
      region: region.axis ?? 'form',
    });

    for (const { id } of inputs) {
      const key = extra[id];
      const f = record.fields[Number(id)];

      // 低置信度建议仅供预览，只有正式返回的业务键才能写入映射结果。
      const suggestion = resolver.suggestions.get(id);
      if (suggestion && !incompatibleValue(suggestion, f))
        f.suggestion = suggestion;
      if (!key || !Object.hasOwn(fields, key) || !compatible(key, f.label))
        continue;
      if (incompatibleValue(key, f)) {
        f.reason = 'business_or_sample_conflict';
        continue;
      }

      mappings[Number(id)] = { key, mapping: resolver.mode };
    }
  }

  return mappings;
}
