import { defineConfig } from '@playwright/test'
const python =
  process.env.R5_TEST_PYTHON ||
  (process.platform === 'win32' ? '../backend/.venv/Scripts/python.exe' : '../backend/.venv/bin/python')
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 100000,
  workers: 1,
  expect: { timeout: 18000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4199',
    viewport: { width: 390, height: 844 },
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    },
  },
  webServer: {
    command: '"' + python + '" ../integration-tests/browser_server.py',
    url: 'http://127.0.0.1:4199/api/v1/health',
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGINT', timeout: 5000 },
  },
})
