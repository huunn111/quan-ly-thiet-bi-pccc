/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        pccc: {
          red: '#DC2626',
          redDark: '#B91C1C',
          redSoft: '#FEE2E2',
          amber: '#F59E0B',
          amberDark: '#B45309',
          amberSoft: '#FEF3C7',
          green: '#16A34A',
          greenDark: '#15803D',
          greenSoft: '#DCFCE7',
          ink: '#0F172A',
          ink2: '#1E293B',
          ink3: '#334155',
          paper: '#F8FAFC',
          line: '#CBD5E1',
        },
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Helvetica Black EVN"', '"Be Vietnam Pro"', 'system-ui', 'Segoe UI', 'sans-serif'],
        mono: ['"Roboto Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      boxShadow: {
        tag: '0 1px 0 rgba(15,23,42,.08), 0 6px 18px -12px rgba(15,23,42,.35)',
      },
      keyframes: {
        pulseRing: {
          '0%': { boxShadow: '0 0 0 0 rgba(220,38,38,.45)' },
          '100%': { boxShadow: '0 0 0 14px rgba(220,38,38,0)' },
        },
      },
      animation: {
        pulseRing: 'pulseRing 1.4s ease-out infinite',
      },
    },
  },
  plugins: [],
};
