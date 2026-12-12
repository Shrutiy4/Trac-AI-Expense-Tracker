import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep Windows junction paths stable in workspaces that share installed packages.
  resolve: { preserveSymlinks: true },
})
