import type { VisitDto } from '@rental-hub/api-client';
import type { PickerItem } from '../../components/business';
export type Candidate = PickerItem & {
  planned?: boolean;
  reserved?: boolean;
  rent?: number;
  area?: number;
  layout?: string;
  direction?: string;
};
const attrs = ['layout', 'direction'] as const;
export const measures = ['rent', 'area'] as const;
export type Attributes = Pick<
  Candidate,
  'rent' | 'area' | 'layout' | 'direction'
>;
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
  const status = r.reserved ? '已预订' : r.planned ? '即将退租' : '可出租';
  if (c.status !== '全部' && c.status !== status) return false;
  return matchesAttributes(r, c);
}
export function matchesAttributes(r: Attributes, c: Criteria) {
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

type Intent = Pick<VisitDto, 'region' | 'layout' | 'minRent' | 'maxRent'>;

export function budget({ minRent: low, maxRent: high }: Intent) {
  if (low != null && high != null) return low + '–' + high + ' 元/月';
  if (low != null) return low + ' 元/月起';
  if (high != null) return high + ' 元/月以内';
  return '租金不限';
}
export function visitSummary(v: Intent) {
  return [v.region, v.layout, budget(v)].filter(Boolean).join(' · ');
}

export function matchesIntent(room: Candidate, address: string, v: Intent) {
  const contains = (value: string, keyword?: string) =>
    !keyword || value.toLowerCase().includes(keyword.trim().toLowerCase());
  return (
    contains(room.apartment + ' ' + address, v.region) &&
    contains(room.layout ?? '', v.layout) &&
    matchesViewing(room, {
      ...initial,
      rent: [String(v.minRent ?? ''), String(v.maxRent ?? '')],
    })
  );
}
