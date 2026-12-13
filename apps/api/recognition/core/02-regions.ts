/** @file 阶段②。按空间连通性、空白带和内部表头划分区域，保留能够沿用原表头的续表。 */

import type { Cell, Sheet, Layout, Area, FieldKey } from './types.ts';
import { alias } from './fields.ts';
import { XLSX, MAX_AREA, occupied } from './01-workbook.ts';
import { axisHeaders } from './03-layout.ts';
import { labelState, scan } from './04-records.ts';
import { plausible } from './06-validation.ts';

const range = XLSX.utils.encode_range.bind(XLSX.utils);

const tighten = (xs: Cell[]) =>
  xs.reduce(
    (b, x) => ({
      s: { r: Math.min(b.s.r, x.box.s.r), c: Math.min(b.s.c, x.box.s.c) },
      e: { r: Math.max(b.e.r, x.box.e.r), c: Math.max(b.e.c, x.box.e.c) },
    }),
    { s: { r: Infinity, c: Infinity }, e: { r: -1, c: -1 } },
  );

// 续页可以含空字段，但每条非空记录须能按原表头定位到房号或租客。
function followsHeader(xs: Cell[], layout: Layout | null) {
  if (!layout) return false;
  const rowWise = layout.axis === 'row',
    tracks = new Set(),
    anchors = new Set();

  const headers = new Map(layout.entries.map((h) => [h.f, h]));

  for (const cell of xs) {
    const track = rowWise ? cell.box.s.r : cell.box.s.c;
    const h = headers.get(rowWise ? cell.box.s.c : cell.box.s.r);
    if (!h || labelState(cell) || !plausible(h.key, cell)) return false;
    tracks.add(track);
    if (h.key === 'roomNo' || h.key === 'tenantName') anchors.add(track);
  }

  return tracks.size > 0 && tracks.size === anchors.size;
}

/** 验证切线前的内容能否单独组成列表或表单，避免切出无法解释的残片。 */
function explainedPrefix(sheet: Sheet, xs: Cell[]) {
  const box = tighten(xs);

  for (const axis of ['row', 'column'] as const) {
    const layout = axisHeaders(sheet, box, axis);
    if (
      layout &&
      followsHeader(
        xs.filter((c) => c.box.s[axis === 'row' ? 'r' : 'c'] > layout.h),
        layout,
      )
    )
      return true;
  }

  const labels = xs.filter((c) => alias(c.display));
  const supported = new Set();

  for (const c of labels) {
    for (const option of scan(sheet, box, c, alias(c.display))) {
      if (!option.missing && option.typeOK && !option.blankBefore)
        supported.add(option.id);
    }
  }

  return (
    new Set(labels.map((c) => alias(c.display))).size >= 2 &&
    supported.size >= 2 &&
    xs.every((c) => labelState(c) || supported.has(c.ref))
  );
}

/** 同一候选切线两侧的单元格及优先级，得分最高的切线优先递归处理。 */
export type Boundary = {
  /** 切线前方的单元格，按切分方向位于上方或左侧。 */
  before: Cell[];
  /** 切线后方的单元格，按切分方向位于下方或右侧。 */
  after: Cell[];
  /** 用于比较本轮切线的优先级，分数越高越先切分。 */
  score: number;
};

/** 仅裁决本轮规则排序第一的切线。返回 false 时保留当前区域，不另造切线。 */
export type CutPolicy = (
  boundary: Boundary,
  area: Area,
  depth: number,
) => boolean;

/** 每个实例只处理一张工作表。递归负责选择切线，两种边界检测各自生成候选。 */
class RegionSplitter {
  /** 当前切分任务的工作表，所有递归子区域均从此表读取内容。 */
  private readonly sheet: Sheet;

  /** 未注入时继续采用原有规则，实验策略只能否决已有切线。 */
  private readonly accept?: CutPolicy;

  /** 仅在候选扩展实验中启用标题前切线，不改变规则基线和原模型实验。 */
  private readonly expand: boolean;

