import { SettingsRow } from './SettingsRow';
import { actionLabel, auditSummary } from './platformLabels';
import { businessTime } from '../../lib/today';
import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { ListEmpty, Notice } from '../../components/business';
import {
  Tag,
  Icon,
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
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-sm">
        <h3>平台操作</h3>
        {can('exportAudit') && (
          <a
            className="tw:flex tw:gap-xs tw:items-center tw:text-accent tw:text-label"
            download="audit.json"
            href={
              'data:application/json;charset=utf-8,' +
              encodeURIComponent(JSON.stringify(logs))
            }
          >
            <Icon name="Upload" size={16} />
            导出日志 · {logs.length} 条
          </a>
        )}
      </div>
      <SearchField
        aria-label="搜索操作、原因或编号"
        placeholder="搜索操作、原因或编号"
        value={term}
        onChange={set}
      />
      <small>最近 100 条平台操作。经营变更请在对应公寓查看办理记录。</small>
      {logs.length === 0 && (
        <ListEmpty
          message="暂无记录"
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {logs.map((l, index) => {
        const date = businessTime(l.createdAt);
        const day = date.slice(0, 10);
        const failed = l.summary.startsWith('失败');
        return (
          <section
            key={[l.createdAt, l.action, l.actorId, l.targetId, index].join(
              '|',
            )}
          >
            {(!index ||
              day !== businessTime(logs[index - 1].createdAt).slice(0, 10)) && (
              <h3 className="tw:text-label tw:text-secondary tw:mb-sm tw:tabular-nums">
                {day}
              </h3>
            )}
            <SettingsRow
              icon={failed ? 'ExclamationCircle' : 'History'}
              title={actionLabel(l.action)}
              status={failed ? <Tag tone="error">失败</Tag> : undefined}
              description={
                date.slice(11) +
                (l.summary ? ' · ' + auditSummary(l.action, l.summary) : '')
              }
            >
              {l.reason && <p>原因 · {l.reason}</p>}
              <small className="tw:block">操作标识 · {l.action}</small>
              <small className="tw:block">
                操作人 · {l.actorId || '未记录'}
              </small>
              {l.targetId && (
                <small className="tw:block">对象 · {l.targetId}</small>
              )}
            </SettingsRow>
          </section>
        );
      })}
    </FieldStack>
  );
}
