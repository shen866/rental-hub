import { matchPath } from 'react-router-dom';

type AppHeaderIdentity = { mode: 'identity' };

type AppHeaderTitle = { mode: 'title'; title: string; back: boolean };

export type AppHeaderConfig = AppHeaderIdentity | AppHeaderTitle;

/** 一级标签页根路由，这些页面不展示返回箭头。 */
const tabRootPaths = ['/', '/apartments', '/leases', '/tasks', '/mine'];

/** 各路由对应的全局 header 标题，越具体的路径放在越前面。 */
const titledRoutes = [
  { path: '/apartments/:id', title: '公寓详情' },
  { path: '/apartments', title: '房间' },
  { path: '/leases/:id', title: '租约详情' },
  { path: '/leases', title: '租约' },
  { path: '/bills/:id', title: '账单详情' },
  { path: '/bills', title: '账单' },
  { path: '/tasks', title: '待办' },
  { path: '/checkouts/:id', title: '结算详情' },
  { path: '/checkouts', title: '退租验收' },
  { path: '/master-leases/:id', title: '拿房合同详情' },
  { path: '/master-leases', title: '拿房合同' },
  { path: '/contacts', title: '租客与房东' },
  { path: '/finance', title: '经营账本' },
  { path: '/expenses', title: '应付与支出' },
  { path: '/investments/compare', title: '方案对比' },
  { path: '/investments/new', title: '新建测算方案' },
  { path: '/investments/:id/edit', title: '编辑测算方案' },
  { path: '/investments/:id', title: '投资测算详情' },
  { path: '/investments', title: '投资测算' },
  { path: '/imports/migration/batches/:batchId', title: '迁入确认' },
  { path: '/imports/batches/:batchId', title: '迁入确认' },
  { path: '/imports', title: '数据迁入' },
  { path: '/meter-readings', title: '抄表任务' },
  { path: '/team', title: '团队与权限' },
  { path: '/settings', title: '费用与押金' },
];

/** 从查询参数推断账单列表标题：指定租约时沿用列表页原有标题。 */
function billsTitle(search: string) {
  const hasLease = new URLSearchParams(search).has('lease');
  return hasLease ? '指定租约账单' : '账单';
}

/** 按当前路径解析全局 header 的展示模式、标题与返回箭头。 */
export function resolveAppHeader(
  pathname: string,
  search: string,
): AppHeaderConfig {
  if (pathname === '/' || pathname === '/mine') return { mode: 'identity' };
  const matched = titledRoutes.find((route) => matchPath(route.path, pathname));
  if (!matched) return { mode: 'title', title: '', back: true };
  const title = pathname === '/bills' ? billsTitle(search) : matched.title;
  return { mode: 'title', title, back: !tabRootPaths.includes(pathname) };
}
