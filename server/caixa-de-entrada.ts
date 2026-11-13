/**
 * A caixa de entrada do ADM no servidor (09/11/2026; tipos e regras em `src/dominio/caixa-de-entrada.ts`).
 *
 *  - Os avisos da plataforma ("Festa salva") ficam UMA vez, nos dados do Regra 3; cada buffet lê os que valem para ele.
 *    Só a administradora da plataforma escreve (a rota confere). `enviarAviso` já aceita `tipo`, `para` e `acao`, para
 *    os avisos automáticos de depois (por exemplo, "modelo atualizado" só para os buffets que copiaram o item).
 *  - Os acontecimentos do buffet ("Meu buffet") e as marcas de lido ficam nos dados do buffet (chave por buffet, sem
 *    tabela nova): os itens entram pelos repositórios, na mesma gravação do que aconteceu.
 *
 * O Regra 3 não recebe os próprios avisos (é quem escreve).
 */
import {
  avisosGuardados,
  avisosParaOBuffet,
  caixaGuardada,
  CHAVE_DA_CAIXA_DO_BUFFET,
  CHAVE_DOS_AVISOS_DA_PLATAFORMA,
  comAvisoNovo,
  comLidas,
  ehAcaoDeAtualizarModelo,
  idsNaCaixa,
  MAXIMO_DO_TEXTO_DO_AVISO,
  MAXIMO_DO_TITULO_DO_AVISO,
  type AvisoDaPlataforma,
  type CaixaDeEntrada,
} from '@/dominio/caixa-de-entrada';
import {
  anexosDoAviso,
  linkConferido,
  MAXIMO_DE_ANEXOS,
  MENSAGEM_ANEXO_INVALIDO,
  MENSAGEM_LINK_INVALIDO,
  MENSAGEM_MAXIMO_DE_ANEXOS,
  MENSAGEM_TAMANHO_DA_FOTO_DO_AVISO,
  MENSAGEM_TAMANHO_DO_ARQUIVO_DO_AVISO,
  MENSAGEM_TAMANHO_DO_VIDEO_DO_AVISO,
  MENSAGEM_TIPO_DO_ANEXO,
  nomeDoAnexo,
  PREFIXO_DOS_ANEXOS,
  recusaDoArquivoDoAnexo,
  type AnexoDoAviso,
  type AnexoPedido,
} from '@/dominio/anexos-do-aviso';
import { REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE } from './chaves-dos-metodos';
import { arquivoDoEnvio, idDaReferencia, PREFIXO_DOS_ENVIOS } from './envios';
import type { Execucao, FonteDeDados } from './fonte-de-dados';

export const MENSAGEM_AVISO_SEM_TEXTO = 'Escreva o título e o texto do aviso.';

/** Todos os avisos guardados no Regra 3, o mais novo primeiro. */
export async function avisosDaPlataforma(fonte: FonteDeDados): Promise<AvisoDaPlataforma[]> {
  const exec = fonte.abrir(REGRA_3);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVE_DOS_AVISOS_DA_PLATAFORMA]);
  return exec.executar(async (_repos, arm) => avisosGuardados(arm.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)));
}

/**
 * Desde quando a loja Regra 3 recebe os avisos "para todas" (pedido da dona de 13/11/2026): o dia em que a biblioteca dos
 * modelos entrou no ar (13/11/2026, meia-noite de Brasília). Antes, ela era quem escrevia e não recebia nada; os avisos
 * para todas daquela época (sem a lista `para`) não aparecem na caixa dela. Os que têm a lista só valem para quem está
 * nela (as listas de antes nunca tinham o Regra 3).
 */
export const REGRA_3_RECEBE_AVISOS_DESDE = '2026-11-13T03:00:00.000Z';

