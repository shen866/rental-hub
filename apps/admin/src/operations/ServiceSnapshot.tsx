import { Button, Card, Tag } from '@rental-hub/ui';
import { ProbeCard } from './ProbeCard';
import { useOperations } from './useOperations';

export function ServiceSnapshot({ open }: { open?: () => void }) {
  const { live, ready, records, busy, refresh, denied } = useOperations(!!open);
  const version = records.error ? '无法获取' : records.data?.version;
  return (
    <Card stack>
      <header className="tw:flex tw:items-center tw:justify-between">
        <h2>运行状态</h2>
        {open && (
          <Button appearance="link" onClick={open}>
            查看运维
          </Button>
        )}
      </header>
      {denied ? (
        <Tag tone="error">当前账号没有运维查看权限</Tag>
      ) : (
        <>
          {open && <ProbeCard compact title="API 服务" query={live} />}
          <ProbeCard compact title="数据库" query={ready} database />
          {open && (
            <div className="tw:divider-t tw:pt-md">
              <p className="tw:text-caption tw:text-secondary">当前版本</p>
              <strong className="tw:wrap-anywhere tw:tabular-nums">
                {records.isPending ? '采集中…' : (version ?? '版本未记录')}
              </strong>
            </div>
          )}
          <Button
            icon="Loop"
            appearance="soft"
            disabled={busy}
            onClick={refresh}
          >
            {busy ? '检查中…' : '刷新状态'}
          </Button>
        </>
      )}
    </Card>
  );
}
