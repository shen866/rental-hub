import {
  BillOutline,
  EditSOutline,
  LockOutline,
  PayCircleOutline,
  UploadOutline,
  UserOutline,
} from 'antd-mobile-icons';
import { Button, Dialog, List } from 'antd-mobile';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import { useAccountAccessControllerInbox } from '@rental-hub/api-client';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { BusinessLink, useBusinessNavigate } from '../../lib/businessRoutes';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import { moduleLabels } from '../../lib/navigation';
import ProfileEditorPopup from './ProfileEditorPopup';
import ApartmentMenu from './ApartmentMenu';
import ProfileHeader from './ProfileHeader';
import ProfileSettings from './ProfileSettings';
import styles from './SettingsMenu.module.css';

/** 按当前经营模式展示管理入口，个人账号独立维护。 */
export default function MyPage() {
  const navigate = useBusinessNavigate();
  const { user, signOut, apartment } = useAuth();
  const { busy, switchApartment, hasPendingPayment } = useApartmentSwitch();
  const inbox = useAccountAccessControllerInbox({
    query: { enabled: !!apartment },
  });
  const [editing, setEditing] = useState(false);
  const canViewFlows =
    hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view');
  const canViewDeposits =
    hasPermission(user, 'deposit:view') ||
    hasPermission(user, 'master_lease:view');
  const canManagePeople = hasPermission(user, 'data:purge');
  const canMigrate =
    hasPermission(user, 'import:manage') || hasPermission(user, 'data:export');
  const logout = async () => {
    if (await Dialog.confirm({ content: '确认退出当前账号？' })) {
      signOut();
    }
  };
  if (apartment)
    return (
      <PrimaryPageLayout
        title="管理"
        actions={
          <Button
            className="shrink-0"
            size="small"
            onClick={() => void navigate('/account')}
          >
            个人账号
          </Button>
        }
      >
        <div className="flex items-center gap-3 justify-between rounded-ui-summary p-4 [background:var(--summary-gradient)] [color:var(--summary-ink)]">
          <div className="min-w-0 break-all">
            <strong className="line-clamp-2">{apartment.name}</strong>
            <p className="mt-1 text-ui-meta">
              {apartment.address} · {apartment.role}
            </p>
          </div>
          <Button
            size="small"
            className="shrink-0"
            disabled={busy}
            onClick={switchApartment}
          >
            切换公寓
          </Button>
        </div>
        {!!inbox.data?.data.length && (
          <Link
            className="flex items-center justify-between bg-surface rounded-ui-card p-4"
            to="/my-apartments/invitations"
          >
            待接受邀请 · {inbox.data.data.length}
            <span>查看邀请</span>
          </Link>
        )}
        {hasPendingPayment && (
          <div role="alert" className="card-frame bg-surface p-4">
            <strong>上笔收付款结果待核对</strong>
            <p>请先核对本公寓流水，避免重复收付。</p>
            {canViewFlows ? (
              <BusinessLink
                className="inline-flex min-h-11 items-center"
                to="/payments"
              >
                前往核对
              </BusinessLink>
            ) : (
              <p>请联系有流水权限的成员核对后再切换公寓。</p>
            )}
          </div>
        )}
        <ApartmentMenu />
      </PrimaryPageLayout>
    );
  return (
    <PrimaryPageLayout
      title={moduleLabels.profile}
      actions={
        user && (
          <Button
            size="small"
            className="touch-action-button"
            onClick={() => setEditing(true)}
          >
            <EditSOutline aria-hidden="true" />
            编辑信息
          </Button>
        )
      }
    >
      <ProfileHeader />
      <ProfileSettings />
      {(canViewFlows || canViewDeposits || canMigrate || canManagePeople) && (
        <section>
          <h2 className={styles.heading}>数据管理</h2>
          <List
            className={`continuous-list continuous-list-native ${styles.list}`}
            data-density="compact"
            data-kind="data"
          >
            {canViewFlows && (
              <BusinessLink
                to="/payments"
                className="continuous-list-row text-inherit no-underline"
              >
                <List.Item
                  prefix={<PayCircleOutline className={styles.icon} />}
                  arrow
                >
                  收支流水
                </List.Item>
              </BusinessLink>
            )}
            {canViewDeposits && (
              <List.Item
                className="continuous-list-row"
                prefix={<BillOutline className={styles.icon} />}
                onClick={() => void navigate('/deposits')}
                arrow
              >
                押金台账
              </List.Item>
            )}
            {canManagePeople && (
              <List.Item
                className="continuous-list-row"
                prefix={<UserOutline className={styles.icon} />}
                onClick={() => void navigate('/people')}
                arrow
              >
                租客与房东档案
              </List.Item>
            )}
            {canMigrate && (
              <List.Item
                className="continuous-list-row"
                prefix={<UploadOutline className={styles.icon} />}
                onClick={() => void navigate('/imports/migration')}
              >
                数据迁移
              </List.Item>
            )}
          </List>
        </section>
      )}
      <Button
        size="middle"
        block
        className="touch-action-button text-status-error"
        color="danger"
        fill="outline"
        onClick={() => void logout()}
      >
        <LockOutline aria-hidden="true" />
        退出登录
      </Button>
      {user && (
        <ProfileEditorPopup
          user={user}
          visible={editing}
          onClose={() => setEditing(false)}
        />
      )}
    </PrimaryPageLayout>
  );
}
