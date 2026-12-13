import { classifyRegion } from './03-layout.ts';
import { alias } from './fields.ts';
import { scan } from './04-records.ts';
import type { Sheet, Area } from './types.ts';

/** 列表漏读已知标签时，只有完整、单记录、双向且来源唯一的表单才能替代原假设。 */
export function classifyMixedForm(sheet: Sheet, area: Area) {
  const layout = classifyRegion(sheet, area);
  if (
    !layout.layout ||
    area.xs.length > 40 ||
    area.xs.some((c) => c.formula || c.hidden)
  )
    return layout;
  const labels = area.xs.filter((c) => alias(c.display));
  const keys = new Set(labels.map((c) => alias(c.display)));
  if (
    labels.length < 4 ||
    keys.size !== labels.length ||
    !keys.has('tenantName') ||
    !keys.has('roomNo')
  )
    return layout;
  const read = new Set(layout.layout.entries.map((e) => e.leaf.ref));
  if (labels.every((l) => read.has(l.ref))) return layout;
  const directions = new Set<string>(),
    explained = new Set(labels.map((c) => c.ref));
  for (const label of labels) {
    const options = scan(sheet, area.box, label, alias(label.display)).filter(
      (c) => !c.missing && c.typeOK,
    );
    if (
      options.length !== 1 ||
      explained.has(options[0].id) ||
      options[0].id.includes(':')
    )
      return layout;
    explained.add(options[0].id);
    directions.add(options[0].direction);
  }
  const remaining = area.xs.filter((c) => !explained.has(c.ref));
  // 表单题签须独立占据边缘，普通文本不能冒充可忽略的标题。
  if (directions.size !== 2 || remaining.length !== 1) return layout;
  const [title] = remaining;
  if (
    title.type !== 's' ||
    !title.ref.includes(':') ||
    !/单$|表$/.test(title.display) ||
    !(
      (title.box.s.r === area.box.s.r &&
        title.box.e.r === area.box.s.r &&
        title.box.s.c === area.box.s.c &&
        title.box.e.c === area.box.e.c) ||
      (title.box.s.c === area.box.s.c &&
        title.box.e.c === area.box.s.c &&
        title.box.s.r === area.box.s.r &&
        title.box.e.r === area.box.e.r)
    )
  )
    return layout;
  const { id, range, scores } = layout.region;
  return {
    region: { id, range, scores, sheet: sheet.name, kind: 'form' as const },
  };
}
