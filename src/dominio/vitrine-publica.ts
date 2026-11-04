/**
 * O que a loja mostra sobre o buffet (pedido da dona de 26/10/2026): os contatos públicos do rodapé e o jeito de mostrar
 * os produtos (lista ou cartões), escolhido à parte para o computador e para o celular. Tudo fica na configuração do
 * buffet (`Configuracao`), que é pública: aqui só entra o que pode aparecer para qualquer pessoa. O contato do
 * responsável (os telefones que o entregador vê) é interno e NÃO entra aqui.
 */
import { mascararTelefone } from './contas';
import { linkDoWhatsApp } from './pagamentos';

/** Os contatos públicos do buffet, como a dona digitou (já limpos ao gravar). Todos opcionais. */
export interface ContatoPublico {
  telefone?: string;
  email?: string;
  /** O endereço para o cliente, em texto livre (uma ou mais linhas). */
  endereco?: string;
  /** O perfil, guardado sem o @ ("regra3"). */
  instagram?: string;
  /** A página: o nome dela ("regra3") ou o endereço completo, quando é um link longo do Facebook. */
  facebook?: string;
  /** O perfil, guardado sem o @. */
  tiktok?: string;
  /** O site, sempre com https:// ou http://. */
  site?: string;
}

export type CampoDoContato = keyof ContatoPublico;
export const CAMPOS_DO_CONTATO: readonly CampoDoContato[] = ['telefone', 'email', 'endereco', 'instagram', 'facebook', 'tiktok', 'site'];

export const MAXIMO_DO_ENDERECO_PUBLICO = 300;

export const MENSAGENS_DO_CONTATO: Record<CampoDoContato, string> = {
  telefone: 'Telefone com DDD.',
  email: 'E-mail inválido.',
  endereco: `O endereço pode ter até ${MAXIMO_DO_ENDERECO_PUBLICO} letras.`,
  instagram: 'Use o @ do perfil (ex.: @meubuffet) ou o link do Instagram.',
  facebook: 'Use o nome da página ou o link do Facebook.',
  tiktok: 'Use o @ do perfil (ex.: @meubuffet) ou o link do TikTok.',
  site: 'Use o endereço do site (ex.: meubuffet.com.br).',
};

const PERFIL = /^[a-z0-9._]{1,30}$/i;
const PAGINA_DO_FACEBOOK = /^[a-z0-9.\-_]{2,80}$/i;
/** "meubuffet.com.br", "instagram.com": um endereço, não o nome de um perfil. */
const COM_CARA_DE_DOMINIO = /\.(com|net|org|br|me|app|site)\b/i;

/** O endereço como `URL` (aceita sem o https://), só http e https, com um domínio de verdade; senão `null`. */
function comoUrl(texto: string): URL | null {
  if (!texto || /\s/.test(texto) || texto.length > 300) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(texto) ? texto : `https://${texto}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

const dominio = (url: URL) => url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');

/** O perfil de uma rede pelo @, pelo nome ou pelo link (instagram.com/x, tiktok.com/@x); `null` se não der. */
function lerPerfil(texto: string, dominios: string[], comArroba: boolean): string | null {
  const t = texto.trim();
  if (!t) return null;
  const semArroba = t.replace(/^@/, '');
  if (PERFIL.test(semArroba) && !COM_CARA_DE_DOMINIO.test(semArroba)) return semArroba;
  const url = comoUrl(t);
  if (!url || !dominios.includes(dominio(url))) return null;
  const primeira = url.pathname.split('/').filter(Boolean)[0] ?? '';
  if (comArroba && !primeira.startsWith('@')) return null;
  const perfil = primeira.replace(/^@/, '');
  return PERFIL.test(perfil) ? perfil : null;
}

/** A página do Facebook: o nome (facebook.com/nome) ou, nos links longos (profile.php?id=), o endereço inteiro. */
function lerFacebook(texto: string): string | null {
  const t = texto.trim().replace(/^@/, '');
  if (!t) return null;
  // só o nome da página ("meubuffet", "meu.buffet"); com cara de domínio, tem de ser um link do Facebook
  if (PAGINA_DO_FACEBOOK.test(t) && !COM_CARA_DE_DOMINIO.test(t)) return t;
  const url = comoUrl(t);
  if (!url || !['facebook.com', 'fb.com'].includes(dominio(url))) return null;
  const partes = url.pathname.split('/').filter(Boolean);
  if (partes.length === 0) return null;
  if (partes.length === 1 && PAGINA_DO_FACEBOOK.test(partes[0]) && partes[0] !== 'profile.php') return partes[0];
  return `https://www.facebook.com${url.pathname}${url.search}`;
}

