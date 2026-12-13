/** @file 阶段④。按表头展开列表，为表单生成右下候选，解决来源格争用并回读原值。 */

import type {
  Sheet,
  Area,
  Region,
  Cell,
  FieldKey,
  Layout,
  SourceLabel,
  SourceField,
  SourceRecord,
  Candidate,
  CandidateView,
  Block,
  FormLabel,
} from './types.ts';
import { formId, pairId, type Feedback } from './feedback.ts';
import { alias, norm, guard } from './fields.ts';
import { occupied } from './01-workbook.ts';
import { plausible } from './06-validation.ts';

const inBox = (r: number, c: number, b: Area['box']) =>
  r >= b.s.r && r <= b.e.r && c >= b.s.c && c <= b.e.c;

export const labelState = (c: Cell) =>
  alias(c?.display) ||
  guard(c?.display) ||
  /[：:]$/u.test(String(c?.display ?? ''))
    ? 'label'
    : null;

/** 仅沿标签右侧和下方搜索。遇到其他标签或区域边界时停止。 */
export function scan(
  sheet: Sheet,
  box: Area['box'],
  label: Cell,
  key: FieldKey | undefined,
  maxDistance = 3,
  extraLabels?: Set<string>,
) {
  const byRef = new Map<string, Candidate>();
  for (const dir of ['right', 'down'] as const) {
    // 沿合并标签的整条边逐格出发，避免漏掉只与标签一部分对齐的值。
    const cross = dir === 'right' ? 'r' : 'c',
      along = dir === 'right' ? 'c' : 'r';
    for (let line = label.box.s[cross]; line <= label.box.e[cross]; line++) {
      let blankCount = 0;
      for (let d = 1; d <= maxDistance; d++) {
        const pos = label.box.e[along] + d;
        const r = dir === 'right' ? line : pos,
          c = dir === 'right' ? pos : line;
        if (!inBox(r, c, box)) break;
        const v = sheet.lookup(r, c);
        if (
          !inBox(v.box.s.r, v.box.s.c, box) ||
          !inBox(v.box.e.r, v.box.e.c, box)
        )
          break;
        if (labelState(v) || extraLabels?.has(v.ref)) break;
        const missing = !occupied(v) && !v.formula;
        const typeOK = plausible(key, v);
        const score =
          12 - 3 * d - 4 * blankCount + (occupied(v) && typeOK ? 3 : 0);

        // 多条扫描路径可能到达同一合并格。以来源范围去重，保留得分最高的路径。
        const prev = byRef.get(v.ref);
        if (!prev || score > prev.score)
          byRef.set(v.ref, {
            id: v.ref,
            direction: dir,
            distance: d,
            blankBefore: blankCount,
            typeOK,
            missing,
            score,
            cell: v,
          });
        if (missing) blankCount++;
        if (occupied(v) || v.formula) break;
        d = Math.max(d, v.box.e[along] - label.box.e[along]);
      }
    }
  }

  return [...byRef.values()].sort(
    (a, b) => b.score - a.score || a.id.localeCompare(b.id),
  );
}

/** 只采用紧邻且类型匹配的非公式候选，分差不足时保留争议。 */
function rulePick(candidates: Candidate[]):
  | {
      /** 首选候选满足准入和分差要求，可以按其 ID 回读原格。 */
      status: 'selected';
      /** 当前标签候选集中的来源格引用。 */
      id: string;
      /** 成功选格不应同时带有失败原因。 */
      reason?: never;
    }
  | {
      /** 没有安全的自动选择，保留候选供用户复核。 */
      status: 'review';
      /** 区分缺少明确的相邻值和多个候选得分相近。 */
      reason: string;
      /** 弃权时不允许返回候选 ID，以免被当成已选值。 */
      id?: never;
    } {
  const viable = candidates.filter(eligible);
  if (!viable.length)
    return { status: 'review', reason: 'no_clear_adjacent_value' };
  if (viable.length > 1 && viable[0].score - viable[1].score < 3)
    return { status: 'review', reason: 'ambiguous_candidates' };
  return { status: 'selected', id: viable[0].id };
}

function sourceValue(
  label: SourceLabel,
  cell: Cell | null,
  status: SourceField['status'] = 'selected',
  reason?: string | null,
): SourceField {
  return {
    label: label.label,
    labelRefs: label.labelRefs,
    sheet: label.sheet,
    valueRef: cell?.ref ?? null,
    raw: cell?.raw ?? null,
    display: cell?.display ?? null,
    hidden: cell?.hidden,
    cellType: cell?.type ?? null,
    format: cell?.format ?? null,
    formula: cell?.formula ?? null,
    status,
    ...(reason ? { reason } : {}),
  };
}

