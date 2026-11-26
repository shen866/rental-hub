import { EditSOutline } from 'antd-mobile-icons';
import styles from './MyPage.module.css';
import { Dialog, Input, List, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useAuthControllerUpdateProfile,
  getAuthControllerGetProfileQueryKey,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { getErrorMessage } from '../lib/format';

/** 更新当前账号姓名并刷新个人中心。 */
export default function ProfileNameItem() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const update = useAuthControllerUpdateProfile();
  const edit = () => {
    let username = user?.username ?? '';
    void Dialog.confirm({
      title: '修改姓名',
      content: (
        <Input
          defaultValue={username}
          maxLength={100}
          onChange={(value) => {
            username = value;
          }}
        />
      ),
      onConfirm: async () => {
        try {
          await update.mutateAsync({ data: { username } });
          await cache.invalidateQueries({
            queryKey: getAuthControllerGetProfileQueryKey(),
          });
        } catch (error) {
          Toast.show(getErrorMessage(error));
          throw error;
        }
      },
    }).catch(() => undefined);
  };
  return (
    <List.Item
      className={styles.settingCard}
      prefix={<EditSOutline className={styles.menuIcon} />}
      onClick={edit}
      arrow
    >
      修改姓名
    </List.Item>
  );
}
