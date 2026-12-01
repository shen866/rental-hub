import type { Landlord } from '@rental-hub/api-client';
import { RightOutline } from 'antd-mobile-icons';
import { formatDate } from '../../lib/format';
import styles from './LandlordCard.module.css';

/** 整张卡片打开房东档案，收款账号在列表中仅展示尾号。 */
export default function LandlordCard({
  person,
  onOpen,
}: {
  person: Landlord;
  onOpen: () => void;
}) {
  const account = [
    person.bankName,
    person.bankAccount && `尾号 ${person.bankAccount.slice(-4)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <button
      type="button"
      className={styles.card}
      onClick={onOpen}
      aria-label={`查看房东 ${person.name}`}
      aria-haspopup="dialog"
    >
      <span className={styles.header}>
        <span aria-hidden="true" className={styles.avatar}>
          {Array.from(person.name)[0]}
        </span>
        <span className={styles.identity}>
          <strong>{person.name}</strong>
          <span>{person.phone}</span>
        </span>
        <RightOutline aria-hidden="true" />
      </span>
      <span className={styles.details}>
        <span>
          收款账户<strong>{account || '未填写'}</strong>
        </span>
        <span>
          建档时间<strong>{formatDate(person.createdAt)}</strong>
        </span>
      </span>
    </button>
  );
}
