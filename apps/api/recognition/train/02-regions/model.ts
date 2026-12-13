/** @file M2 的可观察切线特征与数值树推理。训练和推理共用同一特征实现。 */

import type { Cell } from '../../core/types.ts';
import type { Boundary } from '../../core/02-regions.ts';
import { alias } from '../../core/fields.ts';

/** 只使用相对位置、密度和可观察的标签、样式与类型，不读文件名、族名或真值。 */
export function features({ before, after }: Boundary) {
  const limits = (cells: Cell[], axis: 'r' | 'c') => {
    let min = Infinity,
      max = -1;
    for (const cell of cells) {
      min = Math.min(min, cell.box.s[axis]);
      max = Math.max(max, cell.box.e[axis]);
    }
    return { min, max, span: max - min + 1 };
  };
  const rowGap = limits(after, 'r').min - limits(before, 'r').max - 1;
  const axis = rowGap >= 0 ? 'r' : 'c';
  const cross = axis === 'r' ? 'c' : 'r';
  const left = limits(before, axis);
  const right = limits(after, axis);
  const end = before.filter((c) => c.box.e[axis] === left.max);
  const start = after.filter((c) => c.box.s[axis] === right.min);
  const headers = (cells: Cell[]) =>
    cells.map((c) => alias(c.display)).filter(Boolean);
  const previous = new Set(headers(before));
  const next = headers(start);
  const density = (cells: Cell[]) =>
    cells.length / (limits(cells, 'r').span * limits(cells, 'c').span);
  const ratio = (cells: Cell[], check: (c: Cell) => boolean) =>
    cells.filter(check).length / cells.length;
  const prior = new Map(end.map((c) => [c.box.s[cross], c]));
  const matching = start.filter((c) => prior.has(c.box.s[cross]));
  const changes = (key: 'type' | 'style') =>
    matching.length
      ? ratio(matching, (c) => prior.get(c.box.s[cross])![key] !== c[key])
      : 0;

  return {
    gap: right.min - left.max - 1,
    densityBefore: density(before),
    densityAfter: density(after),
    labelsBefore: headers(before).length / before.length,
    labelsAfter: headers(after).length / after.length,
    repeated: next.filter((key) => previous.has(key)).length,
    endingHeader: headers(end).length / end.length,
    startingHeader: next.length / start.length,
    startingAnchor: Number(
      next.includes('roomNo') || next.includes('tenantName'),
    ),
    overlap: matching.length / Math.max(end.length, start.length),
    typeChange: changes('type'),
    styleChange: changes('style'),
    merged: ratio(start, (c) => c.box.s[cross] !== c.box.e[cross]),
  };
}

/** 叶子为原始分，内部节点依次为特征下标、阈值、小于等于分支、大于分支。 */
type Tree = number | [number, number, Tree, Tree];

/** 由 train.py 导出的二分类树集合，只支持无缺失值的数值分裂。 */
export interface Model {
  /** 输入列的固定次序，推理前必须与特征提取器一致。 */
  features: string[];
  /** 各轮提升树，叶值已经包含学习率。 */
  trees: Tree[];
  /** 训练用 LightGBM 版本。 */
  version: string;
}

/** 与原生 binary objective 一致，累加全部叶值后只做一次 sigmoid。 */
export function predict(model: Model, x: number[]) {
  if (x.length !== model.features.length || !x.every(Number.isFinite))
    throw Error('切线特征无效');
  let margin = 0;
  for (let node of model.trees) {
    while (typeof node !== 'number')
      node = x[node[0]] <= node[1] ? node[2] : node[3];
    margin += node;
  }
  return 1 / (1 + Math.exp(-margin));
}

/** 从冻结的数值树和阈值得到切线概率及决定。调用方仍负责连通域和切线提名。 */
export function decide(cut: Boundary, model: Model, threshold: number) {
  const inputs = features(cut);
  if (Object.keys(inputs).join() !== model.features.join())
    throw Error('模型特征顺序不一致');
  const score = predict(model, Object.values(inputs));
  return { score, accepted: score >= threshold };
}
