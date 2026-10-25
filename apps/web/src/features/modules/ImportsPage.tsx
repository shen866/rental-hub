import { useMigrationImportsControllerListBatches } from '@rental-hub/api-client';
import { ListState, SectionTitle, Status } from '../../components/UI';
import { date, statusText } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

export default function ImportsPage() {
  const query = useMigrationImportsControllerListBatches({ pageSize: 100 });
  const batches = query.data?.data.items ?? [];
  return (
    <ModuleLayout title="数据迁入" eyebrow="DATA IMPORT">
      <div className="import-steps">
        {['上传文件', '校验数据', '确认迁入'].map((item, index) => (
          <div className={index === 0 ? 'active' : ''} key={item}>
            <i>{index + 1}</i>
            <span>{item}</span>
          </div>
        ))}
      </div>
      <SectionTitle title="迁入批次" />
      <section className="import-list">
        <ListState
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          empty={!batches.length}
        />
        {batches.map((batch) => (
          <div className="import-batch" key={batch.id}>
            <div>
              <strong>
                {batch.kind === 'MIGRATION' ? '系统台账迁入' : '历史台账迁入'}
              </strong>
              <Status>{statusText(batch.status)}</Status>
            </div>
            <p>
              {batch.id.slice(0, 8)} · {date(batch.createdAt)}
            </p>
          </div>
        ))}
      </section>
    </ModuleLayout>
  );
}
