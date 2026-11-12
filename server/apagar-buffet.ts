/**
 * Excluídos (05/11/2026; plano `docs/superpowers/plans/2026-11-05-excluidos-e-isolamento.md`): apagar um buffet de vez.
 * Só um buffet em exclusão, nunca o Regra 3. A ordem importa:
 *
 *  1. os usuários do Auth do buffet (os membros dele e quem tem o buffet em `app_metadata`, menos quem participa de OUTRO
 *     buffet) e as participações deles. Uma falha aqui para tudo: o buffet fica nos Excluídos e a próxima rodada tenta
 *     de novo;
 *  2. as linhas do buffet no banco e por último a dele (a função `apagar_buffet_de_vez`): o endereço fica livre;
 *  3. o registro na auditoria da plataforma (`apagar definitivamente`, que fica mesmo sem o buffet);
 *  4. os arquivos em `b/<buffet>/`. Uma falha aqui só vai para o console: a varredura de `apagarVencidos` tira depois
 *     os arquivos de quem não está mais na lista.
 *
 * `apagarVencidos` é a rodada sozinha (o cron): apaga os buffets cujo prazo nos Excluídos passou, um por vez, e varre
 * os arquivos que ficaram.
 */
import type { ServicoDeAutenticacao } from './autenticacao';
import type { BancoDosBuffets } from './banco-de-chaves';
import { ehBuffetProtegido, type CatalogoDeBuffets } from './buffets';
import type { MembrosDosBuffets } from './membros';
import type { RegistroDaPlataforma } from './plataforma';

export interface DependenciasDoApagar {
  catalogo: CatalogoDeBuffets;
  bancos?: BancoDosBuffets;
  membros: MembrosDosBuffets;
  autenticacao: ServicoDeAutenticacao;
  registro: RegistroDaPlataforma;
}

/** Quem apaga (vai para a auditoria). */
export interface QuemApaga {
  usuarioId: string;
  email: string;
}

/** A rodada sozinha, depois do prazo (o cron). */
export const QUEM_APAGA_SOZINHO: QuemApaga = { usuarioId: 'cron', email: '' };

/** O buffet não pode ser apagado: o Regra 3 (`protegido`), fora dos Excluídos (`situacao`) ou inexistente. */
export class ErroDoApagar extends Error {
  constructor(readonly motivo: 'protegido' | 'situacao' | 'desconhecido') {
    super(`Apagar o buffet de vez: ${motivo}`);
    this.name = 'ErroDoApagar';
  }
}

export async function apagarBuffetDeVez(d: DependenciasDoApagar, buffetId: string, quem: QuemApaga): Promise<{ nome: string; linhas: Record<string, number> }> {
  if (ehBuffetProtegido(buffetId)) throw new ErroDoApagar('protegido');
  if (!d.catalogo.porId || !d.catalogo.apagarDeVez) throw new Error('Apagar o buffet de vez: o catálogo não apaga.');
  const buffet = await d.catalogo.porId(buffetId);
  if (!buffet) throw new ErroDoApagar('desconhecido');
  // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
  if (buffet.situacao !== 'em exclusao') throw new ErroDoApagar('situacao');

  // 1. os usuários do Auth e as participações (erro sobe: o buffet fica nos Excluídos)
  const doAuth = await d.autenticacao.admin.listar();
  const usuarios = new Set((await d.membros.doBuffet(buffetId)).map((m) => m.usuarioId));
  for (const u of doAuth.filter((x) => x.appMetadata.buffet_id === buffetId)) {
    const participacao = await d.membros.doUsuario(u.id);
    if (participacao && participacao.buffetId !== buffetId) continue; // é de outro buffet: fica
    usuarios.add(u.id);
  }
  const noAuth = new Set(doAuth.map((u) => u.id));
  for (const usuarioId of usuarios) {
    // quem já saiu do Auth numa rodada anterior só perde a participação
    if (noAuth.has(usuarioId)) await d.autenticacao.admin.apagar(usuarioId);
    await d.membros.apagar(usuarioId);
  }

  // 2. as linhas e o buffet; 3. a auditoria
  const linhas = await d.catalogo.apagarDeVez(buffetId);
  // o buffet já saiu: uma falha da auditoria não vira erro nem deixa os arquivos para trás
  try {
    await d.registro.registrar({ usuarioId: quem.usuarioId, email: quem.email, buffetId, acao: 'apagar definitivamente', detalhes: { nome: buffet.nome, linhas } });
  } catch (erro) {
    console.error('A auditoria do buffet apagado não foi gravada.', buffetId, erro instanceof Error ? erro.message : erro);
  }

  // 4. os arquivos (o que ficar sai na varredura da próxima rodada)
  try {
    await d.bancos?.apagarArquivosDoBuffet?.(buffetId);
  } catch (erro) {
    console.error('Os arquivos do buffet apagado ficaram para a próxima rodada.', buffetId, erro instanceof Error ? erro.message : erro);
  }
  return { nome: buffet.nome, linhas };
}

/** A rodada sozinha: apaga os buffets vencidos nos Excluídos (um por vez) e varre os arquivos de quem não existe mais. */
export async function apagarVencidos(d: DependenciasDoApagar, agora: number): Promise<{ apagados: string[]; falharam: string[] }> {
  if (!d.catalogo.listar) throw new Error('Apagar os vencidos: o catálogo não lista.');
  const lista = await d.catalogo.listar();
  const vencidos = lista.filter(
    // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
    (b) => !ehBuffetProtegido(b.id) && b.situacao === 'em exclusao' && !!b.apagarEm && Date.parse(b.apagarEm) <= agora,
  );
  const apagados: string[] = [];
  const falharam: string[] = [];
  for (const b of vencidos) {
    try {
      await apagarBuffetDeVez(d, b.id, QUEM_APAGA_SOZINHO);
      apagados.push(b.id);
    } catch (erro) {
      console.error('Não foi possível apagar o buffet vencido.', b.id, erro instanceof Error ? erro.message : erro);
      falharam.push(b.id);
    }
  }

  // a varredura: os arquivos de buffets que não estão mais na lista (nunca o Regra 3). Antes de apagar, o catálogo é
  // consultado de novo: um buffet criado durante a rodada (fora da lista do começo) fica com os arquivos dele
  if (d.bancos?.buffetsComArquivos && d.bancos.apagarArquivosDoBuffet && d.catalogo.porId) {
    const naLista = new Set(lista.map((b) => b.id));
    for (const id of await d.bancos.buffetsComArquivos()) {
      // nunca o Regra 3 nem a biblioteca dos modelos (que não está na lista nem no `porId`)
      if (ehBuffetProtegido(id) || naLista.has(id)) continue;
      try {
        if (await d.catalogo.porId(id)) continue;
        await d.bancos.apagarArquivosDoBuffet(id);
      } catch (erro) {
        console.error('Os arquivos do buffet apagado ficaram para a próxima rodada.', id, erro instanceof Error ? erro.message : erro);
      }
    }
  }
  return { apagados, falharam };
}
