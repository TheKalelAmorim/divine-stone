export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: { mint: { 50: '#ECFDF5', 300: '#6EE7B7', 500: '#10B981', 600: '#059669', 700: '#047857', 800: '#065F46' }, canvas: '#F8FAFC', ink: '#0F172A', line: '#E2E8F0' },
    fontFamily: { display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'] },
  } },
};
