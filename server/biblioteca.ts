/**
 * A biblioteca dos modelos (Modelos festa salva, desenho `biblioteca-modelos-analise.md`, decisões da dona de 12/11/2026):
 * a "loja escondida" da plataforma onde moram os produtos, as receitas, os insumos, as embalagens e os eventos que as
 * lojas copiam. Só a administradora da plataforma mexe nela, pelas rotas `/api/plataforma/biblioteca/*` (`app.ts`), que
 * forçam o buffet dos dados no servidor e aceitam só os métodos desta lista fechada. Aqui ficam as peças dessas rotas.
 */
import { METODOS_DA_BIBLIOTECA } from '@/dominio/biblioteca';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { CHAVES_DE_QUEM_PEDE } from './chaves-dos-metodos';
import type { FonteDeDados } from './fonte-de-dados';
import { CHAVES_DO_CATALOGO, FONTE_DOS_MODELOS } from './plataforma';

/** Os únicos métodos dos repositórios que a rota da biblioteca aceita (`@/dominio/biblioteca`, a tela usa a mesma lista). */
export { METODOS_DA_BIBLIOTECA };

/** Onde o navegador busca as fotos, os vídeos e as imagens das embalagens da biblioteca (a rota confere a plataforma). */
export const CAMINHO_DAS_MIDIAS_DA_BIBLIOTECA = '/api/plataforma/biblioteca/midia/';

/** Os endereços `/api/midia/...` do resultado passam a ser os da biblioteca (os de sempre abririam os da loja do endereço). */
export function comMidiasDaBiblioteca(valor: unknown): unknown {
  if (typeof valor === 'string') return valor.startsWith('/api/midia/') ? CAMINHO_DAS_MIDIAS_DA_BIBLIOTECA + valor.slice('/api/midia/'.length) : valor;
  if (Array.isArray(valor)) return valor.map(comMidiasDaBiblioteca);
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, comMidiasDaBiblioteca(v)]));
  return valor;
}

/** TEXTOS PARA A DONA APROVAR (12/11/2026). */
export const MENSAGEM_ITEM_DA_BIBLIOTECA_DESCONHECIDO = 'Este item não está mais na biblioteca. Atualize a lista.';
export const MENSAGEM_EMBALAGEM_EM_USO = 'Esta embalagem é usada por um produto da biblioteca. Troque a embalagem do produto antes de excluir.';

const chaveDaImagemDaEmbalagem = (id: string) => `encomendas:embalagem-imagem:${id}`;
const arquivosDoProduto = (p: Produto) =>
  [...(p.fotos ?? []), ...(p.videos ?? []), ...(p.video ? [p.video] : [])].flatMap((m) => [PREFIXO_DAS_MIDIAS + m.id, ...(m.miniatura ? [PREFIXO_DAS_MIDIAS + m.miniatura] : [])]);

/**
 * Excluir um produto ou uma embalagem da biblioteca (os repositórios não têm: nas lojas eles saem da vitrine, não do
 * cadastro). O produto sai com as fotos e os vídeos dele (um arquivo que outro produto usa fica); a embalagem em uso por um
 * produto é recusada (`MENSAGEM_EMBALAGEM_EM_USO`). As cópias que as lojas já fizeram ficam com elas (são independentes).
 */
export async function excluirDaBiblioteca(fonte: FonteDeDados, tipo: 'produto' | 'embalagem', id: string) {
  const exec = fonte.abrir(FONTE_DOS_MODELOS);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, CHAVES_DO_CATALOGO.produtos, CHAVES_DO_CATALOGO.embalagens]);
  await exec.executar(async (repos, arm) => {
    const lerLista = <T>(chave: string, padrao: () => Promise<T[]>) => {
      const texto = arm.getItem(chave);
      return texto === null ? padrao() : Promise.resolve(JSON.parse(texto) as T[]);
    };
    // sem lista gravada, a que os repositórios mostram (a semente)
    const produtos = await lerLista<Produto>(CHAVES_DO_CATALOGO.produtos, () => repos.produtos.listar());
    if (tipo === 'produto') {
      const produto = produtos.find((p) => p.id === id);
      if (!produto) throw new Error(MENSAGEM_ITEM_DA_BIBLIOTECA_DESCONHECIDO);
      const ficam = produtos.filter((p) => p !== produto);
      const emUso = new Set(ficam.flatMap(arquivosDoProduto));
      for (const chave of arquivosDoProduto(produto)) if (!emUso.has(chave)) arm.removeItem(chave);
      arm.setItem(CHAVES_DO_CATALOGO.produtos, JSON.stringify(ficam));
      return;
    }
    const embalagens = await lerLista<Embalagem>(CHAVES_DO_CATALOGO.embalagens, async () => (await repos.embalagens.listar()).map(({ imagem: _i, ...e }) => e));
    if (!embalagens.some((e) => e.id === id)) throw new Error(MENSAGEM_ITEM_DA_BIBLIOTECA_DESCONHECIDO);
    if (produtos.some((p) => p.embalagemId === id)) throw new Error(MENSAGEM_EMBALAGEM_EM_USO);
    arm.setItem(CHAVES_DO_CATALOGO.embalagens, JSON.stringify(embalagens.filter((e) => e.id !== id)));
    arm.removeItem(chaveDaImagemDaEmbalagem(id));
  });
}
