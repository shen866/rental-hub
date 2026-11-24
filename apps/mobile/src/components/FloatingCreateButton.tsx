import { AddOutline } from 'antd-mobile-icons';
import ActionButton from './ActionButton';
import styles from './FloatingCreateButton.module.css';

/** 按钮固定在当前视口底部，并在列表末尾预留操作空间。 */
export default function FloatingCreateButton({
  children,
  onClick,
}: {
  children: string;
  onClick: () => void;
}) {
  return (
    <div className={styles.space}>
      <ActionButton
        className={styles.button}
        icon={<AddOutline />}
        color="primary"
        shape="rounded"
        onClick={onClick}
      >
        {children}
      </ActionButton>
    </div>
  );
}
