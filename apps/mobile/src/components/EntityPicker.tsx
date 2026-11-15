import { Button, CheckList, Popup, SearchBar } from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
import { useId, useState } from 'react';
import AsyncContent from './AsyncContent';

type EntityOption = { label: string; value: string };

/** 用紧凑入口打开可搜索的单选列表，兼容 Form 的数组值。 */
export default function EntityPicker({
  title,
  options,
  value = [],
  onChange,
  placeholder = '请选择',
  clearable = false,
  loading = false,
  error,
  onRetry,
}: {
  title: string;
  options: EntityOption[];
  value?: string[];
  onChange?: (value: string[]) => void;
  placeholder?: string;
  clearable?: boolean;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const [keyword, setKeyword] = useState('');
  const titleId = useId();
  const selected = options.find((option) => option.value === value[0]);
  const filtered = options.filter((option) =>
    option.label
      .toLocaleLowerCase()
      .includes(keyword.trim().toLocaleLowerCase()),
  );
  return (
    <>
      <Button
        className={`entity-picker-trigger${selected ? ' is-selected' : ''}`}
        size="small"
        aria-label={`${title}：${selected?.label ?? placeholder}`}
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={() => {
          setKeyword('');
          setVisible(true);
        }}
      >
        <span>{selected?.label ?? placeholder}</span>
        <DownOutline />
      </Button>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        showCloseButton
        bodyClassName="bottom-sheet-body bottom-sheet-body-list"
        destroyOnClose
      >
        <div
          className="entity-picker-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <h2 id={titleId} className="popup-title">
            {title}
          </h2>
          <SearchBar
            className="mobile-search"
            placeholder={`搜索${title}`}
            value={keyword}
            onChange={setKeyword}
          />
          <div className="entity-picker-options">
            <AsyncContent loading={loading} error={error} onRetry={onRetry}>
              <CheckList
                value={clearable && !value.length ? [''] : value}
                onChange={(next) => {
                  onChange?.(next.map(String).filter(Boolean));
                  setVisible(false);
                }}
              >
                {clearable && (
                  <CheckList.Item value="">{placeholder}</CheckList.Item>
                )}
                {filtered.map((option) => (
                  <CheckList.Item key={option.value} value={option.value}>
                    {option.label}
                  </CheckList.Item>
                ))}
              </CheckList>
              {!filtered.length && (
                <p className="empty-hint picker-empty">
                  {keyword ? '没有匹配的选项' : '暂无可选项'}
                </p>
              )}
            </AsyncContent>
          </div>
        </div>
      </Popup>
    </>
  );
}
