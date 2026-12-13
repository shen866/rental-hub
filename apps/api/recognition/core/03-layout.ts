/** @file 阶段③。比较逐行、逐列和表单三种解释，输出区域类型、记录方向及表头位置。 */

import type {
  Sheet,
  Cell,
  Area,
  Axis,
  Region,
  Layout,
  RegionIssue,
} from './types.ts';
import { alias, guard } from './fields.ts';
import { XLSX, occupied } from './01-workbook.ts';
import { labelState, scan } from './04-records.ts';
import { plausible } from './06-validation.ts';

const looksData = (x: Cell) =>
  occupied(x) && !alias(x.display) && !guard(x.display);

/** 在给定方向比较表头候选，返回得分最高且有记录支撑的布局。 */
export function axisHeaders(
  sheet: Sheet,
  box: Area['box'],
  axis: Axis,
): Layout | null {
  const byRow = axis === 'row',
    start = box.s[byRow ? 'r' : 'c'],
    end = box.e[byRow ? 'r' : 'c'];

  const low = box.s[byRow ? 'c' : 'r'],
    high = box.e[byRow ? 'c' : 'r'];

  // track 沿记录方向移动，field 沿表头方向移动，横表和纵表共用同一套检查。
  const at = (track: number, field: number) =>
    byRow ? sheet.lookup(track, field) : sheet.lookup(field, track);
  let best = null;

  for (let h = start; h <= Math.min(start + 4, end - 1); h++) {
    const entries = [];

    for (let f = low; f <= high; f++) {
      const leaf = at(h, f);
      if (
        !occupied(leaf) ||
        leaf.type !== 's' ||
        leaf.box.s[byRow ? 'r' : 'c'] !== h ||
        leaf.box.s[byRow ? 'c' : 'r'] !== f
      )
        continue;

      const prev = h > start ? at(h - 1, f) : null;
      const headSpan = byRow ? 'c' : 'r';

      // 合并父表头提供业务上下文，父、子标签的坐标都要保留以便回查。
      const withParent =
        prev &&
        occupied(prev) &&
        prev.ref !== leaf.ref &&
        prev.box.e[headSpan] > prev.box.s[headSpan];

      const label = withParent
        ? prev.display + ' / ' + leaf.display
        : leaf.display;
      const key = alias(label) ?? alias(leaf.display);
      entries.push({
        f,
        leaf,
        label,
        key,
        labelRefs: withParent ? [prev.ref, leaf.ref] : [leaf.ref],
      });
    }

    // 表头和首条数据都要有房号或租客作为锚点，避免仅凭几个金额标签认定列表。
    const distinct = new Set(entries.filter((x) => x.key).map((x) => x.key))
      .size;
    if (
      distinct < 2 ||
      !entries.some((x) => x.key === 'roomNo' || x.key === 'tenantName')
    )
      continue;
    const next = entries.filter(({ f, key, leaf }) => {
      const c = at(h + 1, f);
      return key && leaf.ref !== c.ref && looksData(c) && plausible(key, c);
    });
    if (
      next.length < 2 ||
      !next.some((x) => x.key === 'roomNo' || x.key === 'tenantName')
    )
      continue;

    // 单记录横表也可能是一张交接卡：两个并排标签的值都在各自下方。
    if (
      !byRow &&
      h + 1 === end &&
      entries.some(({ leaf, key, f }) => {
        const neighbor = at(h + 1, f),
          otherKey = alias(neighbor.display);
        if (!key || !otherKey || key === otherKey || plausible(key, neighbor))
          return false;
        if (Math.max(leaf.box.e.r, neighbor.box.e.r) >= box.e.r) return false;
        const below = at(h, leaf.box.e.r + 1),
          otherBelow = at(h + 1, neighbor.box.e.r + 1);
        return (
          below.ref !== otherBelow.ref &&
          looksData(below) &&
          plausible(key, below) &&
          looksData(otherBelow) &&
          plausible(otherKey, otherBelow)
        );
      })
    )
      continue;

    // 整块统计：每条记录的锚点覆盖、值的类型一致性及重复结构。
    let records = 0,
      anchored = 0,
      valid = 0,
      observed = 0;

    for (let t = h + 1; t <= end; t++) {
      let present = false,
        anchor = false;

      for (const { key, f } of entries) {
        const v = at(t, f);
        if (!occupied(v)) continue;
        present = true;
        if (!key) continue;
        observed++;
        if (!labelState(v) && plausible(key, v)) {
          valid++;
          if (key === 'roomNo' || key === 'tenantName') anchor = true;
        }
      }
      if (present) records++;
      if (anchor) anchored++;
    }

    const styled = next.filter(
      ({ leaf, f }) => leaf.style && leaf.style !== at(h + 1, f).style,
    );
    const score =
      styled.length / next.length +
      distinct * 3 +
      next.length +
      (4 * anchored) / records +
      (4 * valid) / observed +
      Math.min(3, anchored - 1);
    if (!best || score > best.score)
      best = { axis, h, entries, at, end, score };
  }

  return best;
}

