import { Navigate, useSearchParams } from 'react-router-dom';

/** 兼容已保存的抄表链接，并保留定位租约与账期参数。 */
export default function MeterReadingsRedirect() {
  const [searchParams] = useSearchParams();
  const next = new URLSearchParams(searchParams);
  next.set('view', 'readings');
  return <Navigate to={`/bills?${next.toString()}`} replace />;
}
