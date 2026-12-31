import { useState } from 'react';
import { GettingStarted } from './GettingStarted';
import { accountPanelClasses } from './platformShared';
import {
  useAccountAccessControllerSelf,
  useAccountAccessControllerInbox,
  useAccountAccessControllerChoices,
  authControllerUpdateProfile,
  useAuthControllerGetProfile,
} from '@rental-hub/api-client';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { apartmentNames } from '../../auth/apartmentNames';
import type { Selection } from '../../auth/ScopePicker';
import { useEntry } from '../../auth/entry';
import {
  Card,
  Grid,
  ListRow,
  Drawer,
  TextInput,
  Button,
  Empty,
  LoadingState,
} from '../../components/ui';
import { Notice } from '../../components/business';
import { read } from '../../lib/read';
import { Submit } from './Submit';
import Platform from './Platform';

/** 岗位来自真实成员身份，平台管理独立于公寓组合。 */
export default function Profile({ logout }: { logout: () => void }) {
  const [guide, showGuide] = useState(false);
  const selectScope = useOutletContext<(value: Selection) => void>();
  const open = useEntry(),
    nav = useNavigate(),
    { section } = useParams();
  const profile = useAuthControllerGetProfile({
    query: { enabled: section === 'account' },
  });
  const self = useAccountAccessControllerSelf(),
    choices = useAccountAccessControllerChoices(),
    inbox = useAccountAccessControllerInbox();
  const user = self.data?.data;
  if (!user)
    return self.error ? (
      <Notice
        error={self.error}
        busy={self.isFetching}
        retry={() => void self.refetch()}
      />
    ) : (
      <LoadingState>正在读取账号…</LoadingState>
    );
  const display = apartmentNames(choices.data?.data ?? []);
  const close = () => void nav('/profile', { replace: true });
  const exit = () => {
    sessionStorage.removeItem('operating-selection:' + user.id);
    logout();
  };
  return (
    <>
      <Grid columns={1} className="tw:mx-auto tw:w-full tw:max-w-3xl">
        <Card>
          <h2>个人账号</h2>
          <ListRow
            title="账号与安全"
            icon="UserCircle"
            description="修改密码、绑定手机与切换账号"
            onClick={() => void nav('/profile/security')}
          />
          <ListRow
            title="岗位视角"
            icon="Team"
            description="查看岗位并切换公寓"
            onClick={() => void nav('/profile/roles')}
          />
          <ListRow
            title={user.username}
            icon="EditS"
            description="编辑个人信息"
            onClick={() => void nav('/profile/account')}
          />
          <ListRow
            title="公寓管理"
            icon="Home"
            description="拥有与加入的公寓"
            onClick={() => void nav('/apartments')}
          />
          <ListRow
            title="公寓组合"
            icon="Layers"
            description="管理常用的公寓组合"
            onClick={() => void nav('/apartment-groups')}
          />
          <ListRow
            title="加入公寓"
            icon="Mail"
            description="邀请通知"
            tail={inbox.data?.data.length || undefined}
            onClick={() => open('join')}
          />
          <ListRow
            title="新手引导"
            icon="Book"
            description="了解如何新建或加入公寓"
            onClick={() => showGuide(true)}
          />
        </Card>
        {user.grants.length > 0 && (
          <Card>
            <h2>系统</h2>
            <ListRow
              icon="Config"
              title="系统管理"
              description="角色、配额和短信设置"
              onClick={() => void nav('/profile/system')}
            />
          </Card>
        )}
      </Grid>
      {guide && (
        <Drawer title="新手引导" onClose={() => showGuide(false)}>
          <GettingStarted
            invited={!!inbox.data?.data.length}
            onStart={(path) => {
              showGuide(false);
              open(path);
            }}
          />
        </Drawer>
      )}
      {section === 'security' ? (
        <Drawer
          title="账号与安全"
          onClose={close}
          footer={<Button onClick={exit}>退出登录</Button>}
        >
          <Card className={accountPanelClasses}>
            <strong>{user.username}</strong>
            <p>{user.account.replace(/^(\d{3})\d{4}/, '$1****')}</p>
          </Card>
          <ListRow title="修改密码" onClick={() => open('password')} />
          <ListRow
            title="绑定或更换手机"
            description={user.smsRegistered ? '已绑定' : '未绑定'}
            onClick={() => open('bind')}
          />
          <ListRow
            title="切换登录账号"
            description="退出当前会话并重新登录"
            onClick={exit}
          />
        </Drawer>
      ) : section === 'account' ? (
        <Drawer title="个人账号" onClose={close}>
          {profile.data?.status !== 200 ? (
            profile.isError ? (
              <Notice
                error={profile.error}
                retry={() => void profile.refetch()}
              />
            ) : (
              <LoadingState>正在读取个人信息…</LoadingState>
            )
          ) : (
            <Submit
              footer
              label="保存"
              done={close}
              save={(f) =>
                authControllerUpdateProfile({
                  username: read(f, 'username'),
                  phone: read(f, 'phone') || null,
                })
              }
            >
              <TextInput
                label="显示名称"
                name="username"
                defaultValue={user.username}
                required
              />
              <TextInput
                label="联系电话"
                name="phone"
                type="tel"
                defaultValue={profile.data.data.phone ?? ''}
                maxLength={11}
                pattern="1[3-9][0-9]{9}"
              />
              <small>
                联系电话仅用于联系，更换登录手机号请前往账号与安全。
              </small>
              <small>
                拥有 {user.owned} 栋公寓 · 加入 {user.joined} 栋公寓
              </small>
            </Submit>
          )}
        </Drawer>
      ) : section === 'roles' || section === 'apartments' ? (
        <Drawer
          title={section === 'roles' ? '岗位视角' : '切换公寓'}
          onClose={close}
        >
          <small>选择公寓后进入该公寓的工作台，按当前岗位权限办理业务。</small>
          {choices.error ? (
            <Notice
              error={choices.error}
              busy={choices.isFetching}
              retry={() => void choices.refetch()}
            />
          ) : !choices.data ? (
            <LoadingState>正在读取岗位…</LoadingState>
          ) : !choices.data.data.length ? (
            <Empty>暂无可切换的公寓，可新建公寓或接受邀请。</Empty>
          ) : null}
          {choices.data?.data.map((c) => (
            <ListRow
              key={c.membershipId}
              title={c.name}
              description={
                <>
                  {c.addressDetail}
                  <span className="tw:block">
                    {c.isOwner ? '所有者' : '岗位 · ' + c.role}
                  </span>
                </>
              }
              onClick={() => {
                selectScope({
                  type: 'APARTMENT',
                  id: c.apartmentId,
                  name: display(c),
                });
                void nav('/');
              }}
            />
          ))}
        </Drawer>
      ) : section &&
        !['bind', 'password', 'join', 'create'].includes(section) ? (
        <Platform user={user} section={section} close={close} logout={exit} />
      ) : null}
    </>
  );
}
