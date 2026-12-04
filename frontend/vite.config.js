import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const apiTarget = process.env.VITE_API_TARGET || 'http://localhost:5000'

function auditoriaPwaVersionPlugin() {
  let resolvedOutDir = 'dist'
  return {
    name: 'auditoria-pwa-version',
    apply: 'build',
    configResolved(config) {
      resolvedOutDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const swPath = path.join(resolvedOutDir, 'sw.js')
      if (!fs.existsSync(swPath)) return

      const hash = crypto.createHash('sha256')
      const assetsDir = path.join(resolvedOutDir, 'assets')
      if (fs.existsSync(assetsDir)) {
        const assetFiles = fs.readdirSync(assetsDir).sort()
        assetFiles.forEach((f) => hash.update(f))
      }
      const indexPath = path.join(resolvedOutDir, 'index.html')
      if (fs.existsSync(indexPath)) {
        hash.update(fs.readFileSync(indexPath))
      }

      const buildVersion = hash.digest('hex').slice(0, 12)
      const original = fs.readFileSync(swPath, 'utf8')
      const stamped = original.replace('__AUDITORIA_SW_VERSION__', buildVersion)
      fs.writeFileSync(swPath, stamped, 'utf8')
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), auditoriaPwaVersionPlugin()],
server: {
  host: '0.0.0.0',
  // Allow any Cloudflare quick-tunnel URL (optional mobile testing)
  allowedHosts: ['.trycloudflare.com'],
  proxy: {
    '/api': {
      target: apiTarget,
      changeOrigin: true,
    },
    '/uploads': {
      target: apiTarget,
      changeOrigin: true,
    },
  },
},
  preview: {
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/uploads': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
})