/** 按原行号或列号建立记录 ID，跳过空记录和锚点位置标明的汇总行。 */
function detail(sheet: Sheet, region: Region, layout: Layout): SourceRecord[] {
  const rows = [];
  for (let r = layout.h + 1; r <= layout.end; r++) {
    const values = layout.entries.map((h) => ({ h, c: layout.at(r, h.f) }));
    if (!values.some(({ c }) => occupied(c) || c.formula)) continue;
    if (
      values.some(
        ({ h, c }) =>
          (h.key === 'roomNo' || h.key === 'tenantName') &&
          /^(合计|总计|小计|备注)/u.test(norm(c.display)),
      )
    )
      continue;

    rows.push({
      id: region.id + ':' + (r + 1),
      regionId: region.id,
      sheet: sheet.name,
      date1904: sheet.date1904,
      fields: values.map(({ h, c }) =>
        sourceValue(
          { ...h, sheet: sheet.name },
          c,
          !occupied(c) && !c.formula ? 'blank' : 'selected',
        ),
      ),
    });
  }

  return rows;
}

/** 预览、自动配对和用户确认共用同一套候选准入条件。 */
function eligible(c: Candidate) {
  return !c.missing && c.typeOK && c.blankBefore === 0 && !c.cell.formula;
}

function redactOption(c: Candidate): CandidateView {
  return {
    id: c.id,
    direction: c.direction,
    distance: c.distance,
    blankBefore: c.blankBefore,
    kind: c.cell.type,
    display: c.cell.display.slice(0, 160),
    missing: c.missing,
    hasFormula: !!c.cell.formula,
    eligible: eligible(c),
  };
}

/** 列表直接展开，表单暂存候选，等待统一解决单元格争用。 */
export function prepareRecords(
  sheet: Sheet,
  region: Region,
  layout: Layout | undefined,
  { xs, box }: Area,
): Block {
  if (region.kind === 'detail') return { rows: detail(sheet, region, layout!) };

  // 按“已知标签、值、疑似标签、值”的顺序识别没有冒号的标签。
  const inferred = new Set<string>();

  for (const cell of xs) {
    if (
      labelState(cell) ||
      cell.type !== 's' ||
      !/^[\p{Script=Han}A-Za-z][^\d]{1,31}$/u.test(cell.display)
    )
      continue;

    for (const [dr, dc] of [
      [0, 1],
      [1, 0],
    ]) {
      const { r, c } = cell.box.s;
      if (
        !inBox(r - 2 * dr, c - 2 * dc, box) ||
        !inBox(cell.box.e.r + dr, cell.box.e.c + dc, box)
      )
        continue;
      const prev = sheet.lookup(r - dr, c - dc);
      const head = sheet.lookup(r - 2 * dr, c - 2 * dc);
      const next = sheet.lookup(cell.box.e.r + dr, cell.box.e.c + dc);
      if (
        labelState(head) &&
        occupied(prev) &&
        !labelState(prev) &&
        occupied(next) &&
        !labelState(next)
      )
        inferred.add(cell.ref);
    }
  }

  const found = xs.filter((x) => labelState(x) || inferred.has(x.ref));
  const byLabel = [];

  for (const cell of found) {
    const key = alias(cell.display);
    const candidates = scan(sheet, box, cell, key, 3, inferred);
    byLabel.push({ cell, key, candidates });
  }

  return { sheet, region: { ...region, box }, byLabel };
}

/** 只处理标签间的候选争用。每张表单独立建图，不参与业务字段映射。 */
class CandidateGraph {
  /** 按标签下标保存可选来源格 ID，排除空白、公式和类型冲突。 */
  private readonly edges: string[][];
  /** 从候选格 ID 反查所有竞争该格的标签下标。 */
  private readonly owners = new Map<string, number[]>();

  /** 对已剔除用户保留格的候选建图，正向边和反向索引用于识别争用组。 */
  constructor(labels: FormLabel[]) {
    this.edges = labels.map(({ candidates }) =>
      candidates.filter(eligible).map((candidate) => candidate.id),
    );

    this.edges.forEach((ids, i) => {
      for (const id of ids) {
        if (!this.owners.has(id)) this.owners.set(id, []);
        this.owners.get(id)!.push(i);
      }
    });
  }

