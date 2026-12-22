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

/** 组合列表由各页面按公寓授权汇总，合同和经营设置保留单栋上下文。 */
export default function OperationsPage() {
  const { pathname, search } = useLocation();
  const apt = new URLSearchParams(search).get('apt');
  if (pathname === '/expenses') return <Expenses key={search} />;
  if (pathname === '/owners') return <Owners key={search} />;
  if (pathname === '/meters') return <Meters />;
  if (pathname === '/fees') return <Fees id={apt ?? undefined} />;
  if (pathname === '/orders') return <WorkOrders id={apt ?? undefined} />;
  if (pathname === '/ledger') return <Ledger />;
  if (pathname === '/contracts' && !apt) return <ContractBoard />;
  const Page = pathname === '/contracts' ? Contracts : Preferences;
  return (
    <ApartmentPage key={pathname}>{(id) => <Page id={id} />}</ApartmentPage>
  );
}
