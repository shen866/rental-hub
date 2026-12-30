/** 预约带看暂不开放。仅在入口 HTML 显式启用时展示相关功能。 */
export const visitsEnabled =
  document.documentElement.dataset.visits === 'enabled';
