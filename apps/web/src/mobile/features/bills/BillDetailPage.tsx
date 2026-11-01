import { useParams } from 'react-router-dom';
import BillDetailContent from './BillDetailContent';

/** 账单详情路由页，内容复用 BillDetailContent。 */
export default function BillDetailPage() {
  const { id = '' } = useParams();
  return (
    <div className="page detail-page">
      <BillDetailContent billId={id} presentation="page" />
    </div>
  );
}
