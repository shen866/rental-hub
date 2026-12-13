/** @file 阶段②组合实验。用可独立读取的记录给整套矩形分区打分，模型只裁决切线。 */
import type { Area, Cell, FieldKey, Sheet } from './types.ts';
import type { Boundary } from './02-regions.ts';
import { MAX_AREA, occupied, XLSX } from './01-workbook.ts';
import { alias } from './fields.ts';
import { axisHeaders } from './03-layout.ts';
import { scan } from './04-records.ts';
import { plausible } from './06-validation.ts';

/** 结构得分只读单元格证据，不依赖真值、工作表名或样本所属组。 */
interface Evidence {
  /** 按原表头或表单标签成功定位的非空值数。 */
  values: number;
  /** 表头有对应列、记录却无值的格数，仅轻微扣分。 */
  empty: number;
  /** 同一条记录里同时出现房号与租客的次数。 */
  paired: number;
  /** 房号或租客标签与值格的对应数。 */
  anchors: number;
}

/** 只保留实际入选的切线，探索过的其他路径只计次数。 */
interface Choice {
  /** 原始切线两侧，供评分器在推理完成后检查。 */
  cut: Boundary;
  /** 本次切分之前的父区域。 */
  area: Area;
  /** 从整张表开始的切分深度。 */
  depth: number;
  /** 冻结模型输出的接受概率。 */
  score: number;
}

/** 无重叠、无遗漏的一组叶子区域及对应的切分步骤。 */
interface Plan {
  /** 叶子区域得分之和，扣除切分成本。 */
  score: number;
  /** 结构最优方案是否包含被模型否决的边界。被否决的方案只作为结构质量下界。 */
  vetoed: boolean;
  /** 模型对各道切线的不确定度之和，仅用于结构同分时择优。 */
  uncertainty: number;
  /** 每个有内容的源格恰好分配一次。 */
  areas: Area[];
  /** 从根到叶的实际切分顺序。 */
  choices: Choice[];
}

/** 模型返回概率和阈值裁决，不允许组合评分绕过否决。 */
type Judge = (cut: Boundary) => {
  /** 该边界被接受的概率。 */
  score: number;
  /** 是否达到已冻结的最低概率。 */
  accepted: boolean;
};

const anchor = (key?: FieldKey) => key === 'roomNo' || key === 'tenantName';

function rectangle(xs: Cell[]): Area {
  const s = { r: Infinity, c: Infinity },
    e = { r: -1, c: -1 };
  for (const x of xs) {
    s.r = Math.min(s.r, x.box.s.r);
    s.c = Math.min(s.c, x.box.s.c);
    e.r = Math.max(e.r, x.box.e.r);
    e.c = Math.max(e.c, x.box.e.c);
  }
  return { box: { s, e }, xs };
}

/** 严格验证每条非空记录，允许可选字段留白，拒绝重复字段或无来源的值。 */
class RecordEvidence {
  private readonly sheet: Sheet;

  private readonly keys = new Map<Cell, FieldKey | undefined>();

  /** 同一单元格在不同矩形中重复出现，只解析一次标签。 */
  key(cell: Cell) {
    if (!this.keys.has(cell)) this.keys.set(cell, alias(cell.display));
    return this.keys.get(cell);
  }

  constructor(sheet: Sheet) {
    this.sheet = sheet;
  }

  score(area: Area) {
    const { xs } = area;
    const labels = xs.filter((x) => this.key(x));
    const keys = labels.map((x) => this.key(x));
    if (
      keys.length < 2 ||
      !keys.some(anchor) ||
      new Set(keys).size !== keys.length
    )
      return null;

    const evidence =
      this.table(area, 'r') ?? this.table(area, 'c') ?? this.form(area, labels);
    if (!evidence) return null;
    // 值和锚点提供覆盖分，共同出现的两个锚点额外奖励，避免沿视觉分栏拆散记录。
    return (
      evidence.values +
      evidence.anchors +
      2 * evidence.paired -
      0.25 * evidence.empty
    );
  }

