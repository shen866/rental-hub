import { Button, Card, Grid, LoadingState } from '@rental-hub/ui';
import { BillingFailures } from './BillingFailures';
import { ProbeCard } from './ProbeCard';
import { TaskRecords } from './TaskRecords';
import { refreshSeconds, useOperations } from './useOperations';

export function Operations({ back }: { back: () => void }) {
  const { live, ready, records, busy, denied, refresh } = useOperations();
  return (
    <div className="tw:grid tw:gap-xl tw:max-w-3xl tw:mx-auto">
      <div className="tw:flex tw:items-center tw:gap-sm">
        <Button appearance="plain" onClick={back}>
          返回
        </Button>
        <h1 className="tw:mr-auto">系统运维</h1>
        {!denied && (
          <Button appearance="soft" onClick={refresh} disabled={busy}>
            {busy ? '刷新中…' : '刷新状态'}
          </Button>
        )}
      </div>
      {denied ? (
        <Card>
          <p role="alert">当前账号没有运维查看权限</p>
        </Card>
      ) : (
        <>
          <section className="tw:grid tw:gap-md">
            <h2>服务健康</h2>
            <Grid>
              <ProbeCard title="API 服务" query={live} />
              <ProbeCard title="数据库" query={ready} database />
            </Grid>
            <small className="tw:text-secondary">
              页面可见时每 {refreshSeconds}{' '}
              秒刷新，时间均为北京时间。最近成功时间来自本次打开页面后的采集记录。
            </small>
          </section>
          <section className="tw:grid tw:gap-md">
            <h2>运维任务</h2>
            {records.isPending ? (
              <LoadingState>正在读取任务记录…</LoadingState>
            ) : records.error ? (
              <Card>
                <p role="alert">无法获取运维记录，请稍后刷新。</p>
              </Card>
            ) : (
              <TaskRecords data={records.data} />
            )}
          </section>
          <section className="tw:grid tw:gap-md">
            <h2>出账诊断</h2>
            <BillingFailures />
          </section>
        </>
      )}
    </div>
  );
}
