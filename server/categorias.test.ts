/**
 * As categorias da vitrine de cada buffet (pedido da dona de 04/11/2026), pela API como um navegador de verdade: sem
 * nada guardado valem as de fábrica; só o administrador cria, renomeia, exclui e ordena; a vitrine (qualquer visitante)
 * lê a lista, porque a ordem dela é a ordem das abas. Renomear e excluir movendo trocam o nome nos produtos e nas
 * receitas na mesma chamada.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import {
  CATEGORIAS_DE_FABRICA,
  MENSAGEM_CATEGORIA_REPETIDA,
  MENSAGEM_CATEGORIA_SEM_NOME,
  MENSAGEM_ESCOLHA_O_DESTINO,
  MENSAGEM_PELO_MENOS_UMA_CATEGORIA,
} from '@/dominio/categorias';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

async function cenario() {
  const app = criarAppDeTeste(criarArmazenamento());
  const adm = navegador(app);
  await adm.entrarComoAdm();
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  const ana = navegador(app);
  await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  return { app, ana, repos };
}

const categoriasDos = <T extends { categoria: string }>(lista: T[], categoria: string) => lista.filter((x) => x.categoria === categoria).length;

describe('categorias da vitrine', () => {
  it('sem nada guardado, a lista é a de fábrica (também nos repositórios locais)', async () => {
    const { repos } = await cenario();
    expect(await repos.categorias.listar()).toEqual([...CATEGORIAS_DE_FABRICA]);
    expect(await criarRepositoriosLocais(criarArmazenamento()).categorias.listar()).toEqual([...CATEGORIAS_DE_FABRICA]);
  });

  it('criar: entra no fim; vazio e repetido (sem olhar maiúsculas) são recusados', async () => {
    const { repos } = await cenario();
    expect(await repos.categorias.criar('  Bebidas ')).toEqual([...CATEGORIAS_DE_FABRICA, 'Bebidas']);
    await expect(repos.categorias.criar('   ')).rejects.toThrow(MENSAGEM_CATEGORIA_SEM_NOME);
    await expect(repos.categorias.criar('TORTAS')).rejects.toThrow(MENSAGEM_CATEGORIA_REPETIDA);
    expect(await repos.categorias.listar()).toEqual([...CATEGORIAS_DE_FABRICA, 'Bebidas']);
  });

  it('renomear troca o nome nos produtos e nas receitas; só mudar as maiúsculas vale', async () => {
    const { repos } = await cenario();
    const tortasAntes = categoriasDos(await repos.produtos.listar(), 'Tortas');
    const receitasAntes = categoriasDos(await repos.receitas.listar(), 'Tortas');
    expect(tortasAntes).toBeGreaterThan(0);
    expect(receitasAntes).toBeGreaterThan(0);

    expect(await repos.categorias.renomear('Tortas', 'Tortas doces')).toEqual(['Tortas doces', ...CATEGORIAS_DE_FABRICA.slice(1)]);
    expect(categoriasDos(await repos.produtos.listar(), 'Tortas')).toBe(0);
    expect(categoriasDos(await repos.produtos.listar(), 'Tortas doces')).toBe(tortasAntes);
    expect(categoriasDos(await repos.receitas.listar(), 'Tortas doces')).toBe(receitasAntes);

    expect(await repos.categorias.renomear('tortas doces', 'TORTAS DOCES')).toEqual(['TORTAS DOCES', ...CATEGORIAS_DE_FABRICA.slice(1)]);
    expect(categoriasDos(await repos.produtos.listar(), 'TORTAS DOCES')).toBe(tortasAntes);
    await expect(repos.categorias.renomear('TORTAS DOCES', 'saladas')).rejects.toThrow(MENSAGEM_CATEGORIA_REPETIDA);
  });

  it('excluir: com produtos pede o destino e move tudo; sem produtos sai direto; a última não sai', async () => {
    const { repos } = await cenario();
    const saladas = categoriasDos(await repos.produtos.listar(), 'Saladas');
    const sobremesas = categoriasDos(await repos.produtos.listar(), 'Sobremesas');
    const receitasDeSaladas = categoriasDos(await repos.receitas.listar(), 'Saladas');
    const receitasDeSobremesas = categoriasDos(await repos.receitas.listar(), 'Sobremesas');

    await expect(repos.categorias.excluir('Saladas')).rejects.toThrow(MENSAGEM_ESCOLHA_O_DESTINO);
    await expect(repos.categorias.excluir('Saladas', 'Saladas')).rejects.toThrow(MENSAGEM_ESCOLHA_O_DESTINO);
    expect(await repos.categorias.excluir('Saladas', 'Sobremesas')).toEqual(CATEGORIAS_DE_FABRICA.filter((c) => c !== 'Saladas'));
    expect(categoriasDos(await repos.produtos.listar(), 'Saladas')).toBe(0);
    expect(categoriasDos(await repos.produtos.listar(), 'Sobremesas')).toBe(saladas + sobremesas);
    expect(categoriasDos(await repos.receitas.listar(), 'Sobremesas')).toBe(receitasDeSaladas + receitasDeSobremesas);

    // sem produtos nem receitas, sai sem destino
    await repos.categorias.criar('Bebidas');
    expect(await repos.categorias.excluir('Bebidas')).toEqual(CATEGORIAS_DE_FABRICA.filter((c) => c !== 'Saladas'));

    // até sobrar uma: a última é recusada
    for (const c of ['Pratos Principais', 'Acompanhamentos', 'Sobremesas']) await repos.categorias.excluir(c, 'Tortas');
    expect(await repos.categorias.listar()).toEqual(['Tortas']);
    await expect(repos.categorias.excluir('Tortas')).rejects.toThrow(MENSAGEM_PELO_MENOS_UMA_CATEGORIA);
    expect(await repos.categorias.listar()).toEqual(['Tortas']);
  });

  it('o produto de uma categoria renomeada ou nova grava (salvar e criar conferem a lista do buffet)', async () => {
    const { repos } = await cenario();
    await repos.categorias.renomear('Tortas', 'Tortas doces');
    const torta = (await repos.produtos.listar()).find((p) => p.categoria === 'Tortas doces')!;
    await repos.produtos.salvar({ ...torta, descricao: 'Nova descrição' });
    expect((await repos.produtos.listar()).find((p) => p.id === torta.id)).toMatchObject({ categoria: 'Tortas doces', descricao: 'Nova descrição' });

    await repos.categorias.criar('Bebidas');
    const novo = await repos.produtos.criar({ nome: 'Suco de uva', categoria: 'Bebidas', disponibilidade: 'a-venda', embalagemId: '', modoDePreco: 'informado', precoInformado: 12 });
    expect(novo.categoria).toBe('Bebidas');
    // uma categoria fora da lista (a de fábrica que saiu) é recusada no produto novo
    await expect(repos.produtos.criar({ nome: 'Torta x', categoria: 'Tortas', disponibilidade: 'a-venda', embalagemId: '', modoDePreco: 'informado', precoInformado: 12 })).rejects.toThrow(
      'Escolha a categoria do produto.',
    );
  });

  it('o produto antigo com categoria fora da lista continua gravando com ela; trocar para outra fora da lista não vale', async () => {
    const armazenamento = criarArmazenamento();
    const local = criarRepositoriosLocais(armazenamento);
    const [primeiro, ...resto] = await local.produtos.listar();
    armazenamento.setItem('encomendas:produtos', JSON.stringify([{ ...primeiro, categoria: 'Antiga' }, ...resto]));
    await local.produtos.salvar({ ...primeiro, categoria: 'Antiga', descricao: 'Ainda vale' });
    expect((await local.produtos.listar())[0]).toMatchObject({ categoria: 'Antiga', descricao: 'Ainda vale' });
    await expect(local.produtos.salvar({ ...primeiro, categoria: 'Outra antiga' })).rejects.toThrow('Escolha a categoria do produto.');
  });

  it('mover muda a ordem', async () => {
    const { repos } = await cenario();
    expect(await repos.categorias.mover('Saladas', 'acima')).toEqual(['Saladas', 'Tortas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    expect(await repos.categorias.mover('Tortas', 'abaixo')).toEqual(['Saladas', 'Pratos Principais', 'Tortas', 'Acompanhamentos', 'Sobremesas']);
    expect(await repos.categorias.listar()).toEqual(['Saladas', 'Pratos Principais', 'Tortas', 'Acompanhamentos', 'Sobremesas']);
  });

  it('cliente e visitante não criam, renomeiam, excluem nem movem; a vitrine (qualquer um) lista na ordem do buffet', async () => {
    const { app, ana, repos } = await cenario();
    await repos.categorias.mover('Sobremesas', 'acima');
    const visitante = navegador(app);
    for (const quem of [ana, visitante]) {
      const status = quem === ana ? 403 : 401;
      expect((await quem.chamar('categorias', 'criar', 'Bebidas')).status).toBe(status);
      expect((await quem.chamar('categorias', 'renomear', 'Tortas', 'Bolos')).status).toBe(status);
      expect((await quem.chamar('categorias', 'excluir', 'Tortas', 'Saladas')).status).toBe(status);
      expect((await quem.chamar('categorias', 'mover', 'Tortas', 'abaixo')).status).toBe(status);
      expect(await resultado(quem.chamar('categorias', 'listar'))).toEqual(['Tortas', 'Saladas', 'Pratos Principais', 'Sobremesas', 'Acompanhamentos']);
    }
    expect(await repos.categorias.listar()).toEqual(['Tortas', 'Saladas', 'Pratos Principais', 'Sobremesas', 'Acompanhamentos']);
  });
});
