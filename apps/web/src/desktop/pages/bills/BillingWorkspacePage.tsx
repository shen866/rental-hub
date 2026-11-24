import { Navigate, useSearchParams } from 'react-router-dom';
import BillListPage from './BillListPage';

/** 兼容旧收租页的抄表书签，并保留定位参数。 */
export default function BillingWorkspacePage() {
  const [params] = useSearchParams();
  if (params.get('view') !== 'readings') return <BillListPage />;
  const search = new URLSearchParams(params);
  search.delete('view');
  return (
    <Navigate
      replace
      to={{ pathname: '/meter-readings', search: search.toString() }}
    />
  );
}
