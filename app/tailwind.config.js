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
        extinguish: {
          '0%': { transform: 'scale(1.15) rotate(-6deg)', opacity: '0' },
          '20%': { transform: 'scale(1) rotate(0deg)', opacity: '1' },
          '70%': { transform: 'scale(1) rotate(0deg)', opacity: '1' },
          '100%': { transform: 'scale(.85)', opacity: '0' },
        },
        spray: {
          '0%': { transform: 'translateX(0) scaleX(.4)', opacity: '0' },
          '25%': { opacity: '.95' },
          '100%': { transform: 'translateX(120px) scaleX(1.4)', opacity: '0' },
        },
        flame: {
          '0%,100%': { transform: 'scaleY(1) skewX(-2deg)' },
          '50%': { transform: 'scaleY(1.18) skewX(3deg)' },
        },
        pulseRing: {
          '0%': { boxShadow: '0 0 0 0 rgba(220,38,38,.45)' },
          '100%': { boxShadow: '0 0 0 14px rgba(220,38,38,0)' },
        },
      },
      animation: {
        extinguish: 'extinguish 1.2s ease-in-out forwards',
        spray: 'spray 1.2s ease-out forwards',
        flame: 'flame .45s ease-in-out infinite',
        pulseRing: 'pulseRing 1.4s ease-out infinite',
      },
    },
  },
  plugins: [],
};
