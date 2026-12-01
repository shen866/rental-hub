import { useState } from 'react';
import { EditSOutline } from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import ProfileEditorPopup from './ProfileEditorPopup';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import profileStyles from './ProfileHeader.module.css';

/** 个人中心集中展示当前账号、所属组织与角色。 */
export default function ProfileHeader() {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const setup = useSetupControllerGetStatus();
  const organization = setup.data?.data.organizationName;
  return (
    <header className={profileStyles.profileHeader}>
      <div className={profileStyles.profileIdentity}>
        <span className={profileStyles.avatar}>
          {user?.username?.slice(0, 1) ?? '用'}
        </span>
        <div>
          <div className={profileStyles.profileName}>
            <h1>{user?.username ?? '当前用户'}</h1>
            <span>{user?.role?.name ?? '未配置角色'}</span>
          </div>
          <p>登录账号：{user?.account ?? '—'}</p>
          {organization && <p>{organization}</p>}
        </div>
      </div>
      {user && (
        <>
          <ActionButton
            className={profileStyles.editButton}
            size="small"
            shape="rounded"
            icon={<EditSOutline />}
            onClick={() => setEditing(true)}
          >
            编辑信息
          </ActionButton>
          <ProfileEditorPopup
            user={user}
            visible={editing}
            onClose={() => setEditing(false)}
          />
        </>
      )}
    </header>
  );
}
