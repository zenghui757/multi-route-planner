/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      // 语义色板：值来自 CSS 变量（main.css 中 :root 深色 / html.light 浅色两套），
      // 支持 /透明度 修饰符（rgb(var(--x) / <alpha-value>)）
      colors: {
        base: 'rgb(var(--c-base) / <alpha-value>)',
        panel: 'rgb(var(--c-panel) / <alpha-value>)',
        subtle: 'rgb(var(--c-subtle) / <alpha-value>)',
        strong: 'rgb(var(--c-strong) / <alpha-value>)',
        main: 'rgb(var(--c-main) / <alpha-value>)',
        soft: 'rgb(var(--c-soft) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        faint: 'rgb(var(--c-faint) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        edge: 'rgb(var(--c-edge) / <alpha-value>)'
      }
    }
  },
  plugins: []
};
