import { secretsEqual } from './secret.util';

describe('secretsEqual', () => {
  it('相同秘密匹配，不同或缺失秘密不匹配', () => {
    expect(secretsEqual('a-secure-setup-token', 'a-secure-setup-token')).toBe(
      true,
    );
    expect(secretsEqual('wrong', 'a-secure-setup-token')).toBe(false);
    expect(secretsEqual(undefined, 'a-secure-setup-token')).toBe(false);
  });
});
