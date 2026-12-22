import {
  useAccountAccessControllerSelf,
  useAccountAccessControllerInbox,
  useAccountAccessControllerChoices,
  authControllerUpdateProfile,
} from '@rental-hub/api-client';
import { useContext } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import type { Selection } from '../../auth/ScopePicker';
import { Entry } from '../../auth/entry';
import {
  Card,
  Grid,
  ListRow,
  Drawer,
  TextInput,
  Button,
} from '../../components/ui';
import { Notice } from '../../components/business';
import { read } from '../../lib/operations';
import { Submit } from './Submit';
import Platform from './Platform';

/** 岗位来自真实成员身份，平台管理独立于公寓组合。 */
export default function Profile({ logout }: { logout: () => void }) {
  const selectScope = useOutletContext<(value: Selection) => void>();
  const open = useContext(Entry),
    nav = useNavigate(),
    { section } = useParams();
  const self = useAccountAccessControllerSelf(),
    choices = useAccountAccessControllerChoices(),
    inbox = useAccountAccessControllerInbox();
  const user = self.data?.data;
  if (!user)
    return (
      <Notice
        error={self.error}
        message="正在读取账号…"
        busy={self.isFetching}
        retry={() => void self.refetch()}
      />
    );
  const close = () => void nav('/profile', { replace: true });
  const exit = () => {
    sessionStorage.removeItem('operating-selection:' + user.id);
    logout();
  };
  return (
    <>
      <Grid>
        <Card>
          <h2>个人账号</h2>
          <ListRow
            title="账号与安全"
            icon="UserCircle"
            description="登录、注册、绑定手机与密码"
            onClick={() => void nav('/profile/security')}
          />
          <ListRow
            title="岗位视角"
            icon="Team"
            description={
              [...new Set(choices.data?.data.map((c) => c.role))].join('、') ||
              '查看已授权岗位'
            }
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
      {section === 'security' ? (
        <Drawer
          title="账号与安全"
          onClose={close}
          footer={<Button onClick={exit}>退出登录</Button>}
        >
          <Card className="tw:[--card-background:var(--account-panel)] tw:text-inverse">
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
          <Submit
            footer
            label="保存"
            done={close}
            save={(f) =>
              authControllerUpdateProfile({ username: read(f, 'username') })
            }
          >
            <TextInput
              label="显示名称"
              name="username"
              defaultValue={user.username}
              required
            />
            <small>
              拥有 {user.owned} 栋公寓 · 加入 {user.joined} 栋公寓
            </small>
          </Submit>
          <ListRow
            title="新建公寓"
            icon="NewBuilding"
            onClick={() => open('create')}
          />
        </Drawer>
      ) : section === 'roles' || section === 'apartments' ? (
        <Drawer
          title={section === 'roles' ? '岗位视角' : '切换公寓'}
          onClose={close}
        >
          {choices.error && <Notice error={choices.error} />}
          {choices.data?.data.map((c) => (
            <ListRow
              key={c.membershipId}
              title={c.name}
              description={(c.isOwner ? '拥有' : '加入') + ' · ' + c.role}
              onClick={() => {
                selectScope({
                  type: 'APARTMENT',
                  id: c.apartmentId,
                  name: c.name,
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
