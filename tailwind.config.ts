import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const cor = (nome: string) => `hsl(var(--${nome}) / <alpha-value>)`;

export default {
  // Modo Escuro pela classe `dark` no <html> (o botão do sol/lua), e não pelo tema do aparelho: o padrão é o claro.
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        titulo: ['Archivo', 'Segoe UI', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        // os títulos da vitrine (12/11/2026, desenho da dona): uma letra serifada, só no alto da capa e nos títulos das categorias
        vitrine: ['Playfair Display', 'Georgia', 'serif'],
      },
      colors: {
        border: cor('borda'),
        input: cor('borda-forte'),
        ring: cor('destaque'),
        background: cor('fundo'),
        foreground: cor('tinta'),
        card: { DEFAULT: cor('folha'), foreground: cor('tinta') },
        muted: { DEFAULT: cor('suave'), foreground: cor('tinta-2') },
        fraca: cor('tinta-3'),
        primary: { DEFAULT: cor('destaque'), foreground: cor('sobre-destaque'), forte: cor('destaque-forte') },
        accent: { DEFAULT: cor('destaque-suave'), foreground: cor('destaque-forte') },
        destructive: { DEFAULT: cor('erro'), foreground: cor('sobre-destaque') },
        success: { DEFAULT: cor('ok'), suave: cor('ok-suave') },
        warning: cor('atencao'),
        // a Administração geral (11/11/2026)
        geral: { DEFAULT: cor('geral'), suave: cor('geral-suave'), forte: cor('geral-forte'), foreground: cor('sobre-geral'), regra3: cor('geral-regra3') },
      },
      borderRadius: {
        xl: '20px',
        lg: '16px',
        md: '10px',
        sm: '7px',
      },
      // a sacola que pula ao pôr um produto (11/11/2026): curtas, sem repetir; `motion-safe` nas telas
      keyframes: {
        'sacola-pula': {
          '0%, 100%': { transform: 'translateY(0) rotate(0)' },
          '30%': { transform: 'translateY(-4px) rotate(-8deg)' },
          '55%': { transform: 'translateY(0) rotate(5deg)' },
          '75%': { transform: 'translateY(-1px) rotate(-2deg)' },
        },
        'bolinha-estala': {
          '0%': { transform: 'scale(0.4)', opacity: '0' },
          '55%': { transform: 'scale(1.25)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      animation: {
        'sacola-pula': 'sacola-pula 520ms cubic-bezier(0.34, 1.4, 0.64, 1)',
        'bolinha-estala': 'bolinha-estala 360ms cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
      boxShadow: {
        cartao: '0 1px 2px hsl(var(--sombra) / 0.04), 0 6px 20px -8px hsl(var(--sombra) / 0.08)',
        elevado: '0 2px 4px hsl(var(--sombra) / 0.05), 0 14px 32px -12px hsl(var(--sombra) / 0.16)',
        botao: '0 1px 2px hsl(var(--sombra) / 0.12)',
      },
    },
  },
  plugins: [animate],
} satisfies Config;
