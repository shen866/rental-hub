import { useLocation } from 'react-router-dom';
import { ApartmentPage } from './forms';
import Ledger from '../ledger/Ledger';
import WorkOrders from '../work-orders/WorkOrders';
import Expenses from '../expenses/Expenses';
import { Owners, Contracts } from '../master-leases/Contracts';
import { Fees, Meters } from '../meter-readings/Meters';

/** 经营月报覆盖整个选择，其余页面仅在明确的公寓内操作。 */
export default function OperationsPage() {
  const { pathname } = useLocation();
  if (pathname === '/ledger') return <Ledger />;
  const Page = {
    '/orders': WorkOrders,
    '/expenses': Expenses,
    '/owners': Owners,
    '/contracts': Contracts,
    '/fees': Fees,
    '/meters': Meters,
  }[pathname];
  return (
    <ApartmentPage key={pathname}>{(id) => <Page id={id} />}</ApartmentPage>
  );
}
