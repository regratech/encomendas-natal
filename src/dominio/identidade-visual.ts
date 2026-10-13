/**
 * Identidade visual do buffet (etapa 2): o logo próprio e um conjunto de cores escolhido entre os que o sistema oferece.
 * Segue a lógica dos conjuntos de cores do Gerador de Cardápios (paletas com nome, prontas para escolher), mas aqui o
 * conjunto troca só as cores de DESTAQUE do app (botão principal, links, selos, foco); fundo, folhas, texto e as cores
 * de situação (verde, vermelho) continuam os mesmos, para as telas não perderem a leitura.
 *
 * Não há cor livre nesta etapa: só os conjuntos daqui, e todos passam na conferência de contraste (`problemasDeContraste`,
 * WCAG AA, 4,5:1 para texto), no tema claro e no escuro. O servidor recusa um conjunto que não esteja nesta lista.
 */
import { lerDataUrl } from './cadastro-de-produto';

/** Uma cor em HSL, como o CSS do app guarda: "36 76% 42%" (matiz, saturação, luminosidade). */
export type Hsl = string;

/** As variáveis CSS que um conjunto define (as mesmas de `index.css`, que o Tailwind lê como primary, accent e ring). */
export interface CoresDeDestaque {
  /** `--destaque`: botão principal, anel de foco, bordas ativas (primary, ring). */
  destaque: Hsl;
  /** `--destaque-forte`: botão principal com o mouse em cima, links e textos de destaque (primary-forte, accent-foreground). */
  destaqueForte: Hsl;
  /** `--destaque-suave`: fundo de selos, avisos e do item escolhido (accent). */
  destaqueSuave: Hsl;
  /** `--sobre-destaque`: o texto em cima do botão principal (e do botão vermelho, que usa a mesma variável). */
  sobreDestaque: Hsl;
}

export interface ConjuntoDeCores {
  id: string;
  nome: string;
  claro: CoresDeDestaque;
  escuro: CoresDeDestaque;
}

/**
 * Os conjuntos oferecidos. "Ocre" é o padrão: o ocre de sempre, com o botão principal um pouco mais escuro do que era
 * (36 76% 42% dava 3,5:1 com o texto branco; agora passa de 4,5:1). No tema escuro o ocre continua igual ao que era.
 * "Verde Oliva" e "Vinho" vêm das paletas do Gerador de Cardápios (#5e6f3a e #8a2f3b).
 */
