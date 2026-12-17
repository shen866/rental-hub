import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import {
  AddOutline,
  UserOutline,
  EditSOutline,
  LockOutline,
  PhonebookOutline,
} from 'antd-mobile-icons';
import { useState } from 'react';
import { Button, Dialog, List } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import { maskPhone } from '../../lib/format';
import ProfileEditorPopup from '../settings/ProfileEditorPopup';
import useApartmentAccess from './useApartmentAccess';

/** 账号资料与密码由本人管理，不要求平台资格或公寓成员身份。 */
export default function AccountPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [editing, setEditing] = useState(false);
  const { self: access, busy, atLimit, startCreation } = useApartmentAccess();
  const self = access.data?.data;
  const status = useSetupControllerGetStatus();
  return (
    <DetailPageLayout title="个人账号" back="/my-apartments">
      <div className="page-sections w-full min-w-0 mx-auto max-w-155">
        <section className="card-frame bg-surface p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-full text-primary bg-surface-info text-2xl">
              <UserOutline aria-hidden="true" />
            </span>
            <div className="min-w-0 break-all">
              <h2>{user?.username}</h2>
              <p className="supporting-text mt-1">
                {user?.smsRegistered ? '手机号' : '待绑定账号'} ·{' '}
                {maskPhone(user?.account)}
              </p>
              {self && (
                <p className="supporting-text mt-1">
                  系统角色 ·{' '}
                  {self.grants.includes('admin')
                    ? '系统管理员'
                    : self.roleNames.join('、') || '普通用户'}
                </p>
              )}
            </div>
          </div>
          {self && (
            <div className="mt-4 border-0 border-t border-solid border-line pt-3">
              <div className="flex flex-wrap items-center gap-3">
                <dl className="m-0 flex flex-1 flex-wrap gap-2">
                  <div className="flex-auto whitespace-nowrap">
                    <dt className="metric-label">拥有公寓</dt>
                    <dd className="metric-value m-0 tabular-nums">
                      {self.owned.toLocaleString()} /{' '}
                      {self.apartments < 0
                        ? '不限'
                        : self.apartments.toLocaleString()}
                    </dd>
                  </div>
                  <div className="flex-auto whitespace-nowrap">
                    <dt className="metric-label">加入公寓</dt>
                    <dd className="metric-value m-0 tabular-nums">
                      {self.joined.toLocaleString()} 套
                    </dd>
                  </div>
                </dl>
                <Button
                  size="small"
                  color="primary"
                  fill="outline"
                  className="brand-foreground touch-action-button whitespace-nowrap"
                  disabled={busy || atLimit}
                  onClick={startCreation}
                >
                  <AddOutline aria-hidden="true" /> 新建公寓
                </Button>
              </div>
              {atLimit && (
                <p className="supporting-text mt-2">
                  已达拥有上限，如需增加请联系系统管理员
                </p>
              )}
            </div>
          )}
        </section>
        <List className="card-frame overflow-hidden">
          <List.Item
            arrow
            prefix={
              <EditSOutline
                className="text-primary text-xl"
                aria-hidden="true"
              />
            }
            onClick={() => setEditing(true)}
          >
            个人资料
          </List.Item>
          <List.Item
            arrow
            prefix={
              <LockOutline
                className="text-primary text-xl"
                aria-hidden="true"
              />
            }
            onClick={() => void navigate('/account/password')}
          >
            修改密码
          </List.Item>
          {status.data?.data.smsEnabled && (
            <List.Item
              arrow
              prefix={
                <PhonebookOutline
                  className="text-primary text-xl"
                  aria-hidden="true"
                />
              }
              onClick={() => void navigate('/account/phone')}
            >
              <span
                className={
                  user?.smsRegistered
                    ? undefined
                    : 'font-semibold text-brand-ink'
                }
              >
                {user?.smsRegistered ? '更换手机号' : '绑定手机号'}
              </span>
            </List.Item>
          )}
        </List>
        <p className="supporting-text">资料和密码对你加入的所有公寓生效。</p>
        <Button
          block
          color="danger"
          fill="none"
          onClick={async () => {
            if (await Dialog.confirm({ content: '确认退出当前账号？' }))
              signOut();
          }}
        >
          退出登录
        </Button>
      </div>
      {user && (
        <ProfileEditorPopup
          user={user}
          visible={editing}
          onClose={() => setEditing(false)}
        />
      )}
    </DetailPageLayout>
  );
}
