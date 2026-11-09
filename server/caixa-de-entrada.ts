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
  MAXIMO_DO_TEXTO_DO_AVISO,
  MAXIMO_DO_TITULO_DO_AVISO,
  type AvisoDaPlataforma,
  type CaixaDeEntrada,
} from '@/dominio/caixa-de-entrada';
import { REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE } from './chaves-dos-metodos';
import type { Execucao, FonteDeDados } from './fonte-de-dados';

export const MENSAGEM_AVISO_SEM_TEXTO = 'Escreva o título e o texto do aviso.';

/** Todos os avisos guardados no Regra 3, o mais novo primeiro. */
export async function avisosDaPlataforma(fonte: FonteDeDados): Promise<AvisoDaPlataforma[]> {
  const exec = fonte.abrir(REGRA_3);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVE_DOS_AVISOS_DA_PLATAFORMA]);
  return exec.executar(async (_repos, arm) => avisosGuardados(arm.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)));
}

/** Os avisos que este buffet recebe (o Regra 3, nenhum). */
export const avisosDoBuffet = async (fonte: FonteDeDados, buffetId: string) => (buffetId === REGRA_3 ? [] : avisosParaOBuffet(await avisosDaPlataforma(fonte), buffetId));

/**
 * Guarda um aviso novo no Regra 3 e o devolve. Sem `para`, vai para todos os buffets. O título e o texto vêm sem os
 * espaços das pontas e cortados no tamanho máximo; sem um deles, `MENSAGEM_AVISO_SEM_TEXTO`.
 */
export async function enviarAviso(fonte: FonteDeDados, dados: DadosDoAviso): Promise<AvisoDaPlataforma> {
  const aviso = novoAviso(dados);
  const exec = fonte.abrir(REGRA_3);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVE_DOS_AVISOS_DA_PLATAFORMA]);
  await exec.executar(async (_repos, arm) => guardarAviso(arm, aviso));
  return aviso;
}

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

/** Guarda o aviso nos dados do Regra 3 (dentro de uma execução do Regra 3). */
export function guardarAviso(arm: Storage, aviso: AvisoDaPlataforma) {
  arm.setItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA, JSON.stringify(comAvisoNovo(avisosGuardados(arm.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)), aviso)));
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
    const existentes = [...avisos.map((a) => a.id), ...caixa.itens.map((i) => i.id)];
    const marcar = ids === 'todas' ? existentes : existentes.filter((id) => ids.includes(id));
    const novas = marcar.filter((id) => !caixa.lidas.includes(id));
    if (novas.length) arm.setItem(CHAVE_DA_CAIXA_DO_BUFFET, JSON.stringify(comLidas(caixa, novas)));
  });
}
