import { Popup } from 'antd-mobile';
import { useExpensesControllerGetById } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import popupStyles from '../../styles/popup.module.css';
import ExpenseDetail from './ExpenseDetail';

/** 在当前页面按支出 ID 加载并展示只读详情。 */
export default function ExpenseDetailPopup({
  expenseId,
  onClose,
}: {
  expenseId: string;
  onClose: () => void;
}) {
  const detail = useExpensesControllerGetById(expenseId);
  const expense = detail.data?.data;

  return (
    <Popup
      visible
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={popupStyles.bottomSheetBody}
      showCloseButton
      destroyOnClose
    >
      <div
        className={popupStyles.formPopup}
        role="dialog"
        aria-modal="true"
        aria-label="支出详情"
      >
        <AsyncContent
          loading={detail.isLoading}
          error={detail.error}
          empty={!expense}
          onRetry={() => void detail.refetch()}
        >
          {expense && <ExpenseDetail expense={expense} />}
        </AsyncContent>
      </div>
    </Popup>
  );
}
