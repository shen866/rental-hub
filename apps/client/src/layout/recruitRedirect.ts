/** 旧房源筛选链接保留公寓等参数，独立办理任务仍由招租页承接。 */
export function recruitRedirect(search: string, visitsEnabled: boolean) {
  const params = new URLSearchParams(search);
  const view = params.get('view');
  if (
    view === 'sign' ||
    view === 'reserve' ||
    (visitsEnabled && (view === 'visit' || view === 'visits'))
  )
    return null;
  const reserved =
    view === 'bookings' ||
    view === 'reserved' ||
    params.get('filter') === 'reserved';
  params.delete('view');
  params.set('filter', reserved ? 'reserved' : 'available');
  return '/rooms?' + params.toString();
}
