import { defineConfig } from 'orval';

export default defineConfig({
  'rental-hub-api': {
    input: { target: '../../apps/api/openapi.json' },
    output: {
      mode: 'tags-split',
      target: './src/generated',
      schemas: './src/generated/models',
      client: 'react-query',
      clean: true,
      prettier: true,
      override: {
        mutator: {
          path: './src/custom-instance.ts',
          name: 'customInstance',
        },
      },
    },
  },
});