export const CONJUNTOS_DE_CORES: readonly ConjuntoDeCores[] = [
  {
    id: 'ocre',
    nome: 'Ocre',
    claro: { destaque: '36 76% 35%', destaqueForte: '35 84% 31%', destaqueSuave: '40 78% 94%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '37 74% 57%', destaqueForte: '38 85% 66%', destaqueSuave: '38 50% 15%', sobreDestaque: '36 69% 6%' },
  },
  {
    id: 'verde-oliva',
    nome: 'Verde Oliva',
    claro: { destaque: '79 31% 33%', destaqueForte: '80 36% 25%', destaqueSuave: '75 38% 92%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '78 36% 58%', destaqueForte: '77 44% 68%', destaqueSuave: '79 28% 15%', sobreDestaque: '80 40% 6%' },
  },
  {
    id: 'vinho',
    nome: 'Vinho',
    claro: { destaque: '352 49% 36%', destaqueForte: '352 55% 28%', destaqueSuave: '352 60% 95%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '352 62% 70%', destaqueForte: '352 75% 78%', destaqueSuave: '352 35% 16%', sobreDestaque: '352 50% 7%' },
  },
  {
    id: 'azul-petroleo',
    nome: 'Azul Petróleo',
    claro: { destaque: '195 62% 28%', destaqueForte: '196 68% 21%', destaqueSuave: '195 50% 93%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '194 52% 58%', destaqueForte: '193 62% 68%', destaqueSuave: '195 40% 15%', sobreDestaque: '196 60% 6%' },
  },
  {
    id: 'grafite',
    nome: 'Grafite',
    claro: { destaque: '220 14% 32%', destaqueForte: '222 20% 22%', destaqueSuave: '220 18% 93%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '220 14% 70%', destaqueForte: '220 20% 80%', destaqueSuave: '220 12% 19%', sobreDestaque: '222 28% 8%' },
  },
];

export const CONJUNTO_PADRAO = 'ocre';

/** O conjunto com este id; um id desconhecido (ou nenhum) devolve o padrão. */
export function conjuntoDeCores(id: unknown): ConjuntoDeCores {
  return CONJUNTOS_DE_CORES.find((c) => c.id === id) ?? CONJUNTOS_DE_CORES.find((c) => c.id === CONJUNTO_PADRAO)!;
}
export const conjuntoExiste = (id: unknown): id is string => CONJUNTOS_DE_CORES.some((c) => c.id === id);

/**
 * As cores do app que os conjuntos NÃO trocam, copiadas de `index.css` (um teste confere que continuam iguais às de lá):
 * é em cima delas, e com elas, que as cores de destaque precisam ser legíveis.
 */
export const CORES_FIXAS = {
  claro: { fundo: '40 38% 97%', folha: '0 0% 100%', suave: '40 30% 94%', tinta: '222 28% 14%', erro: '5 58% 45%' },
  escuro: { fundo: '228 8% 8%', folha: '220 10% 12%', suave: '223 9% 16%', tinta: '45 12% 91%', erro: '6 79% 72%' },
} as const;

type Rgb = [number, number, number];

/** "36 76% 42%" → vermelho, verde e azul de 0 a 1. */
export function hslParaRgb(cor: Hsl): Rgb {
  const [h, s, l] = cor.split(/\s+/).map((parte) => Number.parseFloat(parte));
  const sat = s / 100;
  const luz = l / 100;
  const a = sat * Math.min(luz, 1 - luz);
  const canal = (n: number) => {
    const k = (n + h / 30) % 12;
    return luz - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [canal(0), canal(8), canal(4)];
}

/** "36 76% 42%" → "#bd841a" (para mostrar a cor a quem não lê HSL). */
export function hslParaHex(cor: Hsl): string {
  return `#${hslParaRgb(cor)
    .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Luminância relativa da WCAG 2. */
function luminancia(cor: Hsl): number {
  const [r, g, b] = hslParaRgb(cor).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste entre duas cores pela WCAG 2: de 1 (iguais) a 21 (preto no branco). */
export function contraste(a: Hsl, b: Hsl): number {
  const [clara, escura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (escura + 0.05);
}

/** O mínimo da WCAG AA para texto. */
export const CONTRASTE_MINIMO = 4.5;

export interface ParDeContraste {
  tema: 'claro' | 'escuro';
  /** O que é, em palavras: "Texto Do Botão Principal". */
  uso: string;
  texto: Hsl;
  fundo: Hsl;
  contraste: number;
}

/**
 * Todos os pares texto/fundo que as telas formam com as cores de um conjunto, nos dois temas, com o contraste de cada
 * um: o texto do botão principal (parado e com o mouse em cima), o do botão vermelho (usa a mesma cor de texto), os
 * links e textos de destaque sobre o fundo da página, as folhas e os fundos suaves, o selo (texto de destaque sobre o
 * fundo suave do destaque), o texto comum sobre esse fundo suave e a cor de destaque usada como texto.
 * O botão desativado fica de fora: é o mesmo par com metade da opacidade, e a WCAG não exige contraste de controle
 * desativado.
 */
export function paresDeContraste(conjunto: ConjuntoDeCores): ParDeContraste[] {
  return (['claro', 'escuro'] as const).flatMap((tema) => {
    const c = conjunto[tema];
    const fixas = CORES_FIXAS[tema];
    const par = (uso: string, texto: Hsl, fundo: Hsl): ParDeContraste => ({ tema, uso, texto, fundo, contraste: contraste(texto, fundo) });
    return [
      par('Texto Do Botão Principal', c.sobreDestaque, c.destaque),
      par('Texto Do Botão Principal Com O Mouse Em Cima', c.sobreDestaque, c.destaqueForte),
      par('Texto Do Botão Vermelho', c.sobreDestaque, fixas.erro),
      par('Link Sobre O Fundo Da Página', c.destaqueForte, fixas.fundo),
      par('Link Sobre A Folha', c.destaqueForte, fixas.folha),
      par('Link Sobre O Fundo Suave', c.destaqueForte, fixas.suave),
      par('Texto Do Selo', c.destaqueForte, c.destaqueSuave),
      par('Texto Comum Sobre O Fundo Do Selo', fixas.tinta, c.destaqueSuave),
      par('Cor De Destaque Como Texto Sobre A Folha', c.destaque, fixas.folha),
      par('Cor De Destaque Como Texto Sobre O Fundo Da Página', c.destaque, fixas.fundo),
    ];
  });
}

/** Os pares de um conjunto que ficam abaixo do mínimo (vazio = o conjunto pode ser usado). */
export function problemasDeContraste(conjunto: ConjuntoDeCores): ParDeContraste[] {
  return paresDeContraste(conjunto).filter((p) => p.contraste < CONTRASTE_MINIMO);
}

const VARIAVEIS: Record<keyof CoresDeDestaque, string> = {
  destaque: '--destaque',
  destaqueForte: '--destaque-forte',
  destaqueSuave: '--destaque-suave',
  sobreDestaque: '--sobre-destaque',
};
const declaracoes = (c: CoresDeDestaque) => (Object.keys(VARIAVEIS) as (keyof CoresDeDestaque)[]).map((k) => `${VARIAVEIS[k]}:${c[k]}`).join(';');

/**
 * O CSS que aplica um conjunto dentro de `seletor`: as variáveis do tema claro e, com o sistema no modo escuro, as do
 * escuro. No app inteiro o seletor é `:root:root` (vence o `:root` de index.css); na prévia, só a caixa da prévia.
 */
export function cssDoConjunto(conjunto: ConjuntoDeCores, seletor = ':root:root'): string {
  return `${seletor}{${declaracoes(conjunto.claro)}}@media (prefers-color-scheme: dark){${seletor}{${declaracoes(conjunto.escuro)}}}`;
}

/** O que fica guardado: o conjunto escolhido e, se houver, o logo próprio (o arquivo fica numa chave à parte). */
export interface IdentidadeVisual {
  conjunto: string;
  /** `versao` muda a cada logo novo: entra no endereço da imagem, para o navegador não mostrar o logo antigo. */
  logo?: { tipo: string; versao: string };
}
export const IDENTIDADE_PADRAO: IdentidadeVisual = { conjunto: CONJUNTO_PADRAO };

/**
 * O que a tela manda gravar: o conjunto e o logo (`undefined`: fica o que está; `null`: tira o logo e volta o do
 * sistema; texto: o arquivo novo, em dataURL).
 */
export interface NovaIdentidadeVisual {
  conjunto: string;
  logo?: string | null;
}

/** SVG fica de fora: um SVG pode trazer código dentro, e o arquivo é servido pelo próprio sistema. */
export const TIPOS_DO_LOGO: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
export const TAMANHO_MAXIMO_DO_LOGO = 500 * 1024;
export const MENSAGEM_TIPO_DO_LOGO = 'Envie O Logo Em JPG, PNG Ou WebP.';
export const MENSAGEM_TAMANHO_DO_LOGO = 'O Logo Pode Ter No Máximo 500 KB.';
export const MENSAGEM_CONJUNTO_DESCONHECIDO = 'Escolha Um Dos Conjuntos De Cores Da Lista.';

/** Um arquivo escolhido (pelo tipo e pelo tamanho) serve como logo? Devolve a mensagem do que está errado. */
export function erroDoLogo(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DO_LOGO.includes(tipo)) return MENSAGEM_TIPO_DO_LOGO;
  if (tamanho > TAMANHO_MAXIMO_DO_LOGO) return MENSAGEM_TAMANHO_DO_LOGO;
}

/** O que impede gravar esta identidade (vale no navegador e no servidor). */
export function errosDaIdentidade(nova: { conjunto?: unknown; logo?: unknown }): string[] {
  const erros: string[] = [];
  if (!conjuntoExiste(nova?.conjunto)) erros.push(MENSAGEM_CONJUNTO_DESCONHECIDO);
  if (typeof nova?.logo === 'string') {
    const lido = lerDataUrl(nova.logo);
    const erro = lido ? erroDoLogo(lido.tipo, lido.tamanho) : MENSAGEM_TIPO_DO_LOGO;
    if (erro) erros.push(erro);
  } else if (nova?.logo !== undefined && nova?.logo !== null) erros.push(MENSAGEM_TIPO_DO_LOGO);
  return erros;
}

/** De onde as telas carregam o logo guardado (o servidor responde com o arquivo; a versão troca quando o logo troca). */
export function enderecoDoLogo(logo: NonNullable<IdentidadeVisual['logo']>): string {
  return `/api/logo-do-buffet?v=${encodeURIComponent(logo.versao)}`;
}