  /** 绑定工作表，避免跨表使用合并格或表头信息。 */
  constructor(sheet: Sheet, accept?: CutPolicy, expand = false) {
    this.expand = expand;
    this.accept = accept;
    this.sheet = sheet;
  }

  /** 选择本轮最优边界并递归切分。达到深度上限时保留整块，区域过大时抛错。 */
  split(xs: Cell[], depth = 0): Area[] {
    if (!xs.length) return [];
    const box = tighten(xs),
      size = (box.e.r - box.s.r + 1) * (box.e.c - box.s.c + 1);
    if (size > MAX_AREA)
      throw new Error('区域跨度过大，无法安全扫描：' + range(box));
    if (depth >= 8) return [{ box, xs }];

    const gaps = this.gaps(xs);
    const boundaries = gaps.length ? gaps : this.internalHeaders(xs, box);
    // 不挤掉已有候选，也不在模型否决后绕过它另试其他切线。
    if (this.expand && !boundaries.length) {
      boundaries.push(...this.titledTables(xs));
      if (!boundaries.length) boundaries.push(...this.titledBlocks(xs, box));
    }

    const best = boundaries.sort((a, b) => b.score - a.score)[0];
    return best && (!this.accept || this.accept(best, { box, xs }, depth))
      ? [
          ...this.split(best.before, depth + 1),
          ...this.split(best.after, depth + 1),
        ]
      : [{ box, xs }];
  }

  /**
   * 从合并标题向后核对表头和记录，切线落在标题之前。行列共用同一套逻辑。
   * 只补相邻或隔一个空行、空列的独立区块，更宽的空白带已由 gaps 处理。
   */
  private titledTables(xs: Cell[]): Boundary[] {
    const candidates: Boundary[] = [];
    for (const axis of ['r', 'c'] as const) {
      const cross = axis === 'r' ? 'c' : 'r';
      const direction = axis === 'r' ? 'row' : 'column';
      for (const title of xs) {
        const { s, e } = title.box;
        if (title.type !== 's' || title.formula || e[cross] === s[cross])
          continue;
        const before = xs.filter((c) => c.box.e[axis] < s[axis]);
        const after = xs.filter((c) => c.box.s[axis] >= s[axis]);
        // 跨过切线的合并格不能丢失，也不能重复分配。
        if (before.length < 2 || before.length + after.length !== xs.length)
          continue;
        const prefix = tighten(before);
        const gap = s[axis] - prefix.e[axis] - 1;
        if (gap > 1) continue;

        const rest = tighten(after);
        if (s[cross] !== rest.s[cross] || e[cross] !== rest.e[cross]) continue;
        const layout = axisHeaders(this.sheet, rest, direction);
        if (!layout || layout.h !== e[axis] + 1) continue;
        const data = after.filter((c) => c.box.s[axis] > layout.h);
        if (
          !followsHeader(data, layout) ||
          !explainedPrefix(this.sheet, before)
        )
          continue;

        // 两块都能独立读取时，即使表头字段完全相同，也应提名物理边界。
        candidates.push({ before, after, score: 1 + gap });
        break;
      }
    }
    return candidates;
  }

  /**
   * 多个带标题的表或卡片可以上下错位，也可以并排。按标题起点试分组，
   * 每一组必须独立成立。只提名第一道边界，其余部分仍由下轮递归裁决。
   */
  private titledBlocks(xs: Cell[], box: Area['box']): Boundary[] {
    const titles = xs.filter(
      (c) =>
        c.type === 's' &&
        !c.formula &&
        (c.box.s.r !== c.box.e.r || c.box.s.c !== c.box.e.c),
    );
    if (titles.length < 2) return [];

    for (const axis of ['r', 'c'] as const) {
      const starts = [...new Set(titles.map((c) => c.box.s[axis]))].sort(
        (a, b) => a - b,
      );
      if (starts.length < 2 || starts[0] !== box.s[axis]) continue;

      // 只允许完整的单元格落入一个分组，任何跨界合并格都使这个方向失效。
      const groups: Cell[][] = starts.map(() => []);
      let index = 0;
      let crosses = false;
      for (const cell of [...xs].sort(
        (a, b) => a.box.s[axis] - b.box.s[axis],
      )) {
        while (
          index + 1 < starts.length &&
          cell.box.s[axis] >= starts[index + 1]
        )
          index++;
        if (
          index + 1 < starts.length &&
          cell.box.e[axis] >= starts[index + 1]
        ) {
          crosses = true;
          break;
        }
        groups[index].push(cell);
      }
      if (crosses || !groups.every((part) => this.independentBlock(part)))
        continue;

      const before = groups[0];
      const after = xs.filter((cell) => cell.box.s[axis] >= starts[1]);
      return [{ before, after, score: 1 }];
    }
    return [];
  }