/** Os avisos que este buffet recebe (desde 13/11/2026 a loja Regra 3 também, como as outras: decisão 6.4 da dona). */
export async function avisosDoBuffet(fonte: FonteDeDados, buffetId: string) {
  const avisos = avisosParaOBuffet(await avisosDaPlataforma(fonte), buffetId);
  if (buffetId !== REGRA_3) return avisos;
  const desde = Date.parse(REGRA_3_RECEBE_AVISOS_DESDE);
  return avisos.filter((a) => !!a.para || Date.parse(a.em) >= desde);
}

/**
 * Guarda um aviso novo no Regra 3 e o devolve. Sem `para`, vai para todos os buffets. O título e o texto vêm sem os
 * espaços das pontas e cortados no tamanho máximo; sem um deles, `MENSAGEM_AVISO_SEM_TEXTO`.
 */
export async function enviarAviso(fonte: FonteDeDados, dados: DadosDoAviso, anexos?: unknown): Promise<AvisoDaPlataforma> {
  const aviso = novoAviso(dados);
  const pedidos = anexosPedidos(anexos);
  const exec = fonte.abrir(REGRA_3);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVE_DOS_AVISOS_DA_PLATAFORMA, ...chavesDosEnvios(pedidos)]);
  return exec.executar(async (_repos, arm) => {
    const comAnexos = comOsAnexos(aviso, guardarAnexos(arm, pedidos));
    guardarAviso(arm, comAnexos);
    return comAnexos;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Os anexos (pedido da dona de 11/11/2026; regras em `@/dominio/anexos-do-aviso`). Os arquivos chegam pelo envio de
// sempre (`envio:<id>`, nos dados do Regra 3, onde a administradora da plataforma está) e, na mesma gravação do aviso,
// passam para as chaves dos anexos (os envios saem). Uma recusa não grava nada.

/** Os anexos pedidos pela tela (sem conferir o arquivo ainda); mais que o máximo: `MENSAGEM_MAXIMO_DE_ANEXOS`. */
export function anexosPedidos(valor: unknown): AnexoPedido[] {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) throw new Error(MENSAGEM_ANEXO_INVALIDO);
  if (valor.length > MAXIMO_DE_ANEXOS) throw new Error(MENSAGEM_MAXIMO_DE_ANEXOS);
  return valor.map((v) => {
    const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const tipo = a.tipo;
    if (tipo !== 'foto' && tipo !== 'video' && tipo !== 'arquivo' && tipo !== 'link') throw new Error(MENSAGEM_ANEXO_INVALIDO);
    const nome = nomeDoAnexo(a.nome);
    if (tipo === 'link') {
      const url = linkConferido(a.url);
      if (!url) throw new Error(MENSAGEM_LINK_INVALIDO);
      return { tipo, url, ...(nome && { nome }) };
    }
    if (!idDaReferencia(a.arquivo)) throw new Error(MENSAGEM_ANEXO_INVALIDO);
    return { tipo, arquivo: a.arquivo as string, ...(nome && { nome }) };
  });
}

/** As chaves dos envios dos anexos (para carregar antes). */
export const chavesDosEnvios = (pedidos: readonly AnexoPedido[]) => pedidos.flatMap((p) => (idDaReferencia(p.arquivo) ? [PREFIXO_DOS_ENVIOS + idDaReferencia(p.arquivo)] : []));

/**
 * Dentro de uma execução do Regra 3: confere cada arquivo enviado (o tipo pelos primeiros bytes, o do anexo e o limite
 * dele), grava cada um na chave do anexo e tira o envio. Devolve os anexos para o aviso.
 */
export function guardarAnexos(arm: Storage, pedidos: readonly AnexoPedido[]): AnexoDoAviso[] {
  const prontos = pedidos.map((p) => {
    if (p.tipo === 'link') return { anexo: { id: globalThis.crypto.randomUUID(), tipo: p.tipo, url: p.url!, ...(p.nome && { nome: p.nome }) } };
    const chaveDoEnvio = PREFIXO_DOS_ENVIOS + idDaReferencia(p.arquivo)!;
    const lido = arquivoDoEnvio(arm.getItem(chaveDoEnvio), 'adm');
    if ('recusa' in lido) throw new Error(MENSAGEM_ANEXO_INVALIDO);
    const achado = /^data:([^;,]+);base64,/.exec(lido.dataUrl.slice(0, 200))!;
    const tamanho = Buffer.byteLength(lido.dataUrl.slice(achado[0].length), 'base64');
    const recusa = recusaDoArquivoDoAnexo(p.tipo, achado[1], tamanho);
    if (recusa) throw new Error(recusa);
    const anexo: AnexoDoAviso = { id: globalThis.crypto.randomUUID(), tipo: p.tipo, mime: achado[1], tamanho, ...(p.nome && { nome: p.nome }) };
    return { anexo, chaveDoEnvio, dataUrl: lido.dataUrl };
  });
  for (const p of prontos) {
    if (!p.dataUrl) continue;
    arm.setItem(PREFIXO_DOS_ANEXOS + p.anexo.id, JSON.stringify(p.dataUrl));
    arm.removeItem(p.chaveDoEnvio!);
  }
  return prontos.map((p) => p.anexo);
}

/** O aviso com os anexos (sem nenhum, como antes). */
export const comOsAnexos = (aviso: AvisoDaPlataforma, anexos: AnexoDoAviso[]): AvisoDaPlataforma => (anexos.length ? { ...aviso, anexos } : aviso);

/** As mensagens das recusas dos anexos (as rotas respondem com elas). */
export const MENSAGENS_DOS_ANEXOS = [
  MENSAGEM_MAXIMO_DE_ANEXOS,
  MENSAGEM_ANEXO_INVALIDO,
  MENSAGEM_LINK_INVALIDO,
  MENSAGEM_TIPO_DO_ANEXO,
  MENSAGEM_TAMANHO_DA_FOTO_DO_AVISO,
  MENSAGEM_TAMANHO_DO_VIDEO_DO_AVISO,
  MENSAGEM_TAMANHO_DO_ARQUIVO_DO_AVISO,
];

export type DadosDoAviso = Pick<AvisoDaPlataforma, 'titulo' | 'texto'> & Partial<Pick<AvisoDaPlataforma, 'tipo' | 'para' | 'paraTodos' | 'acao'>>;

/** O aviso pronto para guardar (o título e o texto conferidos), sem gravar: quem grava junto com outras marcas usa `guardarAviso`. */
export function novoAviso(dados: DadosDoAviso): AvisoDaPlataforma {
  const titulo = dados.titulo.trim().slice(0, MAXIMO_DO_TITULO_DO_AVISO);
  const texto = dados.texto.trim().slice(0, MAXIMO_DO_TEXTO_DO_AVISO);
  if (!titulo || !texto) throw new Error(MENSAGEM_AVISO_SEM_TEXTO);
  return {
    id: globalThis.crypto.randomUUID(),
    tipo: dados.tipo ?? 'aviso',
    titulo,
    texto,
    em: new Date().toISOString(),
    ...(dados.para && { para: [...new Set(dados.para)] }),
    ...(dados.paraTodos && { paraTodos: true }),
    ...(dados.acao && { acao: dados.acao }),
  };
}

/**
 * Guarda o aviso nos dados do Regra 3 (dentro de uma execução do Regra 3). Os arquivos dos anexos dos avisos que saem da
 * lista (os mais antigos, depois do limite) saem também.
 */
export function guardarAviso(arm: Storage, aviso: AvisoDaPlataforma) {
  const antes = avisosGuardados(arm.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA));
  const depois = comAvisoNovo(antes, aviso);
  arm.setItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA, JSON.stringify(depois));
  const ficam = new Set(depois.map((a) => a.id));
  for (const saiu of antes.filter((a) => !ficam.has(a.id))) for (const anexo of anexosDoAviso(saiu)) if (anexo.tipo !== 'link') arm.removeItem(PREFIXO_DOS_ANEXOS + anexo.id);
}

