/** @file 校验用户确认文件，生成字段映射和表单选格的复用标识。 */

import { createHash } from 'node:crypto';
import { fields } from './fields.ts';
import type { SourceRecord, Region, FormLabel, FieldKey } from './types.ts';

/** mappings 绑定模板中的字段位置，pairs 绑定具体表单中的标签和值候选。 */
export type Feedback = {
  /** 确认文件格式版本。当前解析器只接受版本 1，不能用报告版本代替校验。 */
  version: 1;
  /** 键为模板与字段位置的指纹，值为用户指定的业务键或 exclude。同一表头下的记录共享选择。 */
  mappings: Record<string, FieldKey | 'exclude'>;
  /** 键为当前表单内容与标签位置的指纹，值为候选格引用。工作簿内容变化后需重新匹配。 */
  pairs: Record<string, string>;
};

/** 校验确认文件的版本、指纹及字段集合，候选有效性在当前工作簿上复查。 */
export function parseFeedback(value: unknown): Feedback {
  const v = value as Feedback;
  if (v?.version !== 1) throw Error('不支持的确认文件版本');

  for (const group of [v.mappings, v.pairs]) {
    if (
      !group ||
      typeof group !== 'object' ||
      Array.isArray(group) ||
      Object.entries(group).some(
        ([key, val]) => !/^[a-f0-9]{64}$/.test(key) || typeof val !== 'string',
      )
    )
      throw Error('确认项格式错误');
  }

  // 只接受明确排除或当前业务字段表中存在的键。
  if (
    Object.values(v.mappings).some(
      (v) => v !== 'exclude' && !Object.hasOwn(fields, v),
    )
  )
    throw Error('未知的业务字段');
  return v;
}

const hash = (v: unknown) =>
  createHash('sha256').update(JSON.stringify(v)).digest('hex');

// 模板只记忆字段定义，绑定公寓、Sheet、记录方向及完整表头位置，不保存样本值。
export function templateId(
  record: SourceRecord,
  region: Region,
  scope?: string,
) {
  return hash([
    1,
    scope,
    record.sheet,
    region.axis ?? region.kind,
    record.fields.map((f) => [f.labelRefs, f.label]),
  ]);
}

/** 同一模板的同一字段共用标识，允许一次确认整列或整行。 */
export const mappingId = (template: string, index: number) =>
  hash([template, index]);

// 选格只对同一份表单内容生效，不得跨工作簿套用旧金额。
export const formId = (region: Region, labels: FormLabel[], scope?: string) =>
  hash([
    scope,
    region.id,
    labels.map((x) => [
      x.cell.ref,
      x.cell.display,
      x.candidates.map((c) => [
        c.id,
        c.cell.raw,
        c.cell.display,
        c.cell.formula,
      ]),
    ]),
  ]);

export const pairId = (form: string, ref: string) => hash([form, ref]);
