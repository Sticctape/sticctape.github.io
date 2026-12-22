import { defineConfig } from 'vitest/config';

// Unit tests for the plain TypeScript in src/lib. They run in Node with no browser and no API.
export default defineConfig({ test: { environment: 'node', include: ['test/**/*.test.ts'] } });