/**
 * O anexo (foto, vídeo ou arquivo) de um aviso que vale para esta loja (no Regra 3, a administradora da plataforma vê
 * todos os avisos: `todos`), ou `undefined`. Só o anexo da lista do aviso (nunca uma chave pedida pela tela).
 */
export async function anexoParaBaixar(fonte: FonteDeDados, buffetId: string, avisoId: string, anexoId: string, todos: boolean): Promise<AnexoDoAviso | undefined> {
  const avisos = todos ? await avisosDaPlataforma(fonte) : await avisosDoBuffet(fonte, buffetId);
  const aviso = avisos.find((a) => a.id === avisoId);
  return aviso ? anexosDoAviso(aviso).find((a) => a.id === anexoId && a.tipo !== 'link') : undefined;
}

/** O conteúdo guardado do anexo (a data URL em JSON), dos dados do Regra 3. */
export async function lerAnexo(fonte: FonteDeDados, anexoId: string): Promise<string | null> {
  const exec = fonte.abrir(REGRA_3);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, PREFIXO_DOS_ANEXOS + anexoId]);
  return exec.executar(async (_repos, arm) => arm.getItem(PREFIXO_DOS_ANEXOS + anexoId));
}

const CHAVES_DA_CAIXA = [...CHAVES_DE_QUEM_PEDE, CHAVE_DA_CAIXA_DO_BUFFET];

