import { useState } from 'react';
import { Form } from 'antd';

export function useModalForm<T extends Record<string, unknown>>() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<T | null>(null);
  const [form] = Form.useForm<T>();

  const isEditMode = editingRecord !== null;

  const openCreate = () => {
    setEditingRecord(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = (record: T) => {
    setEditingRecord(record);
    form.setFieldsValue(record);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingRecord(null);
    form.resetFields();
  };

  return {
    modalOpen,
    editingRecord,
    isEditMode,
    form,
    openCreate,
    openEdit,
    closeModal,
  };
}
