import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['src/**/*.test.js', 'tests/**/*.test.js'],
        coverage: { enabled: false, provider: 'v8', reporter: ['text'] },
        testTimeout: 20000,
    },
});
