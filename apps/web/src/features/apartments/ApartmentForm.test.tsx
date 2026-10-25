import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import ApartmentForm from './ApartmentForm';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal()),
  useApartmentsControllerCreate: vi.fn(),
}));

const mutate = vi.fn();

beforeEach(() => {
  mutate.mockReset();
  vi.mocked(useApartmentsControllerCreate).mockReturnValue({
    mutate,
    isPending: false,
  } as unknown as ReturnType<typeof useApartmentsControllerCreate>);
});

function renderForm() {
  return render(<ApartmentForm open onClose={vi.fn()} onSaved={vi.fn()} />);
}

describe('公寓表单', () => {
  it('必填校验失败时在字段旁提示且不调用接口', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: '创建公寓' }));

    expect(await screen.findByText('请输入公寓名称')).toBeInTheDocument();
    expect(screen.getByText('请输入详细地址')).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('通过数字控件提交整数楼层', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByPlaceholderText('例如：云栖里'), '云栖里');
    await user.type(
      screen.getByRole('textbox', { name: /详细地址/ }),
      '测试路 1 号',
    );
    const floors = screen.getByRole('spinbutton');
    await user.clear(floors);
    await user.type(floors, '3');
    await user.click(screen.getByRole('button', { name: '创建公寓' }));

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith({
        data: { name: '云栖里', address: '测试路 1 号', floors: 3 },
      }),
    );
  });
});
