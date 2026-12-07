/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#07111E',
          900: '#0F1E33',
          800: '#1B314F',
          700: '#2A466C',
        },
        teal: {
          50: '#F0FDFA',
          100: '#CCFBF1',
          500: '#14B8A6',
          600: '#0D9488',
          700: '#0F766E',
        },
        porcelain: {
          50: '#FFFFFF',
          100: '#F8FAFD',
          200: '#EEF3F8',
          300: '#E2E9F2',
          400: '#CBD6E4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        'skeuo-card':
          'inset 0 1px 0 rgba(255, 255, 255, 0.95), 0 1px 2px rgba(15, 23, 42, 0.06), 0 10px 24px -10px rgba(15, 23, 42, 0.09)',
        'skeuo-card-hover':
          'inset 0 1px 0 rgba(255, 255, 255, 1), 0 2px 4px rgba(15, 23, 42, 0.08), 0 14px 28px -10px rgba(13, 148, 136, 0.14)',
        'skeuo-inset':
          'inset 0 2px 5px rgba(15, 23, 42, 0.06), inset 0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 0 rgba(255, 255, 255, 0.9)',
        'skeuo-btn':
          'inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 1px 2px rgba(15, 23, 42, 0.08), 0 3px 6px -2px rgba(15, 23, 42, 0.08)',
        'skeuo-btn-primary':
          'inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 2px 4px rgba(13, 148, 136, 0.28), 0 6px 14px -4px rgba(13, 148, 136, 0.35)',
        'skeuo-pressed':
          'inset 0 2px 4px rgba(15, 23, 42, 0.14)',
      },
    },
  },
  plugins: [],
}
