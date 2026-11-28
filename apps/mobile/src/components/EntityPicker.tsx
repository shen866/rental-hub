import ActionButton from './ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import { CheckList, Collapse, Popup } from 'antd-mobile';
import { SearchBar } from './FieldControls';
import { useId, useRef, useState, type ReactNode } from 'react';
import AsyncContent from './AsyncContent';
import FieldTrigger from './FieldTrigger';
import entityPickerStyles from './EntityPicker.module.css';
import layoutStyles from '../styles/layout.module.css';
import popupStyles from '../styles/popup.module.css';

type EntityOption = {
  label: string;
  value: string;
  disabled?: boolean;
  description?: string;
};

/** 用紧凑入口打开可搜索的选择列表，兼容 Form 的数组值。 */
export default function EntityPicker({
  title,
  options,
  value = [],
  onChange,
  placeholder = '请选择',
  searchPlaceholder = `搜索${title}`,
  onSearch,
  groupLabel,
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
  groupLabel?: (option: EntityOption) => string;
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
  const [expanded, setExpanded] = useState<string[]>([]);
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
        [option.label, option.description, groupLabel?.(option)]
          .join(' ')
          .toLocaleLowerCase()
          .includes(keyword.trim().toLocaleLowerCase()),
      );
  const groups = new Map<string, EntityOption[]>();
  if (groupLabel) {
    for (const option of filtered) {
      const label = groupLabel(option);
      const items = groups.get(label);
      if (items) items.push(option);
      else groups.set(label, [option]);
    }
  }
  const search = (next: string) => {
    setKeyword(next);
    if (optionsRef.current) optionsRef.current.scrollTop = 0;
    onSearch?.(next.trim());
  };
  /** 所有分组使用同一份选中值，跨模块或搜索时保留已选项。 */
  function renderOptions(items: EntityOption[]) {
    return (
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
        {items.map((option) => (
          <CheckList.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            description={option.description}
          >
            {option.label}
          </CheckList.Item>
        ))}
      </CheckList>
    );
  }
  return (
    <>
      <FieldTrigger
        variant={triggerVariant}
        placeholder={placeholder}
        aria-label={`${title}：${triggerLabel ?? placeholder}`}
        aria-expanded={visible}
        onClick={() => {
          search('');
          setExpanded([]);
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
              {groupLabel ? (
                <Collapse
                  activeKey={keyword.trim() ? [...groups.keys()] : expanded}
                  onChange={setExpanded}
                >
                  {[...groups].map(([label, items]) => (
                    <Collapse.Panel key={label} title={label}>
                      {renderOptions(items)}
                    </Collapse.Panel>
                  ))}
                </Collapse>
              ) : (
                renderOptions(filtered)
              )}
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
