import { actionLabel, auditSummary } from './platformLabels';
import { businessTime } from '../../lib/today';
import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { ListEmpty, Notice } from '../../components/business';
import {
  Disclosure,
  FieldStack,
  SearchField,
  LoadingState,
} from '../../components/ui';
import type { Can } from './platformShared';

/** 仅导出本次查询可见的审计记录。 */
export function PlatformAudit({ can }: { can: Can }) {
  const q = api.usePlatformControllerLogs();
  const [term, set] = useState('');
  if (!q.data)
    return q.error ? (
      <Notice error={q.error} />
    ) : (
      <LoadingState>正在读取日志…</LoadingState>
    );
  const logs = q.data.data.filter((l) =>
    [
      actionLabel(l.action),
      auditSummary(l.action, l.summary),
      businessTime(l.createdAt),
      l.action,
      l.summary,
      l.createdAt,
      l.reason,
      l.actorId,
      l.targetId,
    ]
      .join(' ')
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  );
  return (
    <FieldStack>
      <small>最近 100 条平台操作。经营变更请在对应公寓查看办理记录。</small>
      <SearchField label="搜索操作、原因或编号" value={term} onChange={set} />
      {can('exportAudit') && (
        <a
          download="audit.json"
          href={
            'data:application/json;charset=utf-8,' +
            encodeURIComponent(JSON.stringify(logs))
          }
        >
          导出日志 · {logs.length} 条
        </a>
      )}
      {logs.length === 0 && (
        <ListEmpty
          message="暂无记录"
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {logs.map((l) => (
        <Disclosure
          card
          key={[l.createdAt, l.action, l.actorId, l.targetId].join('|')}
          className="tw:wrap-anywhere"
          summary={
            <>
              <span>
                {actionLabel(l.action)}
                {l.summary.startsWith('失败') ? ' · 失败' : ''}
              </span>
              <small className="tw:block tw:tabular-nums">
                {businessTime(l.createdAt)}
              </small>
            </>
          }
        >
          {l.summary && <p>{auditSummary(l.action, l.summary)}</p>}
          {l.reason && <p>原因 · {l.reason}</p>}
          <small className="tw:block">操作标识 · {l.action}</small>
          <small className="tw:block">操作人 · {l.actorId || '未记录'}</small>
          {l.targetId && (
            <small className="tw:block">对象 · {l.targetId}</small>
          )}
        </Disclosure>
      ))}
    </FieldStack>
  );
}
