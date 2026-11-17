import { Navigate, useSearchParams } from 'react-router-dom';

/** 旧装修入口保留公寓范围，并转到统一工单的装修筛选。 */
export default function LegacyRenovationRedirect() {
  const [params] = useSearchParams();
  const filters = new URLSearchParams(params);
  filters.set('type', 'RENOVATION');
  return <Navigate to={`/work-orders?${filters.toString()}`} replace />;
}
