import { useState } from 'react';
import { Amount } from '../../components/business';
import { FormItem, Choice, Flex, TextInput } from '../../components/ui';

/** 换表和回零同时记录旧表终值和新表底数，读数仍填写本月实际示数。 */
export function Transition({
  prefix,
  title,
}: {
  prefix: string;
  title: string;
}) {
  const [kind, set] = useState('');
  return (
    <Flex direction="column" gap="card-gap">
      <FormItem label={title + '变更'}>
        <Choice
          label={title + '变更'}
          name={prefix + 'kind'}
          value={kind}
          onChange={(next) => set(next)}
          options={[
            { value: '', label: '正常' },
            { value: 'REPLACEMENT', label: '换表' },
            { value: 'RESET', label: '回零' },
          ]}
        />
      </FormItem>
      {kind && (
        <>
          <Amount name={prefix + 'old'} min={0} label="旧表终值" />
          <Amount
            name={prefix + 'new'}
            min={0}
            label="新表底数"
            defaultValue={0}
          />
          <TextInput label="变更原因" name={prefix + 'reason'} required />
        </>
      )}
    </Flex>
  );
}
