/** 就地剔除操作人上的密码散列，避免敏感字段随接口下发 */
export const hidePasswordHash = (
  user?: { passwordHash?: string | null } | null,
): void => {
  if (user) delete user.passwordHash;
};
