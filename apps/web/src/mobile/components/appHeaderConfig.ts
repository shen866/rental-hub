import { matchPath } from 'react-router-dom';

type AppHeaderConfig = { mode: 'title'; title: string; back: boolean };

const tabRootPaths = ['/', '/apartments', '/leases', '/bills', '/mine'];

const titledRoutes = [
  { path: '/', title: '工作台' },
  { path: '/mine', title: '我的' },
  { path: '/apartments/new', title: '添加公寓' },
  { path: '/apartments/:apartmentId/rooms', title: '房间状态概览' },
  { path: '/rooms/:id', title: '房间详情' },
  { path: '/apartments/:id', title: '公寓详情' },
  { path: '/apartments', title: '我的公寓' },
  { path: '/leases/new', title: '发起签约' },
  { path: '/leases/:id', title: '合同详情' },
  { path: '/leases', title: '合同管理' },
  { path: '/bills/:id', title: '账单详情' },
  { path: '/bills', title: '账单' },
  { path: '/tasks', title: '待办事项' },
  { path: '/checkouts/:id', title: '结算详情' },
  { path: '/checkouts', title: '退租验收' },
  { path: '/master-leases/:id', title: '拿房合同详情' },
  { path: '/master-leases', title: '拿房合同' },
  { path: '/contacts', title: '租客与房东' },
  { path: '/finance', title: '经营报表' },
  { path: '/expenses', title: '应付与支出' },
  { path: '/investments/compare', title: '方案对比' },
  { path: '/investments/new', title: '新建测算方案' },
  { path: '/investments/:id/edit', title: '编辑测算方案' },
  { path: '/investments/:id', title: '投资测算详情' },
  { path: '/investments', title: '投资测算' },
  { path: '/imports/migration/batches/:batchId', title: '迁入确认' },
  { path: '/imports/batches/:batchId', title: '迁入确认' },
  { path: '/imports', title: '数据迁入' },
  { path: '/meter-readings', title: '水电抄表' },
  { path: '/team', title: '员工与角色' },
  { path: '/settings', title: '系统设置' },
];

/** 根据当前路由解析标题。 */
export function resolveAppHeader(
  pathname: string,
  search: string,
): AppHeaderConfig {
  const matched = titledRoutes.find((route) => matchPath(route.path, pathname));
  if (!matched) return { mode: 'title', title: '', back: true };
  const title =
    pathname === '/bills' && new URLSearchParams(search).has('lease')
      ? '指定租约账单'
      : pathname === '/meter-readings' &&
          new URLSearchParams(search).get('view') === 'history'
        ? '租约抄表记录'
        : matched.title;
  return { mode: 'title', title, back: !tabRootPaths.includes(pathname) };
}
