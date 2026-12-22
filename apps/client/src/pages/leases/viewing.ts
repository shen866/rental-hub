import { type PickerItem } from '../../components/business';
import { shiftDay } from '../../components/ui';
export type Candidate = PickerItem & {
  planned?: boolean;
  person?: string;
  checkout?: string;
  expires?: string;
  rent?: number;
  area?: number;
  layout?: string;
  direction?: string;
};
const attrs = ['floor', 'layout', 'direction'] as const;
export const measures = ['rent', 'area'] as const;
export const availability = ['可出租', '即将退租', '全部'] as const;
export const initial = {
  status: '全部',
  floor: [] as string[],
  layout: [] as string[],
  direction: [] as string[],
  area: ['', ''],
  rent: ['', ''],
};
export type Criteria = typeof initial;
export function release(r: Candidate, today: string) {
  if (r.checkout) return r.checkout.slice(5) + ' 退房';
  if (r.planned) return '即将退租';
  if (r.expires && r.expires >= today && r.expires <= shiftDay(today, 6))
    return r.expires.slice(5) + ' 到期';
  return '';
}
/** 同一属性可任选，不同属性同时满足。缺失的面积或月租不参与区间匹配。 */
export function matchesViewing(r: Candidate, c: Criteria, today: string) {
  if (
    c.status !== '全部' &&
    c.status !== (release(r, today) ? '即将退租' : '可出租')
  )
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
