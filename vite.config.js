import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [vue()],
    // 相对路径，便于构建产物直接打开
    base: './',
    // 把高德 Key 注入为编译时常量；运行时可用 localStorage 覆盖（见 core/config.js）
    define: {
      __AMAP_JS_KEY__: JSON.stringify(env.VITE_AMAP_JS_KEY || ''),
      __AMAP_SECURITY_CODE__: JSON.stringify(env.VITE_AMAP_SECURITY_CODE || ''),
      __AMAP_WEB_KEY__: JSON.stringify(env.VITE_AMAP_WEB_KEY || '')
    },
    server: {
      port: 5173,
      open: false
    }
  };
});
