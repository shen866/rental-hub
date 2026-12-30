import type { Action } from './ActionGrid';

/** 按页面提供的业务顺序兜底。危险入口和禁用入口始终保留自己的样式。 */
export function primaryAction(items: readonly Action[]) {
  const available = items.filter((item) => !item.danger && !item.disabled);
  return available.find((item) => item.primary) ?? available[0];
}
