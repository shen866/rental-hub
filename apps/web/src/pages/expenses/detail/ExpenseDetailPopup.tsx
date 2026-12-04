import type { PopupTransition } from '../../../hooks/usePopupTarget';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import { useExpensesControllerGetById } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import popupStyles from '../../../styles/popup.module.css';
import ExpenseDetail from './ExpenseDetail';

/** 在当前页面按支出 ID 加载并展示只读详情。 */
export default function ExpenseDetailPopup({
  expenseId,
  transition,
  onClose,
}: {
  expenseId: string;
  transition: PopupTransition;
  onClose: () => void;
}) {
  const detail = useExpensesControllerGetById(expenseId);
  const expense = detail.data?.data;

  return (
    <ResponsivePopup {...transition} detail label="支出详情" onClose={onClose}>
      <div className={popupStyles.formPopup}>
        <AsyncContent
          loading={detail.isLoading}
          error={detail.error}
          empty={!expense}
          onRetry={() => void detail.refetch()}
        >
          {expense && <ExpenseDetail expense={expense} />}
        </AsyncContent>
      </div>
    </ResponsivePopup>
  );
}
