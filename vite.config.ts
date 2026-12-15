import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { crx } from "@crxjs/vite-plugin";
import { readFileSync } from 'fs';
import zipPack from 'vite-plugin-zip-pack'
const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf-8'));
const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'))

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
    crx({ manifest }),
    zipPack({
      inDir: 'dist',          // 要压缩的目录
      outDir: '..',            // zip 输出目录（'.' 表示项目根目录）
      outFileName: `${pkg.name}-${pkg.version}.zip` // 生成的压缩包文件名
    })
  ],
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'oflow': 'oflow/dist/oflow.js',
    },
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url))
      },
      output: {
        entryFileNames: 'assets/[name].[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: 'assets/[name].[hash].[ext]',
      }
    }
  },
  optimizeDeps: {
    include: ['vue', 'pinia', 'vue-router', 'oflow']
  },
})
