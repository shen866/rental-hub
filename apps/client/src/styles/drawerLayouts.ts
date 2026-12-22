import { clsx } from 'clsx';
import styles from './drawerLayouts.module.css';

export const pickerLayout = styles.pickerLayout;

/** 公寓信息、邀请和拿房合同共用宽抽屉。 */
export const adminDrawerClasses = clsx(
  styles.admin,
  'tw:[--drawer-width:min(var(--admin-width),100%)] tw:sheet:[--drawer-max-height:94dvh]',
);
