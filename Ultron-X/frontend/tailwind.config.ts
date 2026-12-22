import type { Config } from 'tailwindcss'
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: 'var(--surface)',
        soft: 'var(--sub)',
        quiet: 'var(--secondary)',
        action: 'var(--blue)',
        rule: 'var(--line)',
      },
      borderRadius: { control: '12px', panel: '24px' },
      boxShadow: { panel: 'var(--elevation)' },
    },
  },
} satisfies Config
