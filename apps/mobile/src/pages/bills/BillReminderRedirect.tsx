import { Navigate, useParams } from 'react-router-dom';

/** 将后端提醒的账单详情路径适配为移动端列表内详情弹层。 */
export default function BillReminderRedirect() {
  const { billId } = useParams();
  return (
    <Navigate
      to={billId ? `/bills?billId=${encodeURIComponent(billId)}` : '/bills'}
      replace
    />
  );
}
