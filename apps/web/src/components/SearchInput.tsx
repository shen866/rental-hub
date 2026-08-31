import { SearchOutlined } from '@ant-design/icons';
import { Input } from 'antd';
import { useId } from 'react';

interface SearchInputProps {
  /** 占位文案 */
  placeholder?: string;
  /** 输入框宽度（px 或任意 CSS 宽度），默认 200 */
  width?: number | string;
  /** 受控值 */
  value?: string;
  defaultValue?: string;
  /** 输入内容变化 */
  onChange?: (value: string) => void;
  /** 回车触发（如顶部搜索跳转） */
  onSearch?: (keyword: string) => void;
}

/**
 * 统一搜索输入框：带放大镜前缀 + 清除按钮，34px 圆角样式。
 * 顶部导航（回车跳转）与列表页筛选（本地过滤）共用，宽度通过 prop 区分。
 */
export default function SearchInput({
  placeholder = '搜索',
  width = 200,
  value,
  defaultValue,
  onChange,
  onSearch,
}: SearchInputProps) {
  const id = useId();
  return (
    <div className="ux-search-input" style={{ width }}>
      <Input
        id={id}
        allowClear
        prefix={<SearchOutlined style={{ color: '#9ca3af', fontSize: 13 }} />}
        placeholder={placeholder}
        value={value}
        defaultValue={defaultValue}
        onChange={(e) => onChange?.(e.target.value)}
        onPressEnter={(e) => {
          const kw = (e.target as HTMLInputElement).value.trim();
          if (kw) onSearch?.(kw);
        }}
      />
    </div>
  );
}