  private table({ xs, box }: Area, axis: 'r' | 'c'): Evidence | null {
    const layout = axisHeaders(
      this.sheet,
      box,
      axis === 'r' ? 'row' : 'column',
    );
    if (!layout || layout.entries.some((h) => !h.key)) return null;
    const cross = axis === 'r' ? 'c' : 'r';
    const schema = new Map(layout.entries.map((h) => [h.f, h.key]));
    const tracks = new Map<number, number>();
    const counts = new Map<number, number>();
    let values = 0;
    for (const cell of xs) {
      const line = cell.box.s[axis];
      if (line < layout.h) {
        // 标题只能位于表头前，避免把上一块的数据或另一套标签吞进标题。
        if (cell.type !== 's' || this.key(cell) || cell.formula) return null;
        continue;
      }
      const key = schema.get(cell.box.s[cross]);
      if (!key) return null;
      if (line === layout.h) {
        if (!this.key(cell)) return null;
        continue;
      }
      if (
        this.key(cell) ||
        !plausible(key, cell) ||
        cell.box.e[cross] !== cell.box.s[cross]
      )
        return null;
      values++;
      counts.set(line, (counts.get(line) ?? 0) + 1);
      tracks.set(line, (tracks.get(line) ?? 0) + Number(anchor(key)));
    }
    // 孤立标题即使能通过文本字段的类型检查，也不能单独支撑一条记录。
    if (
      !tracks.size ||
      [...tracks.values()].includes(0) ||
      [...counts.values()].includes(1)
    )
      return null;
    const paired = [...tracks.values()].filter((n) => n === 2).length;
    return {
      values,
      empty: schema.size * tracks.size - values,
      paired,
      anchors: tracks.size + paired,
    };
  }

  private form({ xs, box }: Area, labels: Cell[]): Evidence | null {
    const used = new Set<string>();
    let anchors = 0;
    for (const label of labels) {
      const key = this.key(label);
      const options = scan(this.sheet, box, label, key).filter(
        (o) => !o.missing && o.typeOK,
      );
      const best = options[0];
      if (!best || best.score === options[1]?.score || used.has(best.id))
        return null;
      used.add(best.id);
      if (anchor(key)) anchors++;
    }
    for (const c of xs) {
      if (used.has(c.ref) || this.key(c)) continue;
      if (
        c.type !== 's' ||
        c.box.s.r !== box.s.r ||
        c.box.s.c !== box.s.c ||
        c.formula
      )
        return null;
    }
    return {
      values: used.size,
      empty: 0,
      anchors,
      paired: Number(anchors === 2),
    };
  }
}

/** 有限矩形动态规划。缓存同一范围的最优解，资源上限触发时整表交回原策略。 */
export class RegionPlanner {
  private readonly evidence: RecordEvidence;
  private readonly judge: Judge;
  private readonly memo = new Map<string, Plan | null>();
  private readonly root: Cell[];
  private readonly starts = new Set<Cell>();
  private exhausted = false;
  private considered = 0;
  private rejected = 0;
  private viable = 0;

  constructor(sheet: Sheet, judge: Judge) {
    this.evidence = new RecordEvidence(sheet);
    this.judge = judge;
    this.root = [...sheet.cells.values()].filter(
      (c) => occupied(c) || c.formula,
    );
    if (this.root.length > 2000) return;

    // 左上角通常是标签或标题。单格标题须与后面的表头相邻，排除普通文本值。
    for (const cell of this.root) {
      if (this.evidence.key(cell)) this.starts.add(cell);
      else if (cell.type === 's' && !cell.formula) {
        const { s, e } = cell.box;
        if (
          s.r !== e.r ||
          s.c !== e.c ||
          this.evidence.key(sheet.lookup(s.r + 1, s.c)) ||
          this.evidence.key(sheet.lookup(s.r, s.c + 1))
        )
          this.starts.add(cell);
      }
    }
  }

  /** 对原流程已有的分区也用同一标准评分。每个独立区域都必须通过校验。 */
  private scoreExisting(areas: Area[]) {
    let score = 1 - areas.length;
    for (const area of areas) {
      const evidence = this.evidence.score(area);
      if (evidence === null) return null;
      score += evidence;
    }
    return score;
  }

