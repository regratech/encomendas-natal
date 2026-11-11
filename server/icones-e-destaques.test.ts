/**
 * A vitrine viva (pedido da dona de 11/11/2026), pela API como um navegador de verdade: o ícone de cada categoria (só o
 * administrador escolhe; a vitrine, qualquer visitante, lê) e o "Destaque na vitrine" do produto, que chega à loja.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { MENSAGEM_ICONE_INVALIDO } from '@/dominio/icones-das-categorias';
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

describe('ícones das categorias', () => {
  it('sem nada guardado, nenhuma categoria tem ícone; o administrador põe, troca e tira', async () => {
    const { repos } = await cenario();
    expect(await repos.categorias.icones()).toEqual({});
    expect(await repos.categorias.definirIcone('Tortas', 'fatia-de-bolo')).toEqual({ Tortas: 'fatia-de-bolo' });
    expect(await repos.categorias.definirIcone('saladas', 'salada')).toEqual({ Tortas: 'fatia-de-bolo', Saladas: 'salada' });
    expect(await repos.categorias.definirIcone('Tortas', 'bolo')).toEqual({ Tortas: 'bolo', Saladas: 'salada' });
    expect(await repos.categorias.definirIcone('Tortas', null)).toEqual({ Saladas: 'salada' });
    expect(await repos.categorias.icones()).toEqual({ Saladas: 'salada' });
  });

  it('ícone fora da lista é recusado; categoria fora da lista não muda nada', async () => {
    const { repos } = await cenario();
    await expect(repos.categorias.definirIcone('Tortas', 'foguete')).rejects.toThrow(MENSAGEM_ICONE_INVALIDO);
    expect(await repos.categorias.definirIcone('Bebidas', 'bebida')).toEqual({});
  });

  it('renomear leva o ícone junto; excluir tira o ícone da categoria', async () => {
    const { repos } = await cenario();
    await repos.categorias.definirIcone('Tortas', 'bolo');
    await repos.categorias.definirIcone('Saladas', 'salada');
    await repos.categorias.renomear('Tortas', 'Tortas doces');
    expect(await repos.categorias.icones()).toEqual({ 'Tortas doces': 'bolo', Saladas: 'salada' });
    await repos.categorias.excluir('Saladas', 'Sobremesas');
    expect(await repos.categorias.icones()).toEqual({ 'Tortas doces': 'bolo' });
  });

  it('cliente e visitante leem os ícones, mas não escolhem', async () => {
    const { app, ana, repos } = await cenario();
    await repos.categorias.definirIcone('Tortas', 'bolo');
    const visitante = navegador(app);
    for (const quem of [ana, visitante]) {
      expect((await quem.chamar('categorias', 'definirIcone', 'Tortas', 'pizza')).status).toBe(quem === ana ? 403 : 401);
      expect(await resultado(quem.chamar('categorias', 'icones'))).toEqual({ Tortas: 'bolo' });
    }
  });
});

describe('destaque na vitrine', () => {
  it('o produto marcado chega à loja com o destaque; os outros, sem; desmarcar tira', async () => {
    const { ana, repos } = await cenario();
    const [primeiro, segundo] = await repos.produtos.listar();
    expect(primeiro.destaqueNaVitrine).toBeUndefined();
    await repos.produtos.salvar({ ...primeiro, destaqueNaVitrine: true });
    expect((await repos.produtos.listar()).find((p) => p.id === primeiro.id)?.destaqueNaVitrine).toBe(true);

    const daLoja = (await resultado(ana.chamar('produtos', 'listar'))) as { id: string; destaqueNaVitrine?: boolean }[];
    expect(daLoja.find((p) => p.id === primeiro.id)?.destaqueNaVitrine).toBe(true);
    expect(daLoja.find((p) => p.id === segundo.id)).not.toHaveProperty('destaqueNaVitrine');

    const { destaqueNaVitrine: _d, ...semDestaque } = (await repos.produtos.listar()).find((p) => p.id === primeiro.id)!;
    await repos.produtos.salvar(semDestaque);
    expect((await repos.produtos.listar()).find((p) => p.id === primeiro.id)).not.toHaveProperty('destaqueNaVitrine');
  });

  it('só o verdadeiro fica guardado: outro valor some', async () => {
    const { repos } = await cenario();
    const [primeiro] = await repos.produtos.listar();
    await repos.produtos.salvar({ ...primeiro, destaqueNaVitrine: 'sim' as unknown as boolean });
    expect((await repos.produtos.listar()).find((p) => p.id === primeiro.id)).not.toHaveProperty('destaqueNaVitrine');
  });

  it('o produto novo pode nascer em destaque', async () => {
    const { repos } = await cenario();
    const novo = await repos.produtos.criar({ nome: 'Panetone', categoria: 'Sobremesas', disponibilidade: 'a-venda', embalagemId: '', modoDePreco: 'informado', precoInformado: 60, destaqueNaVitrine: true });
    expect(novo.destaqueNaVitrine).toBe(true);
  });
});
