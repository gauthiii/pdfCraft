/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#11131A',
        panel: '#1A1D27',
        edge: '#262A38',
        mist: '#8A90A6',
        paper: '#F4F4F0',
        coral: '#FF5C49',
        coralDim: '#E04A38',
        amber: '#FFB454',
        mint: '#3DD9A0',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        lift: '0 12px 40px -12px rgba(0,0,0,0.55)',
        glow: '0 0 0 1px rgba(255,92,73,0.4), 0 8px 30px -8px rgba(255,92,73,0.35)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(8px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        'spin-slow': { to: { transform: 'rotate(360deg)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-up': 'fade-up 0.4s ease-out both',
        'spin-slow': 'spin-slow 1s linear infinite',
      },
    },
  },
  plugins: [],
}