// 首条记录成立后，检查后续房号或租客位置是否出现了另一个有取值的标签。
// 仅有空字段或类型异常不足以推翻列表方向。
function checkContinuation(sheet: Sheet, { box, xs }: Area, layout: Layout) {
  const track = layout.axis === 'row' ? 'r' : 'c';
  const field = track === 'r' ? 'c' : 'r';
  const anchors = new Set(
    layout.entries
      .filter(({ key }) => key === 'roomNo' || key === 'tenantName')
      .map((e) => e.f),
  );

  const adjacent = (label: Cell) =>
    scan(sheet, box, label, alias(label.display)).filter(
      (c) => !c.missing && !c.blankBefore && c.typeOK && !c.cell.formula,
    );

  const conflict = xs.some(
    (c) =>
      c.box.s[track] > layout.h + 1 &&
      anchors.has(c.box.s[field]) &&
      labelState(c) &&
      adjacent(c).length > 0,
  );
  if (!conflict) return 'detail';

  // 表单必须能解释整块数据。右、下均合理时保留两格，由配对阶段提示用户。
  const covered = new Set<string>();

  for (const cell of xs) {
    if (!labelState(cell)) continue;
    covered.add(cell.ref);
    for (const option of adjacent(cell)) covered.add(option.id);
  }

  return xs.every((cell) => covered.has(cell.ref)) ? 'form' : 'unknown';
}

/** 比较整块的行、列和表单证据。证据冲突时返回待确认区域。 */
export function classifyRegion(
  sheet: Sheet,
  { box, xs }: Area,
): {
  /** 包含工作表、范围和识别类型的区域报告，未知结构也要返回。 */
  region: Region;
  /** 仅在识别为明细时提供，包含表头和读取方向，供后续展开记录。 */
  layout?: Layout;
  /** 结构不明确时提供的问题列表，缺省时由导入计划补上默认提示。 */
  issues?: RegionIssue[];
} {
  const range = XLSX.utils.encode_range(box);
  const id = sheet.name + '!' + range;
  const scores: NonNullable<Region['scores']> = {};
  const base = { id, sheet: sheet.name, range, scores };
  const unknown = (...codes: string[]) => ({
    region: { ...base, kind: 'unknown' as const },
    issues: codes.map((code) => ({ regionId: id, code })),
  });

  const alternatives = (['row', 'column'] as const)
    .map((axis) => axisHeaders(sheet, box, axis))
    .filter((layout) => layout !== null)
    .sort((a, b) => b.score - a.score);

  for (const layout of alternatives) scores[layout.axis] = layout.score;
  const recognized = xs.filter((c) => alias(c.display));
  const labels = xs.filter((c) => labelState(c));
  const covered = new Set(labels.map((c) => c.ref));
  let right = false,
    down = false,
    paired = 0;

  for (const c of labels) {
    const options = scan(sheet, box, c, alias(c.display)).filter(
      (o) => !o.blankBefore && !o.missing && o.typeOK && !o.cell.formula,
    );
    if (options.length) paired++;
    for (const o of options) {
      covered.add(o.id);
      if (o.direction === 'right') right = true;
      else down = true;
    }
  }
  scores.form =
    (6 * covered.size) / xs.length +
    (4 * paired) / Math.max(1, labels.length) +
    (right && down ? 3 : 0) +
    Math.min(4, recognized.length);

  const [candidate, other] = alternatives;
  if (other && candidate.score - other.score < 1)
    return unknown('ambiguous_axis');
  if (candidate) {
    const track = candidate.axis === 'row' ? 'r' : 'c';
    const headerRefs = new Set(candidate.entries.flatMap((h) => h.labelRefs));
    if (
      xs.some(
        (c) =>
          c.box.e[track] < candidate.h &&
          alias(c.display) &&
          !headerRefs.has(c.ref),
      )
    ) {
      return unknown('uncertain_boundary');
    }

    const kind = checkContinuation(sheet, { box, xs }, candidate);
    if (kind === 'unknown') return unknown('ambiguous_axis');

    // 只有右、下两种取值同时出现，且标签和值都能解释时，才用表单得分挑战列表判断。
    const mixedForm =
      right && down && covered.size === xs.length && paired === labels.length;
    if (
      kind === 'detail' &&
      mixedForm &&
      Math.abs(scores.form - candidate.score) < 1
    )
      return unknown('ambiguous_axis');
    if (kind === 'detail' && !(mixedForm && scores.form > candidate.score)) {
      return {
        region: {
          ...base,
          kind,
          axis: candidate.axis,
          headerLine: candidate.h + 1,
        },
        layout: candidate,
      };
    }
  }
  if (!recognized.length) return unknown('review_region');

  // 重复主键标签可能是若干紧贴的表单，不合并成一条。
  if (recognized.filter((c) => alias(c.display) === 'roomNo').length > 1) {
    return unknown('multiple_form_anchors', 'review_region');
  }

  return { region: { ...base, kind: 'form' } };
}
