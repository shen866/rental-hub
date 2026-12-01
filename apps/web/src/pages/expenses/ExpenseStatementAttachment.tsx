import { Toast } from 'antd-mobile';
import { DownlandOutline } from 'antd-mobile-icons';
import {
  useUtilityStatementsControllerList,
  utilityStatementsControllerFile,
} from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import AsyncContent from '../../components/AsyncContent';
import { getErrorMessage } from '../../lib/format';

/** 在历史水电应付详情中保留原件和用量，迁入的无附件账单无需显示。 */
export default function ExpenseStatementAttachment({
  expenseId,
  masterLeaseId,
}: {
  expenseId: string;
  masterLeaseId: string;
}) {
  const list = useUtilityStatementsControllerList(masterLeaseId);
  const statement = list.data?.data.find(
    (item) => item.expenseId === expenseId,
  );

  /** 通过鉴权接口读取原件并以附件形式下载。 */
  async function download() {
    try {
      const { data } = await utilityStatementsControllerFile(expenseId);
      const bytes = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(
        new Blob([bytes], { type: 'application/octet-stream' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = data.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      Toast.show({ icon: 'fail', content: getErrorMessage(e) });
    }
  }

  return (
    <AsyncContent
      loading={list.isLoading}
      error={list.error}
      onRetry={() => void list.refetch()}
    >
      {statement && (
        <div>
          <p>
            用量 {statement.usage}{' '}
            {statement.kind === 'WATER' ? '立方米' : '千瓦时'}
          </p>
          <ActionButton
            icon={<DownlandOutline />}
            fill="none"
            color="primary"
            onClick={() => void download()}
          >
            下载原件
          </ActionButton>
        </div>
      )}
    </AsyncContent>
  );
}
