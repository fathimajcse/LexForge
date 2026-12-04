/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#f4f7fb',
          100: '#e5edf6',
          200: '#c8dbee',
          300: '#9fc0e0',
          400: '#6fa0cf',
          500: '#4a83bd',
          600: '#3568a0',
          700: '#2b5482',
          800: '#24466b',
          900: '#16283f',
        },
        accent: {
          500: '#1a6fb5',
          600: '#155a92',
        },
      },
      fontFamily: {
        sans: ['"Source Sans 3"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        heading: ['"Libre Franklin"', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
