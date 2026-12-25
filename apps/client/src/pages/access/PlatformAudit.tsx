import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice } from '../../components/business';
import { Disclosure, FieldStack, SearchField } from '../../components/ui';
import type { Can } from './platformShared';

/** 仅导出本次查询可见的审计记录。 */
export function PlatformAudit({ can }: { can: Can }) {
  const q = api.usePlatformControllerLogs();
  const [term, set] = useState('');
  if (!q.data)
    return (
      <Notice error={q.error} message={q.error ? undefined : '正在读取日志…'} />
    );
  const logs = q.data.data.filter((l) =>
    Object.values(l).join(' ').includes(term),
  );
  return (
    <FieldStack>
      <small>最近 100 条平台操作。经营变更请在对应公寓查看办理记录。</small>
      <SearchField label="搜索操作、原因或用户" value={term} onChange={set} />
      {can('exportAudit') && (
        <a
          download="audit.json"
          href={
            'data:application/json;charset=utf-8,' +
            encodeURIComponent(JSON.stringify(logs))
          }
        >
          导出日志
        </a>
      )}
      {logs.length === 0 && <Notice message="暂无记录" />}
      {logs.map((l, i) => (
        <Disclosure
          card
          key={i}
          summary={l.action + ' · ' + new Date(l.createdAt).toLocaleString()}
        >
          <div className="tw:break-all">
            {l.summary} {l.reason}
            <p>操作人 {l.actorId}</p>对象 {l.targetId}
          </div>
        </Disclosure>
      ))}
    </FieldStack>
  );
}
