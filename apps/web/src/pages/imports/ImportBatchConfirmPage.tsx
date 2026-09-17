import { Alert, Button } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { useImportsControllerGetBatch } from '@rental-hub/api-client';
import type { ImportBatch } from '@rental-hub/api-client';
import { PageCard, PageHeader } from '../../components';
import BatchResult from './BatchResult';
import BatchWorkbench from './BatchWorkbench';

/** 迁入确认页：加载批次，按状态展示工作台（待迁入）或落地结果（已迁入） */
export default function ImportBatchConfirmPage() {
  const { batchId = '' } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } =
    useImportsControllerGetBatch(batchId);
  const batch = data?.data;

  return (
    <div>
      <PageHeader
        title={batch ? `迁入确认 · ${batch.fileName}` : '迁入确认'}
        sub="提交前可在线修正每一行；提交后租约立即进入日常经营。"
        actions={
          <Button onClick={() => void navigate('/imports/history')}>
            返回批次列表
          </Button>
        }
      />
      {isError && (
        <PageCard>
          <Alert
            type="error"
            showIcon
            title="批次加载失败"
            action={<Button onClick={() => void refetch()}>重试</Button>}
          />
        </PageCard>
      )}
      {batch && batchId && (
        <BatchView batchId={batchId} batch={batch} loading={isLoading} />
      )}
    </div>
  );
}

/** 按批次状态选择视图：两个视图互斥，工作台不再感知结果展示 */
function BatchView({
  batchId,
  batch,
  loading,
}: {
  batchId: string;
  batch: ImportBatch;
  loading: boolean;
}) {
  return batch.status === 'COMPLETED' ? (
    <BatchResult batch={batch} />
  ) : (
    <BatchWorkbench batchId={batchId} batch={batch} loading={loading} />
  );
}
