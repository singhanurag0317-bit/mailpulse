import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      borderRadius: { lg: '6px', xl: '6px', '2xl': '8px' },
      fontFamily: {
        sans: ['var(--font-inter)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        panel: 'var(--bg-panel)',
        elevated: 'var(--bg-elevated)',
        line: 'var(--border-line)',
        ink: 'var(--text-ink)',
        muted: 'var(--text-muted)',
        accent: 'var(--accent)',
      },
    },
  },
  plugins: [],
};

export default config;
