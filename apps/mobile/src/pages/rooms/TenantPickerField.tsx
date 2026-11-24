import ActionButton from '../../components/ActionButton';
import { UserAddOutline } from 'antd-mobile-icons';
import EntityPicker from '../../components/EntityPicker';
import layoutStyles from '../../styles/layout.module.css';

/** 将租客选择与新增入口放在同一行，保持表单的受控值和校验。 */
export default function TenantPickerField({
  options,
  value,
  onChange,
  onCreate,
  loading,
  error,
  onRetry,
}: {
  options: { label: string; value: string }[];
  value?: string[];
  onChange?: (value: string[]) => void;
  onCreate?: () => void;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <div className={layoutStyles.personPickerField}>
      <EntityPicker
        title="租客"
        placeholder="请选择租客"
        options={options}
        value={value}
        onChange={onChange}
        loading={loading}
        error={error}
        onRetry={onRetry}
      />
      {onCreate && (
        <ActionButton
          icon={<UserAddOutline />}
          size="small"
          color="primary"
          fill="none"
          onClick={onCreate}
        >
          新增租客
        </ActionButton>
      )}
    </div>
  );
}
