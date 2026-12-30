import type { PickerItem } from '../../components/business';
export type Candidate = PickerItem & {
  planned?: boolean;
  rent?: number;
  area?: number;
  layout?: string;
  direction?: string;
};
const attrs = ['layout', 'direction'] as const;
export const measures = ['rent', 'area'] as const;
export const availability = ['可出租', '即将退租', '全部'] as const;
export const initial = {
  status: '全部',
  layout: [] as string[],
  direction: [] as string[],
  area: ['', ''],
  rent: ['', ''],
};
export type Criteria = typeof initial;
/** 同一属性可任选，不同属性同时满足。缺失的面积或月租不参与区间匹配。 */
export function matchesViewing(r: Candidate, c: Criteria) {
  if (c.status !== '全部' && c.status !== (r.planned ? '即将退租' : '可出租'))
    return false;
  if (attrs.some((key) => c[key].length && !c[key].includes(r[key] ?? '')))
    return false;
  return measures.every((key) => {
    const [low, high] = c[key];
    const n = r[key];
    return (
      (!low && !high) ||
      (n != null && (!low || n >= Number(low)) && (!high || n <= Number(high)))
    );
  });
}