  /** 以原分区为保底。同等完整性下，优先选择模型更有把握的组合。 */
  select(existing?: Area[], uncertainty = 0) {
    const candidate =
      this.root.length && this.root.length <= 2000
        ? this.solve(rectangle(this.root), 0)
        : null;
    const exhausted = this.exhausted || this.root.length > 2000;
    const plan = exhausted || candidate?.vetoed ? null : candidate;
    const original = plan && existing ? this.scoreExisting(existing) : null;
    const better =
      plan &&
      (original === null ||
        plan.score > original ||
        (plan.score === original && plan.uncertainty < uncertainty - 1e-9));
    return {
      plan: better ? plan : null,
      stats: {
        considered: this.considered,
        viable: this.viable,
        rejected: this.rejected,
        states: this.memo.size,
        exhausted,
        vetoed: candidate?.vetoed ?? false,
        original,
        candidate: candidate?.score ?? null,
        selected: !plan ? 'fallback' : better ? 'combination' : 'original',
      },
    };
  }

  private solve(area: Area, depth: number): Plan | null {
    const { box, xs } = area;
    const id = depth + '/' + XLSX.utils.encode_range(box);
    if (this.memo.has(id)) return this.memo.get(id)!;
    if (
      this.memo.size >= 512 ||
      (box.e.r - box.s.r + 1) * (box.e.c - box.s.c + 1) > MAX_AREA
    ) {
      this.exhausted = true;
      return null;
    }

    // 仅有数据、没有起始标签的边缘无法单独组成任何完整表。
    for (const axis of ['r', 'c'] as const) {
      if (!xs.some((c) => c.box.s[axis] === box.s[axis] && this.starts.has(c)))
        return null;
    }
    const score = this.evidence.score(area);
    let best: Plan | null =
      score === null
        ? null
        : { score, areas: [area], choices: [], vetoed: false, uncertainty: 0 };
    // 标签唯一、没有附加标题且整块可读时，优先保留原记录。
    if (
      best &&
      xs.every(
        (c) => this.evidence.key(c) || c.type !== 's' || !this.starts.has(c),
      )
    ) {
      this.memo.set(id, best);
      return best;
    }
    if (depth < 8)
      for (const cut of this.boundaries(xs)) {
        if (this.exhausted || ++this.considered > 2048) {
          this.exhausted = true;
          return null;
        }
        const left = this.solve(rectangle(cut.before), depth + 1);
        if (!left) continue;
        const right = this.solve(rectangle(cut.after), depth + 1);
        if (!right) continue;

        // 较差的分区不能因模型分数高而胜出。保留否决标记向上传递，
        // 若所有最高完整度的路径都被否决，整张表交回原流程。
        const combined = left.score + right.score - 1;
        if (best && combined < best.score) continue;
        this.viable++;
        const decision = this.judge(cut);
        if (!decision.accepted) this.rejected++;
        const vetoed = left.vetoed || right.vetoed || !decision.accepted;
        const uncertainty =
          left.uncertainty + right.uncertainty + 1 - decision.score;
        if (best && combined === best.score) {
          if (vetoed && !best.vetoed) continue;
          if (vetoed === best.vetoed && uncertainty >= best.uncertainty - 1e-9)
            continue;
        }

        best = {
          score: combined,
          vetoed,
          uncertainty,
          areas: [...left.areas, ...right.areas],
          choices: [
            { area, cut, depth, score: decision.score },
            ...left.choices,
            ...right.choices,
          ],
        };
      }
    this.memo.set(id, best);
    return best;
  }

  /** 枚举可分开两组标签的行列边界。空白带只提一次，合并格不跨界。 */
  private *boundaries(xs: Cell[]): Generator<Boundary> {
    const labels = xs.filter((x) => this.evidence.key(x));
    if (labels.length < 4) return;
    for (const axis of ['r', 'c'] as const) {
      // 后一块必须从文本标题或标签起步，避免在纯数据行中逐格试切。
      const starts = [
        ...new Set(
          xs.filter((c) => this.starts.has(c)).map((c) => c.box.s[axis]),
        ),
      ].sort((a, b) => a - b);
      for (const line of starts.slice(1)) {
        const first = labels.filter((c) => c.box.s[axis] < line);
        const last = labels.filter((c) => c.box.s[axis] >= line);
        if (
          ![first, last].every(
            (part) =>
              part.length >= 2 &&
              part.some((c) => anchor(this.evidence.key(c))),
          )
        )
          continue;
        const before = xs.filter((c) => c.box.e[axis] < line);
        const after = xs.filter((c) => c.box.s[axis] >= line);
        if (
          before.length < 4 ||
          after.length < 4 ||
          before.length + after.length !== xs.length
        )
          continue;
        yield { before, after, score: 0 };
      }
    }
  }
}
