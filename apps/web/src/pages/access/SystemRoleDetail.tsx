import { useState } from 'react';
import { Button, Card, Empty, Segmented } from 'antd-mobile';
import { CheckOutline, CheckShieldOutline } from 'antd-mobile-icons';
import type {
  SystemPermissionDto,
  SystemRoleDto,
} from '@rental-hub/api-client';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import SystemRoleEditor from './SystemRoleEditor';
import SystemPermissionLabel from './SystemPermissionLabel';
import { sensitivePermissions } from './system-permissions';

/** 详情随角色列表刷新，编辑取消后保留原来的权限视图。 */
export default function SystemRoleDetail({
  role,
  catalog,
  can,
  close,
}: {
  role: SystemRoleDto;
  catalog: SystemPermissionDto[];
  can: (key: string) => boolean;
  close: () => void;
}) {
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const granted = new Set(role.permissions);
  const visible = catalog.filter((p) => all || granted.has(p.key));
  const groups = [...new Set(visible.map((p) => p.group))];
  const canEdit = can('roleEdit') && role.permissions.every(can);
  const sensitive = role.permissions.filter((key) =>
    sensitivePermissions.has(key),
  ).length;
  return (
    <>
      <RecordDetailOverlay
        visible
        label="角色详情"
        onClose={close}
        action={
          canEdit && (
            <Button block color="primary" onClick={() => setEditing(true)}>
              编辑角色
            </Button>
          )
        }
      >
        <div className="page-sections">
          <Card className="card-frame">
            <div className="flex items-start gap-3">
              <span className="record-icon">
                <CheckShieldOutline aria-hidden="true" />
              </span>
              <div className="record-identity [overflow-wrap:anywhere]">
                <h2 className="m-0 text-ui-title">{role.name}</h2>
                <p className="whitespace-pre-wrap">
                  {role.description || '暂无角色说明'}
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 border-0 border-t border-solid border-line pt-3 text-center tabular-nums">
              <div>
                <span className="metric-label">已分配用户</span>
                <strong>{role.assigned.toLocaleString('zh-CN')} 人</strong>
              </div>
              <div className="border-0 border-x border-solid border-line">
                <span className="metric-label">已授权限</span>
                <strong>
                  {granted.size} / {catalog.length}
                </strong>
              </div>
              <div>
                <span className="metric-label">敏感权限</span>
                <strong
                  className={sensitive ? 'text-status-warning' : undefined}
                >
                  {sensitive} 项
                </strong>
              </div>
            </div>
          </Card>
          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 text-ui-section">功能权限</h3>
              <Segmented
                className="view-switch"
                aria-label="权限范围"
                options={['已授权', '全部']}
                value={all ? '全部' : '已授权'}
                onChange={(v) => setAll(v === '全部')}
              />
            </div>
            <div
              className="continuous-list card-frame bg-surface"
              aria-live="polite"
            >
              {!groups.length && (
                <Empty description={all ? '暂无系统权限' : '此角色尚未授权'} />
              )}
              {groups.map((group) => (
                <div
                  key={group}
                  className="continuous-list-row continuous-list-padded flex items-baseline gap-3"
                >
                  <strong className="shrink-0">{group}</strong>
                  <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-2">
                    {visible
                      .filter((p) => p.group === group)
                      .map((p) => (
                        <span
                          key={p.key}
                          className="inline-flex flex-wrap items-center gap-1"
                        >
                          {granted.has(p.key) ? (
                            <CheckOutline
                              className="text-brand-ink"
                              aria-label="已授权"
                            />
                          ) : (
                            <span className="text-ui-meta text-muted">
                              未授权
                            </span>
                          )}
                          <SystemPermissionLabel permission={p} />
                        </span>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
          {!canEdit && (
            <p className="supporting-text">
              {can('roleEdit')
                ? '此角色包含超出你授权范围的权限，仅可查看。'
                : '你没有编辑角色的权限，仅可查看。'}
            </p>
          )}
        </div>
      </RecordDetailOverlay>
      {editing && canEdit && (
        <SystemRoleEditor
          role={role}
          catalog={catalog}
          can={can}
          close={() => setEditing(false)}
        />
      )}
    </>
  );
}
