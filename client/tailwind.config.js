/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#F7F7F5',
        surface: '#FFFFFF',
        subtle: '#F1F1EE',
        hairline: '#E4E4E0',
        ink: {
          primary: '#141413',
          secondary: '#5C5C57',
          muted: '#8A8A83',
        },
      },
    },
  },
  plugins: [],
};
