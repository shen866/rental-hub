import { List } from 'antd-mobile';
import { BusinessLink } from '../../lib/businessRoutes';
import useApartmentMenu from './useApartmentMenu';
import styles from './SettingsMenu.module.css';

/** 各组仅呈现当前公寓可办理的事项，支持直接复制任务链接。 */
export default function ApartmentMenu() {
  const groups = useApartmentMenu();
  return (
    <div className="grid gap-(--section-gap) lg:grid-cols-3">
      {groups.map(({ title, items }) => (
        <section key={title}>
          <h2 className={styles.heading}>{title}</h2>
          <List
            className={'continuous-list continuous-list-native ' + styles.list}
            data-density="compact"
          >
            {items.map(({ path, label, icon: Icon }) => (
              <BusinessLink
                key={path}
                to={path}
                className="continuous-list-row text-inherit no-underline"
              >
                <List.Item prefix={<Icon className={styles.icon} />} arrow>
                  {label}
                </List.Item>
              </BusinessLink>
            ))}
          </List>
        </section>
      ))}
    </div>
  );
}