/** A caixa do buffet como a tela recebe: os avisos e os acontecimentos, com a marca de lido, e quantos faltam ler. */
export async function lerCaixaDeEntrada(fonte: FonteDeDados, buffetId: string, exec: Execucao): Promise<CaixaDeEntrada> {
  const avisos = await avisosDoBuffet(fonte, buffetId);
  await exec.precarregar(CHAVES_DA_CAIXA);
  const caixa = await exec.executar(async (_repos, arm) => caixaGuardada(arm.getItem(CHAVE_DA_CAIXA_DO_BUFFET)));
  const lidas = new Set(caixa.lidas);
  const atualizados = new Set(caixa.atualizados ?? []);
  // sem `para`: a lista dos buffets de destino mostraria os outros buffets (a `acao` só vai a quem o aviso é); o aviso
  // "modelo atualizado" diz se o buffet já aplicou
  const festaSalva = avisos.map(({ para: _para, paraTodos: _todos, ...a }) => ({ ...a, lida: lidas.has(a.id), ...(ehAcaoDeAtualizarModelo(a.acao) && { atualizado: atualizados.has(a.id) }) }));
  const meuBuffet = caixa.itens.map((i) => ({ ...i, lida: lidas.has(i.id) }));
  return { festaSalva, meuBuffet, naoLidas: [...festaSalva, ...meuBuffet].filter((x) => !x.lida).length, ...(buffetId === REGRA_3 && { regra3: true }) };
}

/** Marca como lidos estes ids (só os que estão na caixa do buffet) ou, com `'todas'`, tudo o que está nela agora. */
export async function marcarComoLidas(fonte: FonteDeDados, buffetId: string, exec: Execucao, ids: readonly string[] | 'todas'): Promise<void> {
  const avisos = await avisosDoBuffet(fonte, buffetId);
  await exec.precarregar(CHAVES_DA_CAIXA);
  await exec.executar(async (_repos, arm) => {
    const caixa = caixaGuardada(arm.getItem(CHAVE_DA_CAIXA_DO_BUFFET));
    const existentes = idsNaCaixa(avisos, caixa);
    const marcar = ids === 'todas' ? existentes : existentes.filter((id) => ids.includes(id));
    const novas = marcar.filter((id) => !caixa.lidas.includes(id));
    if (novas.length) arm.setItem(CHAVE_DA_CAIXA_DO_BUFFET, JSON.stringify(comLidas(caixa, novas, existentes)));
  });
}
