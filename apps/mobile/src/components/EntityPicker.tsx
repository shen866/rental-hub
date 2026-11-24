import ActionButton from './ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import { CheckList, Popup } from 'antd-mobile';
import { SearchBar } from './FieldControls';
import { useId, useRef, useState, type ReactNode } from 'react';
import AsyncContent from './AsyncContent';
import FieldTrigger from './FieldTrigger';
import entityPickerStyles from './EntityPicker.module.css';
import layoutStyles from '../styles/layout.module.css';
import popupStyles from '../styles/popup.module.css';

type EntityOption = { label: string; value: string; disabled?: boolean };

/** 用紧凑入口打开可搜索的选择列表，兼容 Form 的数组值。 */
export default function EntityPicker({
  title,
  options,
  value = [],
  onChange,
  placeholder = '请选择',
  searchPlaceholder = `搜索${title}`,
  onSearch,
  selectedOption,
  listFooter,
  clearable = false,
  multiple = false,
  triggerVariant,
  loading = false,
  error,
  onRetry,
}: {
  title: string;
  options: EntityOption[];
  value?: string[];
  onChange?: (value: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  onSearch?: (keyword: string) => void;
  selectedOption?: EntityOption;
  listFooter?: ReactNode;
  clearable?: boolean;
  multiple?: boolean;
  triggerVariant?: 'text';
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const [keyword, setKeyword] = useState('');
  const titleId = useId();
  const optionsRef = useRef<HTMLDivElement>(null);
  const selected =
    options.find((option) => option.value === value[0]) ??
    (selectedOption?.value === value[0] ? selectedOption : undefined);
  const triggerLabel = multiple
    ? value.length
      ? `已选 ${value.length} 项`
      : undefined
    : selected?.label;
  const filtered = onSearch
    ? options
    : options.filter((option) =>
        option.label
          .toLocaleLowerCase()
          .includes(keyword.trim().toLocaleLowerCase()),
      );
  const search = (next: string) => {
    setKeyword(next);
    if (optionsRef.current) optionsRef.current.scrollTop = 0;
    onSearch?.(next.trim());
  };
  return (
    <>
      <FieldTrigger
        variant={triggerVariant}
        placeholder={placeholder}
        aria-label={`${title}：${triggerLabel ?? placeholder}`}
        aria-expanded={visible}
        onClick={() => {
          search('');
          setVisible(true);
        }}
      >
        {triggerLabel}
      </FieldTrigger>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        showCloseButton
        bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyList}`}
        destroyOnClose
      >
        <div
          className={entityPickerStyles.entityPickerPanel}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <h2 id={titleId} className={popupStyles.popupTitle}>
            {title}
          </h2>
          <SearchBar
            placeholder={searchPlaceholder}
            value={keyword}
            onChange={search}
          />
          <div
            ref={optionsRef}
            className={entityPickerStyles.entityPickerOptions}
          >
            <AsyncContent loading={loading} error={error} onRetry={onRetry}>
              <CheckList
                multiple={multiple}
                value={clearable && !multiple && !value.length ? [''] : value}
                onChange={(next) => {
                  onChange?.(next.map(String).filter(Boolean));
                  if (!multiple) setVisible(false);
                }}
              >
                {clearable && !multiple && (
                  <CheckList.Item value="">{placeholder}</CheckList.Item>
                )}
                {filtered.map((option) => (
                  <CheckList.Item
                    key={option.value}
                    value={option.value}
                    disabled={option.disabled}
                  >
                    {option.label}
                  </CheckList.Item>
                ))}
              </CheckList>
              {!filtered.length && (
                <p
                  className={`${layoutStyles.emptyHint} ${entityPickerStyles.pickerEmpty}`}
                >
                  {keyword ? '没有匹配的选项' : '暂无可选项'}
                </p>
              )}
            </AsyncContent>
            {listFooter}
          </div>
          {multiple && (
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              onClick={() => setVisible(false)}
            >
              完成（已选 {value.length} 项）
            </ActionButton>
          )}
        </div>
      </Popup>
    </>
  );
}
