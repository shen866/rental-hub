import { Button } from 'antd-mobile';
import { useState } from 'react';
import { EditSOutline } from 'antd-mobile-icons';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import ModuleHeader from '../../layout/ModuleHeader';
import ProfileEditorPopup from './ProfileEditorPopup';
import profileStyles from './ProfileHeader.module.css';

/** 个人中心集中展示当前账号、所属组织与角色。 */
export default function ProfileHeader() {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const setup = useSetupControllerGetStatus();
  const organization = setup.data?.data.organizationName;
  return (
    <>
      <ModuleHeader
        module="profile"
        right={
          user && (
            <Button
              size="small"
              shape="rounded"
              onClick={() => setEditing(true)}
            >
              <EditSOutline aria-hidden="true" />
              编辑信息
            </Button>
          )
        }
      />
      <section className={profileStyles.profileHeader}>
        <div className={profileStyles.profileIdentity}>
          <span className={profileStyles.avatar}>
            {user?.username?.slice(0, 1) ?? '用'}
          </span>
          <div>
            <div className={profileStyles.profileName}>
              <h2>{user?.username ?? '当前用户'}</h2>
              <span>{user?.role?.name ?? '未配置角色'}</span>
            </div>
            <p>登录账号：{user?.account ?? '—'}</p>
            {organization && <p>{organization}</p>}
          </div>
        </div>
      </section>
      {user && (
        <ProfileEditorPopup
          user={user}
          visible={editing}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
