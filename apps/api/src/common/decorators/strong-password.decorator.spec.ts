import { validateSync } from 'class-validator';
import { StrongPassword } from './strong-password.decorator';

class PasswordInput {
  @StrongPassword()
  password: string;

  constructor(password: string) {
    this.password = password;
  }
}

describe('StrongPassword', () => {
  it.each(['short1A', 'onlyletterslong', '123456789012345'])(
    '拒绝不符合统一策略的密码 %s',
    (password) => {
      expect(validateSync(new PasswordInput(password))).not.toHaveLength(0);
    },
  );

  it('接受8 位且含字母和数字的密码', () => {
    expect(validateSync(new PasswordInput('short1Aa'))).toHaveLength(0);
  });
});
