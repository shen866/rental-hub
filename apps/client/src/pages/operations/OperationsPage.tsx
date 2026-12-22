import Preferences from '../settings/Preferences';
import { ContractBoard } from '../master-leases/ContractBoard';
import { useLocation } from 'react-router-dom';
import Expenses from '../expenses/Expenses';
import Ledger from '../ledger/Ledger';
import { Contracts } from '../master-leases/Contracts';
import { Owners } from '../master-leases/Owners';
import { Fees } from '../meter-readings/Fees';
import { Meters } from '../meter-readings/Meters';
import WorkOrders from '../work-orders/WorkOrders';
import { ApartmentPage } from './ApartmentPage';

/** 经营月报覆盖整个选择，其余页面仅在明确的公寓内操作。 */
export default function OperationsPage() {
  const { pathname, search } = useLocation();
  if (pathname === '/contracts' && !new URLSearchParams(search).has('apt'))
    return <ContractBoard />;
  if (pathname === '/ledger') return <Ledger />;
  if (
    pathname === '/meters' &&
    !['history', 'failures'].includes(
      new URLSearchParams(search).get('view') ?? '',
    )
  )
    return <Meters id="" />;
  if (pathname === '/orders')
    return (
      <WorkOrders id={new URLSearchParams(search).get('apt') ?? undefined} />
    );
  const Page = {
    '/expenses': Expenses,
    '/owners': Owners,
    '/contracts': Contracts,
    '/preferences': Preferences,
    '/fees': Fees,
    '/meters': Meters,
  }[pathname];
  return (
    <ApartmentPage key={pathname}>{(id) => <Page id={id} />}</ApartmentPage>
  );
}
