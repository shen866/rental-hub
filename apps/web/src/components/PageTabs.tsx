import type { KeyboardEvent, Ref } from 'react';
import styles from './PageTabs.module.css';

/** 页面导航与内容页签共用分段样式，内容页签支持方向键切换。 */
export default function PageTabs<Key extends string>({
  label,
  items,
  activeKey,
  onChange,
  navigation = false,
  ref,
}: {
  label: string;
  items: readonly { key: Key; title: string }[];
  activeKey?: Key;
  onChange: (key: NoInfer<Key>) => void;
  navigation?: boolean;
  ref?: Ref<HTMLElement>;
}) {
  /** 让键盘焦点与新激活的页签一起移动。 */
  function changeWithKeyboard(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const next = {
      ArrowLeft: (index + items.length - 1) % items.length,
      ArrowRight: (index + 1) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.currentTarget.parentElement
      ?.querySelectorAll('button')
      [next]?.focus();
    onChange(items[next].key);
  }
  return (
    <nav
      ref={ref}
      aria-label={label}
      className={styles.tabs}
      role={navigation ? undefined : 'tablist'}
    >
      {items.map(({ key, title }, index) => (
        <button
          key={key}
          type="button"
          className={styles.tab}
          title={title}
          role={navigation ? undefined : 'tab'}
          aria-current={navigation && key === activeKey ? 'page' : undefined}
          aria-selected={navigation ? undefined : key === activeKey}
          tabIndex={navigation || key === activeKey ? 0 : -1}
          onKeyDown={
            navigation ? undefined : (event) => changeWithKeyboard(event, index)
          }
          onClick={() => onChange(key)}
        >
          {title}
        </button>
      ))}
    </nav>
  );
}
