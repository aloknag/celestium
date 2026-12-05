import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

import { GPU_BY_DEFAULT } from './src/lib/glDefault'
import { gpuPreload } from './vite-plugins/gpuPreload'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Celestium OS',
        short_name: 'Celestium',
        theme_color: '#050505',
        background_color: '#050505',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'vite.svg', // Replace with a cool orb icon later
            sizes: '192x192',
            type: 'image/svg+xml'
          }
        ]
      }
    }),
    // preload hints for the GPU sky's first view, only once it is the default
    ...(GPU_BY_DEFAULT ? [gpuPreload()] : []),
  ],
  server: {
    allowedHosts: true
  }
})