  /** 仅保留所有最大匹配共有的边，无法唯一分配的标签返回 null。 */
  forcedPairs() {
    const { edges, owners } = this;
    const result = new Map<number, string | null>();
    const seen = new Set<number>();

    for (const [i, ids] of edges.entries()) {
      if (seen.has(i) || !ids.some((id) => owners.get(id)!.length > 1))
        continue;

      // 沿共享候选扩展冲突组，互不争用的标签无需参与同一次匹配。
      const part = new Set([i]);
      for (const n of part) {
        seen.add(n);
        for (const id of edges[n])
          for (const other of owners.get(id)!) part.add(other);
      }

      // 超出计算上限时整组留给用户确认。
      for (const n of part) result.set(n, null);
      if (part.size > 32 || [...part].some((n) => edges[n].length > 16))
        continue;

      const best = this.match(part);
      for (const [id, n] of best) {
        if (this.match(part, n, id).size < best.size) result.set(n, id);
      }
    }

    return result;
  }

  /** 合法边等权。依次禁用一条边并重新匹配，检查可配对数量是否下降。 */
  private match(part: Set<number>, skip?: number, blocked?: string) {
    const { edges } = this;
    const used = new Map<string, number>();

    function visit(n: number, visited: Set<string>): boolean {
      for (const id of edges[n]) {
        if ((n === skip && id === blocked) || visited.has(id)) continue;
        visited.add(id);

        // 尝试为原占用者另找可用格，成功后才能把当前格分给新标签。
        const prev = used.get(id);
        if (prev === undefined || visit(prev, visited)) {
          used.set(id, n);
          return true;
        }
      }

      return false;
    }

    for (const n of part) visit(n, new Set());
    return used;
  }
}

function form(
  sheet: Sheet,
  region: Region,
  byLabel: FormLabel[],
  feedback?: Feedback,
  scope?: string,
) {
  const signature = formId(region, byLabel, scope);

  // 先为用户已确认的标签保留来源格，其余标签只能在剩余候选中匹配。
  const reserved = new Set<string>();

  for (const label of byLabel) {
    const choice = feedback?.pairs[pairId(signature, label.cell.ref)];
    if (choice !== undefined) {
      if (reserved.has(choice))
        throw Error('同一来源不能确认给多个标签：' + choice);
      reserved.add(choice);
    }
  }

  const available = byLabel.map((x) => ({
    ...x,
    candidates: x.candidates.filter((c) => !reserved.has(c.id)),
  }));

  const forced = new CandidateGraph(available).forcedPairs();
  const sourceFields = byLabel.map<SourceField>((x, index) => {
    // undefined 表示没有争用，null 表示存在争用但无法唯一决定。
    const choice = forced.get(index);
    const baseline =
      choice === undefined
        ? rulePick(available[index].candidates)
        : choice
          ? { id: choice, reason: undefined }
          : { id: undefined, reason: 'shared_value_cell' };

    const token = pairId(signature, x.cell.ref);
    const confirmed = feedback?.pairs[token];
    const picked = x.candidates.find(
      (c) => c.id === (confirmed ?? baseline.id),
    );
    const valid = picked && eligible(picked);
    if (confirmed !== undefined && !valid)
      throw Error('所选候选不合法：' + x.cell.ref);
    const reason = valid ? null : baseline.reason;
    const out = sourceValue(
      { label: x.cell.display, labelRefs: [x.cell.ref], sheet: sheet.name },
      valid ? sheet.lookup(picked.cell.box.s.r, picked.cell.box.s.c) : null,
      valid ? 'selected' : 'review',
      reason,
    );

    return {
      ...out,
      pairId: token,
      selection: valid
        ? confirmed
          ? 'user'
          : choice
            ? 'global'
            : 'rules'
        : null,
      candidates: x.candidates.map(redactOption),
    };
  });

  const counts = new Map<string | null, number>();
  for (const field of sourceFields)
    if (field.valueRef)
      counts.set(field.valueRef, (counts.get(field.valueRef) ?? 0) + 1);

  for (const field of sourceFields)
    if ((counts.get(field.valueRef) ?? 0) > 1) {
      field.status = 'review';
      field.reason = 'shared_value_cell';
      field.selection = null;
    }

  return {
    rows: [
      {
        id: region.id + ':form',
        regionId: region.id,
        sheet: sheet.name,
        date1904: sheet.date1904,
        fields: sourceFields,
      },
    ],
  };
}

/** 按原始坐标读取已选值，避免将预览中的截断文本写入草稿。 */
export function extractRecords(
  blocks: Block[],
  feedback?: Feedback,
  scope?: string,
) {
  const records = [];
  for (const block of blocks) {
    const rows =
      'rows' in block
        ? structuredClone(block.rows)
        : form(block.sheet, block.region, block.byLabel, feedback, scope).rows;
    records.push(...rows);
  }

  return records;
}
