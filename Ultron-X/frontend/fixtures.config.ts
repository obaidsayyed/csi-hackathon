import { defineConfig } from '@playwright/test'
import base from './playwright.config'
export default defineConfig({
  ...base,
  testMatch: '**/comparison.fixture.ts',
  webServer: {
    ...(base.webServer as { command: string; url: string }),
    command: (base.webServer as { command: string }).command.replace(
      'browser_server.py',
      'transcript_server.py',
    ),
  },
})