  /** 排除标题后，核验正文有业务锚点且能独立解释。说明行后的裸数据不能成立。 */
  private independentBlock(part: Cell[]) {
    if (part.length < 5) return false;
    const box = tighten(part);
    const title = part.find(
      (c) => c.box.s.r === box.s.r && c.box.s.c === box.s.c,
    );
    if (!title || title.type !== 's' || title.formula) return false;

    const across = title.box.e.c > box.s.c && title.box.e.c === box.e.c;
    const down = title.box.e.r > box.s.r && title.box.e.r === box.e.r;
    if (!across && !down) return false;

    const body = part.filter((c) => c !== title);
    return (
      body.some((c) => {
        const key = alias(c.display);
        return key === 'roomNo' || key === 'tenantName';
      }) && explainedPrefix(this.sheet, body)
    );
  }

  /** 寻找横向和纵向空白带，过滤仍可沿用原表头的续表。 */
  private gaps(xs: Cell[]): Boundary[] {
    const { sheet } = this;
    const boundaries = [];

    for (const axis of ['r', 'c'] as const) {
      // 把单元格范围投影到当前轴，合并格跨过的行或列不能作为空白分隔带。
      const intervals = xs
        .map((x) => [x.box.s[axis], x.box.e[axis]])
        .sort((a, b) => a[0] - b[0]);
      let end = intervals[0][1];
      for (const [start, finish] of intervals.slice(1)) {
        const width = start - end - 1;
        if (width >= 1) {
          const before = xs.filter((x) => x.box.e[axis] <= end);
          const after = xs.filter((x) => x.box.s[axis] >= start);

          // 单空列也可以分隔并排的两张表，但两侧必须各有锚点和可解释的结构。
          const sideBySide =
            axis === 'c' &&
            width === 1 &&
            [before, after].every(
              (part) =>
                part.some((c) => alias(c.display) === 'roomNo') &&
                explainedPrefix(sheet, part),
            );

          const first = after.filter((x) => x.box.s.r === start);
          if (
            before.length >= 2 &&
            after.length >= 2 &&
            (width >= 2 ||
              sideBySide ||
              (axis === 'r' &&
                first.filter((x) => alias(x.display)).length >= 2))
          ) {
            const layout = axisHeaders(
              sheet,
              tighten(before),
              axis === 'r' ? 'row' : 'column',
            );

            // 空白带只是候选边界。后半段仍符合原表头时，保留为同一列表。
            if (!followsHeader(after, layout))
              boundaries.push({
                before,
                after,
                score: width + (axis === 'r' ? 0.1 : 0),
              });
          }
        }

        end = Math.max(end, finish);
      }
    }

    return boundaries;
  }

