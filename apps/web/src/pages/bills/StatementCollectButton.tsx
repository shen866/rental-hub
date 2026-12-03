import { Button, type ButtonProps } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import type { BillStatementDto } from '@rental-hub/api-client';

/** 进入租约收款页并预选当前账单，登记完成后返回来源页。 */
export default function StatementCollectButton({
  statement,
  block = false,
  fill,
}: {
  statement: BillStatementDto;
  block?: boolean;
  fill?: ButtonProps['fill'];
}) {
  const navigate = useNavigate();
  return (
    <Button
      size={block ? 'middle' : 'small'}
      block={block}
      color="primary"
      fill={fill}
      onClick={() =>
        void navigate(
          `/leases/${statement.leaseId}/collect?statementId=${statement.id}`,
          { state: { returnToSource: true } },
        )
      }
    >
      {block ? '登记收款' : '去收款'}
    </Button>
  );
}
