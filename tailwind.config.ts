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
        geral: { DEFAULT: cor('geral'), suave: cor('geral-suave'), forte: cor('geral-forte'), foreground: cor('sobre-geral') },
      },
      borderRadius: {
        xl: '20px',
        lg: '16px',
        md: '10px',
        sm: '7px',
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
