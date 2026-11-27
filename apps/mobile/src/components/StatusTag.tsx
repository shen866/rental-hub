import { Tag } from 'antd-mobile';
import { mobileStatusColor } from '../lib/status-color';
import statusStyles from './StatusTag.module.css';

type StatusTagProps = {
  status: string;
  label: string;
  className?: string;
};

export default function StatusTag({
  status,
  label,
  className = '',
}: StatusTagProps) {
  return (
    <Tag
      className={`${statusStyles.statusTag} ${className}`}
      color={mobileStatusColor(status)}
      fill="outline"
    >
      {label ?? status}
    </Tag>
  );
}
