import { Button, Card } from 'antd-mobile';
import { RedoOutline } from 'antd-mobile-icons';
import {
  ApiError,
  useHealthControllerLiveness,
  useHealthControllerReadiness,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';

/** 只有收到探针结果才能判断服务状态，网络不可达时保留未知状态。 */
export default function PlatformHealth({ admin }: { admin: boolean }) {
  const { user } = useAuth();
  const options = { query: { retry: false, refetchInterval: 60000 } };
  const api = useHealthControllerLiveness(options);
  const ready = useHealthControllerReadiness(options);
  const probes = [
    { title: 'API 服务', query: api },
    { title: '服务就绪（含数据库）', query: ready },
  ];
  const time = Math.max(
    api.dataUpdatedAt,
    api.errorUpdatedAt,
    ready.dataUpdatedAt,
    ready.errorUpdatedAt,
  );
  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0 break-all">
          <strong>{user?.username}</strong>
          <p className="supporting-text">
            {admin ? '系统管理员' : '系统运营人员'}
          </p>
        </div>
        <Button
          size="small"
          fill="none"
          color="primary"
          loading={api.isFetching || ready.isFetching}
          onClick={() => probes.forEach(({ query }) => void query.refetch())}
        >
          <RedoOutline aria-hidden="true" /> 刷新
        </Button>
      </div>
      <Card className="card-frame">
        <div className="flex items-center gap-2 justify-between flex-wrap">
          <h2 className="text-ui-section font-semibold">系统监测</h2>
          <span className="supporting-text">
            {time
              ? '最近检查 ' +
                new Date(time).toLocaleTimeString('zh-CN', { hour12: false })
              : '正在检查'}
          </span>
        </div>
        <div aria-live="polite" className="mt-3 flex flex-wrap gap-3">
          {probes.map(({ title, query }) => {
            const state = query.isPending
              ? '检查中'
              : query.isError
                ? query.error instanceof ApiError && query.error.status === 503
                  ? '异常'
                  : '未能检查'
                : query.data.data.status === 'ok'
                  ? '正常'
                  : '异常';
            return (
              <div
                key={title}
                className="flex-[1_1_10rem] bg-page rounded-ui-card p-3"
              >
                <p className="supporting-text">{title}</p>
                <strong
                  className={
                    state === '正常'
                      ? 'text-status-success'
                      : state === '异常'
                        ? 'text-status-error'
                        : 'text-muted'
                  }
                >
                  {state}
                </strong>
              </div>
            );
          })}
        </div>
      </Card>
    </section>
  );
}
