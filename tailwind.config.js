/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // Efeitos de "passar o mouse" só em computador (no celular causavam
  // elementos pulando ao rolar a tela).
  future: { hoverOnlyWhenSupported: true },
  content: [
    './index.html',
    './*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './context/**/*.{ts,tsx}',
    './hooks/**/*.{ts,tsx}',
    './utils/**/*.{ts,tsx}',
    './services/**/*.{ts,tsx}',
    './mobile/**/*.{ts,tsx}',
  ],
  theme: { extend: {} },
  plugins: [],
};
