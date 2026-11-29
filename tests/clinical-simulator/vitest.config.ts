import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/clinical-simulator/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/reports/**'],
    environment: 'node',
  },
})
