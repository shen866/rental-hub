import { BadRequestException } from '@nestjs/common';
import {
  normalizeHeader,
  suggestFields,
  targets,
  fieldLabels,
} from '../parsers/sheet-field-matching';
import type {
  SmartRecordDto,
  SmartRegionDto,
  SourceCellDto,
} from '../dto/smart-review.dto';
import { MAX_IMPORT_ROWS } from '../types/history-row.type';

const cardLabel = (label: string) => {
  const key = normalizeHeader(label.replace(/[:：]$/, ''));
  return key === '押金' || fieldLabels.has(key);
};
const room = targets.find((t) => t.key === 'rooms')!;
export const roomExtras = room.columns.filter(
  (c) => !['apartmentCode', 'roomNo'].includes(c.field),
);

export function planTarget(region: SmartRegionDto) {
  const t = targets.find((x) => x.key === region.target);
  return region.layout === 'combined' && t?.key === 'leases'
    ? { ...t, columns: [...t.columns, ...roomExtras] }
    : t;
}

/** 交叉表仅展开有明确年月、房号和金额来源的格。须逐项核对账期和账单含义。 */
function unpivot(records: SmartRecordDto[]) {
  const output: SmartRecordDto[] = [];
  for (const rec of records) {
    const [id, ...values] = rec.fields;
    if (
      !id ||
      suggestFields('', [id.label], room)[0] !== 'roomNo' ||
      !values.length
    )
      throw new BadRequestException('交叉表首列须为房间号，后续列须为年月');
    for (const value of values) {
      const month =
        /^(\d{4})[年./-](0?[1-9]|1[0-2])月?(?:应收|账单金额)?$/.exec(
          value.label.trim(),
        );
      if (!month || output.length >= MAX_IMPORT_ROWS)
        throw new BadRequestException('请检查交叉表年月、金额含义及展开行数');
      output.push({
        id: rec.id + '!' + value.ref,
        periodHint: month[1] + '-' + month[2].padStart(2, '0') + '-01',
        fields: [
          { ...id, accepted: 'roomNo' },
          { ...value, recommendation: 'amount', recommendedBy: '交叉表' },
        ],
      });
    }
  }
  return output;
}

/** 按首个标签复现的位置分组，仅允许相同标签序列、方向和偏移的登记卡。 */
function repeat(region: SmartRegionDto, cells: SourceCellDto[]) {
  const ordered = [...cells].sort((a, b) => a.row - b.row || a.col - b.col);
  const labels = ordered.filter((c) => cardLabel(c.display));
  const first = labels[0];
  const starts = labels.filter(
    (c) => c.display === first.display && c.col === first.col,
  );
  if (starts.length < 2 || starts.length > MAX_IMPORT_ROWS)
    throw new BadRequestException('未找到重复登记卡');
  const step = starts[1].row - first.row;
  const prototype = labels.filter((c) => c.row < first.row + step);
  const grid = new Map(ordered.map((c) => [c.row + ',' + c.col, c]));
  if (
    prototype.length < 2 ||
    labels.length !== prototype.length * starts.length
  )
    throw new BadRequestException('重复表单标签不一致');
  return starts.map((start, i) => {
    if (start.row !== first.row + step * i)
      throw new BadRequestException('登记卡间距不一致');
    const fields = prototype.map((p) => {
      const label = grid.get(p.row + step * i + ',' + p.col);
      if (
        !label ||
        label.display !== p.display ||
        label.formula ||
        label.hidden
      )
        throw new BadRequestException('登记卡标签位置不一致');
      const candidates = [
        grid.get(label.row + ',' + (label.right + 1)),
        grid.get(label.bottom + 1 + ',' + label.col),
      ].flatMap((c) =>
        c && c.row < start.row + step && !cardLabel(c.display) ? [c.ref] : [],
      );
      return {
        label: label.display,
        labels: [label.ref],
        candidates,
        ref: candidates.length === 1 ? candidates[0] : '',
      };
    });
    return { id: region.range + '!' + start.ref, fields };
  });
}

/** 由人工划区和识别计划共用，复杂布局的输出继续经过逐格来源决策。 */
export function executeLayout(
  region: SmartRegionDto,
  cells: SourceCellDto[],
  records: SmartRecordDto[],
) {
  if (region.layout === 'repeat') return repeat(region, cells);
  if (region.layout === 'unpivot') {
    if (region.target !== 'openingBills')
      throw new BadRequestException('交叉表仅支持期初账单');
    return unpivot(records);
  }
  if (region.layout === 'combined' && region.target !== 'leases')
    throw new BadRequestException('房间与租约合表请选择租约台账');
  return records;
}