  /** 只有前半块可独立解释、后半块能沿同一方向展开，才允许从内部表头切开。 */
  private internalHeaders(xs: Cell[], box: Area['box']): Boundary[] {
    const { sheet } = this;
    const boundaries = [];

    for (const axis of ['r', 'c'] as const) {
      const lines = new Map<number, Set<FieldKey>>();
      for (const c of xs) {
        const key = alias(c.display);
        if (!key) continue;
        const line = c.box.s[axis];
        if (!lines.has(line)) lines.set(line, new Set());
        lines.get(line)!.add(key);
      }

      for (const [line, keys] of lines) {
        if (
          line === box.s[axis] ||
          keys.size < 2 ||
          !(keys.has('roomNo') || keys.has('tenantName'))
        )
          continue;

        const after = xs.filter((c) => c.box.s[axis] >= line);
        const before = xs.filter((c) => c.box.e[axis] < line);
        if (before.length < 2 || before.length + after.length !== xs.length)
          continue;

        // 合并父表头与子表头保持在一起。
        const across = axis === 'r' ? 'c' : 'r';
        if (
          before.some(
            (c) =>
              c.box.e[axis] === line - 1 && c.box.e[across] > c.box.s[across],
          )
        )
          continue;
        const layout = axisHeaders(
          sheet,
          tighten(after),
          axis === 'r' ? 'row' : 'column',
        );
        if (
          layout?.h !== line ||
          !followsHeader(
            after.filter((c) => c.box.s[axis] > line),
            layout,
          )
        )
          continue;
        if (explainedPrefix(sheet, before)) {
          boundaries.push({ before, after, score: 1 });
          break;
        }
      }
    }

    return boundaries;
  }
}

/** 先识别可独立解释的连通域，再沿空白带或内部表头递归切分。 */
export function splitRegions(sheet: Sheet) {
  return splitWithPolicy(sheet);
}

/** 两组共享连通域、候选预算和递归限制。回调只对递归阶段的首选切线生效。 */
export function splitWithPolicy(
  sheet: Sheet,
  accept?: CutPolicy,
  expand = false,
) {
  const populated = [...sheet.cells.values()].filter(
    (c) => occupied(c) || c.formula,
  );
  const splitter = new RegionSplitter(sheet, accept, expand);
  return independentComponents(sheet, populated).flatMap((part) =>
    splitter.split(part),
  );
}

// 使用稀疏占用矩阵找四邻接连通域。只在各块都能独立读通且矩形不相交时
// 接受分离；跨空行/列的续表和孤立的争议金额留给递归切分处理。
function independentComponents(sheet: Sheet, cells: Cell[]) {
  if (!cells.length) return [];
  const box = tighten(cells);
  const width = box.e.c - box.s.c + 1;
  if (width * (box.e.r - box.s.r + 1) > MAX_AREA) return [cells];

  // 每行两端预留空位，避免一维索引把行尾和下一行行首误判为相邻。
  const stride = width + 2;
  const occupiedBy = new Map<number, Cell>();

  for (const cell of cells) {
    for (let r = cell.box.s.r; r <= cell.box.e.r; r++)
      for (let c = cell.box.s.c; c <= cell.box.e.c; c++)
        occupiedBy.set((r - box.s.r) * stride + c - box.s.c, cell);
  }

  const parts: Cell[][] = [];

  for (const start of occupiedBy.keys()) {
    const visited = new Set<Cell>();
    const stack = [start];
    while (stack.length) {
      const at = stack.pop()!;
      const cell = occupiedBy.get(at);
      if (!cell) continue;
      occupiedBy.delete(at);
      visited.add(cell);
      stack.push(at - 1, at + 1, at - stride, at + stride);
    }
    if (![...visited].some((c) => alias(c.display) === 'roomNo'))
      return [cells];
    parts.push([...visited]);
    if (parts.length > 64) return [cells];
  }
  if (parts.length < 2 || !parts.every((p) => explainedPrefix(sheet, p)))
    return [cells];
  const boxes = parts.map(tighten);
  if (
    boxes.some((a, i) =>
      boxes
        .slice(i + 1)
        .some(
          (b) =>
            a.s.r <= b.e.r &&
            b.s.r <= a.e.r &&
            a.s.c <= b.e.c &&
            b.s.c <= a.e.c,
        ),
    )
  )
    return [cells];

  return parts.map((p) =>
    p.sort((a, b) => a.box.s.r - b.box.s.r || a.box.s.c - b.box.s.c),
  );
}
