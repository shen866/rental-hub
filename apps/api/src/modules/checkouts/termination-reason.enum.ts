/** 退租发起方式；仅固定租期内单方退租构成违约。 */
export enum TerminationReason {
  TENANT = 'TENANT',
  LANDLORD = 'LANDLORD',
  MUTUAL = 'MUTUAL',
}
