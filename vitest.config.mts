import { fileURLToPath } from 'node:url';
import { cloudflareTest } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

const srcAlias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig({
  // 根 tsconfig 是 jsx: preserve（Next 自行处理），这里为 vitest 启用 JSX 转换
  oxc: { jsx: 'automatic' },
  test: {
    projects: [
      {
        // D1/workerd 集成测试（库存台账、门禁等服务端 seam）
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            remoteBindings: false,
          }),
        ],
        resolve: { alias: srcAlias },
        test: {
          name: 'workers',
          include: ['test/*.test.ts'],
          setupFiles: ['./test/setup.ts'],
        },
      },
      {
        // DOM 组件测试（React 组件 seam，如嵌套表单事件冒泡）
        resolve: { alias: srcAlias },
        // 根 tsconfig 是 jsx: preserve（Next 自行处理），这里为 vitest 启用 JSX 转换
        oxc: { jsx: 'automatic' },
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['test/dom/**/*.test.tsx'],
        },
      },
    ],
  },
});
