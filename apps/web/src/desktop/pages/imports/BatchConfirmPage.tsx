import { Alert, Button, Spin } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { PageCard, PageHeader } from '../../components';
import BatchWorkbench from './BatchWorkbench';
import type { ImportKindConfig } from './import-kind';

/** 迁入确认页：加载批次，按状态展示工作台（待迁入）或落地结果（已迁入） */
export default function BatchConfirmPage({
  config,
}: {
  config: ImportKindConfig;
}) {
  const { batchId = '' } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } =
    config.hooks.useGetBatch(batchId);
  const batch = data?.data;
  const Result = config.Result;

  return (
    <div>
      <PageHeader
        title={batch ? `迁入确认 · ${batch.fileName}` : '迁入确认'}
        sub={config.copy.confirmPageSub}
        actions={
          <Button onClick={() => void navigate(config.listRoute)}>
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
      {isLoading && !batch && (
        <PageCard>
          <div style={{ padding: 32, textAlign: 'center' }}>
            <Spin />
          </div>
        </PageCard>
      )}
      {batch &&
        batchId &&
        (batch.status === 'COMPLETED' ? (
          <Result batch={batch} />
        ) : (
          <BatchWorkbench
            batchId={batchId}
            batch={batch}
            config={config}
            loading={isLoading}
          />
        ))}
    </div>
  );
}
