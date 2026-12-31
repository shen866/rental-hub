import type { SmsChannelDto } from '@rental-hub/api-client';

export type SmsFields = Pick<
  SmsChannelDto,
  'url' | 'header' | 'method' | 'params' | 'successPath' | 'successValue'
>;

export const signaturePlaceholder = '【请填写签名】';
const message =
  signaturePlaceholder + '您的验证码是{code}，{minutes}分钟内有效。';

/** 仅在表单中使用。保存时只提交可编辑字段，通道不引用预设。 */
export const smsPresets = [
  {
    title: 'Spug',
    website: 'https://push.spug.cc/',
    description: '支持短信等多渠道的消息推送工具',
    credentialLabel: '模板编码',
    notes: [
      ['to', '接收短信的手机号'],
      ['code', '本次验证码'],
      ['number', '验证码有效期（分钟）'],
    ],
    fields: {
      method: 'GET',
      url: 'https://push.spug.cc/sms/{secret}',
      header: '',
      params: JSON.stringify({
        to: '{phone}',
        code: '{code}',
        number: '{minutes}',
      }),
      successPath: 'code',
      successValue: '200',
    },
  },
  {
    title: '云片',
    website: 'https://www.yunpian.com/',
    description: '提供验证码、通知和国际短信服务',
    credentialLabel: 'API Key',
    notes: [
      ['apikey', '使用上方 API Key'],
      ['mobile', '接收短信的手机号'],
      ['text', '替换签名，按已审核模板填写正文，保留验证码变量'],
    ],
    fields: {
      url: 'https://sms.yunpian.com/v2/sms/single_send.json',
      method: 'FORM',
      header: '',
      params: JSON.stringify({
        apikey: '{secret}',
        mobile: '{phone}',
        text: message,
      }),
      successPath: 'code',
      successValue: '0',
    },
  },
  {
    title: '聚合数据',
    website: 'https://www.juhe.cn/',
    description: '提供短信和数据查询服务的 API 平台',
    credentialLabel: '应用 Key',
    notes: [
      ['key', '使用上方应用 Key'],
      ['mobile', '接收短信的手机号'],
      ['tpl_id', '填写审核通过的模板 ID'],
      ['tpl_value', '按模板修改 #code# 变量名，系统自动编码'],
    ],
    fields: {
      url: 'https://v.juhe.cn/sms/send',
      method: 'FORM',
      header: '',
      params: JSON.stringify({
        key: '{secret}',
        mobile: '{phone}',
        tpl_id: '',
        tpl_value: '#code#={code}',
      }),
      successPath: 'error_code',
      successValue: '0',
    },
  },
  {
    title: 'SUBMAIL',
    website: 'https://www.mysubmail.com/',
    description: '集短信、邮件和语音于一体的云通信平台',
    credentialLabel: 'AppKey',
    notes: [
      ['appid', '填写短信应用的 AppID'],
      ['signature', '普通授权使用上方 AppKey'],
      ['to', '接收短信的手机号'],
      ['content', '替换签名，按已审核模板填写正文，保留验证码变量'],
    ],
    fields: {
      url: 'https://api-v4.mysubmail.com/sms/send.json',
      method: 'JSON',
      header: '',
      params: JSON.stringify({
        appid: '',
        signature: '{secret}',
        to: '{phone}',
        content: message,
      }),
      successPath: 'status',
      successValue: 'success',
    },
  },
] satisfies {
  title: string;
  description: string;
  website: string;
  credentialLabel: string;
  notes: string[][];
  fields: SmsFields;
}[];
export type SmsPreset = (typeof smsPresets)[number];