function lerSite(texto: string): string | null {
  const url = comoUrl(texto.trim());
  return url ? url.toString().replace(/\/$/, '') : null;
}

const digitos = (t: string) => t.replace(/\D/g, '');

/**
 * Lê o que a dona digitou: cada campo limpo (o @ e os links viram o perfil; o site ganha o https://) e os erros de cada
 * um. Campo vazio não é erro: só não aparece no rodapé.
 */
export function lerContatoPublico(digitado: Partial<Record<CampoDoContato, unknown>>): { contato: ContatoPublico; erros: Partial<Record<CampoDoContato, string>> } {
  const contato: ContatoPublico = {};
  const erros: Partial<Record<CampoDoContato, string>> = {};
  const texto = (campo: CampoDoContato) => (typeof digitado[campo] === 'string' ? (digitado[campo] as string).trim() : '');
  const ler = (campo: CampoDoContato, leitor: (t: string) => string | null) => {
    const t = texto(campo);
    if (!t) return;
    const lido = leitor(t);
    if (lido === null) erros[campo] = MENSAGENS_DO_CONTATO[campo];
    else contato[campo] = lido;
  };
  ler('telefone', (t) => ([10, 11].includes(digitos(t).length) ? mascararTelefone(t) : null));
  ler('email', (t) => (t.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t.toLowerCase() : null));
  ler('endereco', (t) => (t.length <= MAXIMO_DO_ENDERECO_PUBLICO ? t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n') : null));
  ler('instagram', (t) => lerPerfil(t, ['instagram.com', 'instagr.am'], false));
  ler('facebook', lerFacebook);
  ler('tiktok', (t) => lerPerfil(t, ['tiktok.com'], true));
  ler('site', lerSite);
  return { contato, erros };
}

/** Os erros de um contato que vai ser gravado (o servidor confere: só os campos conhecidos, cada um válido). */
export function errosDoContatoPublico(c: unknown): string[] {
  if (c === undefined) return [];
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['Contatos da loja inválidos.'];
  const desconhecido = Object.keys(c).some((k) => !CAMPOS_DO_CONTATO.includes(k as CampoDoContato));
  if (desconhecido) return ['Contatos da loja inválidos.'];
  return [...new Set(Object.values(lerContatoPublico(c as Record<string, unknown>).erros))];
}

/** Um item do rodapé: o tipo (para o ícone), o rótulo, o texto e o link (abre em outra aba, menos telefone e e-mail). */
export interface ItemDoRodape {
  tipo: 'whatsapp' | 'telefone' | 'email' | 'endereco' | 'instagram' | 'facebook' | 'tiktok' | 'site';
  rotulo: string;
  texto: string;
  href?: string;
  /** Abre em outra aba (as redes, o site, o WhatsApp e o mapa). */
  externo?: boolean;
}

/** O endereço do site como a pessoa lê: sem o https:// e sem o www. */
const siteLegivel = (site: string) => site.replace(/^https?:\/\//i, '').replace(/^www\./i, '');

/**
 * Os contatos do rodapé, só os preenchidos e válidos, na ordem: WhatsApp, telefone, e-mail, endereço, Instagram,
 * Facebook, TikTok e site. O WhatsApp é o mesmo do pagamento (Configurações › Informações do buffet).
 * Sem endereço no contato público, vale o de retirada do buffet (se houver).
 */
export function itensDoRodape(contato: ContatoPublico | undefined, whatsapp?: string, enderecoRetirada?: string): ItemDoRodape[] {
  const { contato: c } = lerContatoPublico((contato ?? {}) as Record<string, unknown>);
  const itens: ItemDoRodape[] = [];
  const zap = whatsapp ? linkDoWhatsApp(whatsapp, '') : null;
  if (whatsapp && zap) itens.push({ tipo: 'whatsapp', rotulo: 'WhatsApp', texto: mascararTelefone(whatsapp), href: zap, externo: true });
  if (c.telefone) itens.push({ tipo: 'telefone', rotulo: 'Telefone', texto: c.telefone, href: `tel:+55${digitos(c.telefone)}` });
  if (c.email) itens.push({ tipo: 'email', rotulo: 'E-mail', texto: c.email, href: `mailto:${c.email}` });
  // sem endereço no contato público, vale o de retirada do buffet, em uma linha, com o mesmo link do mapa
  const endereco = c.endereco || (enderecoRetirada ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(', ');
  if (endereco)
    itens.push({ tipo: 'endereco', rotulo: 'Endereço', texto: endereco, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco.replace(/\s+/g, ' '))}`, externo: true });
  if (c.instagram) itens.push({ tipo: 'instagram', rotulo: 'Instagram', texto: `@${c.instagram}`, href: `https://www.instagram.com/${c.instagram}/`, externo: true });
  if (c.facebook) {
    const link = c.facebook.startsWith('https://') ? c.facebook : `https://www.facebook.com/${c.facebook}`;
    itens.push({ tipo: 'facebook', rotulo: 'Facebook', texto: c.facebook.startsWith('https://') ? 'Facebook' : c.facebook, href: link, externo: true });
  }
  if (c.tiktok) itens.push({ tipo: 'tiktok', rotulo: 'TikTok', texto: `@${c.tiktok}`, href: `https://www.tiktok.com/@${c.tiktok}`, externo: true });
  if (c.site) itens.push({ tipo: 'site', rotulo: 'Site', texto: siteLegivel(c.site), href: c.site, externo: true });
  return itens;
}

/** Como a loja mostra os produtos: a lista de sempre (linhas) ou os cartões (grade com foto). */
export type ModoDeExibicao = 'lista' | 'cartoes';
export const MODOS_DE_EXIBICAO: { id: ModoDeExibicao; nome: string }[] = [
  { id: 'lista', nome: 'Lista' },
  { id: 'cartoes', nome: 'Cartões' },
];
/** O modo da loja em cada tela. O celular vai até a largura `lg` (1024 px) do Tailwind; dali para cima, computador. */
export interface ModoDaVitrine {
  computador: ModoDeExibicao;
  celular: ModoDeExibicao;
}
export const MODO_DA_VITRINE_PADRAO: ModoDaVitrine = { computador: 'lista', celular: 'lista' };

const ehModo = (v: unknown): v is ModoDeExibicao => v === 'lista' || v === 'cartoes';

/** O modo em uso: o guardado ou, sem ele (ou com algo estranho), a lista de sempre. */
export function modoDaVitrineDe(guardado: unknown): ModoDaVitrine {
  const g = (guardado && typeof guardado === 'object' ? guardado : {}) as Partial<Record<keyof ModoDaVitrine, unknown>>;
  return { computador: ehModo(g.computador) ? g.computador : 'lista', celular: ehModo(g.celular) ? g.celular : 'lista' };
}

export function errosDoModoDaVitrine(m: unknown): string[] {
  if (m === undefined) return [];
  const g = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
  const ok = !!m && typeof m === 'object' && Object.keys(g).every((k) => k === 'computador' || k === 'celular') && ehModo(g.computador) && ehModo(g.celular);
  return ok ? [] : ['Escolha lista ou cartões para o computador e para o celular.'];
}

/** Os campos da configuração que podem sair para qualquer pessoa (a loja, o cliente, o entregador e a cozinha). */
export const CAMPOS_PUBLICOS_DA_CONFIGURACAO = [
  'chavePix',
  'whatsapp',
  'nomeDoBuffet',
  'enderecoRetirada',
  'retirada',
  'horarioDeRetirada',
  'contatoPublico',
  'modoDaVitrine',
] as const;

/**
 * A configuração como sai para quem não é o administrador: só os campos públicos conhecidos (lista acima), e os
 * contatos do rodapé só os válidos. Qualquer campo que entrar na configuração no futuro fica de fora até ser posto na
 * lista de propósito.
 */
export function configuracaoPublica<T extends object>(c: T): Partial<T> {
  const fonte = c as Record<string, unknown>;
  const publica: Record<string, unknown> = {};
  for (const campo of CAMPOS_PUBLICOS_DA_CONFIGURACAO) if (fonte[campo] !== undefined) publica[campo] = fonte[campo];
  if (publica.contatoPublico !== undefined) publica.contatoPublico = lerContatoPublico((fonte.contatoPublico ?? {}) as Record<string, unknown>).contato;
  if (publica.modoDaVitrine !== undefined) publica.modoDaVitrine = modoDaVitrineDe(fonte.modoDaVitrine);
  return publica as Partial<T>;
}
