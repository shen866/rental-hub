import { Button, Empty, List, Popup, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeaseContractsControllerRemove,
  useLeaseContractsControllerUpload,
  type LeaseContractResponseDto,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import { date, errorMessage } from '../../lib/format';
import ContractImage from './ContractImage';

/** 完成合同照片上传、鉴权预览与删除，并刷新租约详情中的档案数量。 */
export default function LeaseContracts({
  leaseId,
  contracts,
  open,
  onClose,
  onChanged,
}: {
  leaseId: string;
  contracts: LeaseContractResponseDto[];
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [side, setSide] = useState<string[]>(['TENANT']);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<LeaseContractResponseDto | null>(null);
  const [deleting, setDeleting] = useState<LeaseContractResponseDto | null>(
    null,
  );
  const upload = useLeaseContractsControllerUpload({
    mutation: {
      onSuccess() {
        Toast.show('合同照片已上传');
        setFile(null);
        onChanged();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const remove = useLeaseContractsControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('合同照片已删除');
        setDeleting(null);
        onChanged();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const submit = () => {
    if (!file) {
      Toast.show('请选择合同照片');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      Toast.show('照片不能超过 10 MB');
      return;
    }
    upload.mutate({
      leaseId,
      data: { file },
      params: { side: side[0] as 'TENANT' | 'LANDLORD' },
    });
  };
  return (
    <Popup
      visible={open}
      onMaskClick={onClose}
      className="form-popup"
      bodyClassName="form-popup-body"
    >
      <div className="popup-title">
        <div>
          <span>CONTRACT</span>
          <h2>合同照片</h2>
        </div>
        <Button fill="none" onClick={onClose}>
          关闭
        </Button>
      </div>
      <Can permission={PERMISSIONS.leaseManage}>
        <Selector
          options={[
            { label: '租客侧', value: 'TENANT' },
            { label: '房东侧', value: 'LANDLORD' },
          ]}
          value={side}
          onChange={setSide}
        />
        <input
          aria-label="合同照片"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <Button
          block
          color="primary"
          loading={upload.isPending}
          onClick={submit}
        >
          上传照片
        </Button>
      </Can>
      {contracts.length ? (
        <List>
          {contracts.map((contract) => (
            <List.Item
              key={contract.id}
              description={`${contract.side === 'LANDLORD' ? '房东侧' : '租客侧'} · ${date(contract.createdAt)}`}
              onClick={() => setPreview(contract)}
              extra={
                <Can permission={PERMISSIONS.leaseManage}>
                  <Button
                    size="mini"
                    color="danger"
                    fill="none"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDeleting(contract);
                    }}
                  >
                    删除
                  </Button>
                </Can>
              }
            >
              {contract.originalName}
            </List.Item>
          ))}
        </List>
      ) : (
        <Empty description="暂未上传合同照片" />
      )}
      <Popup visible={!!preview} onMaskClick={() => setPreview(null)}>
        {preview && (
          <ContractImage
            leaseId={leaseId}
            contractId={preview.id}
            alt={preview.originalName}
          />
        )}
      </Popup>
      <ConfirmSheet
        open={!!deleting}
        title="删除合同照片"
        description="删除后原图不可恢复。"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting && remove.mutate({ leaseId, contractId: deleting.id })
        }
      />
    </Popup>
  );
}
