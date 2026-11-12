/**
 * "Todas" na vitrine (pedido da dona de 12/11/2026) pelo servidor, como um navegador de verdade: como mostrar os
 * produtos (cardápio completo ou com "Ver todas") e os destaques de cada categoria ficam na configuração da loja, saem
 * para a vitrine (campos públicos) e o servidor confere (só as duas opções; até 4 destaques por categoria, de produtos
 * que existem).
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { MENSAGEM_COMO_MOSTRAR_TODAS, MENSAGEM_DESTAQUE_INVALIDO, MENSAGEM_LIMITE_DE_DESTAQUES } from '@/dominio/todas-na-vitrine';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

async function cenario() {
  const armazenamento = criarArmazenamento();
  const app = criarAppDeTeste(armazenamento);
  const adm = navegador(app);
  expect((await adm.entrarComoAdm()).status).toBe(200);
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  return { armazenamento, app, repos, anonimo: navegador(app) };
}

describe('servidor: "Todas" na vitrine', () => {
  it('grava a opção e os destaques, e a vitrine (quem não é administrador) recebe os dois', async () => {
    const { repos, anonimo } = await cenario();
    const produtos = await repos.produtos.listar();
    const categoria = produtos[0].categoria;
    const daCategoria = produtos.filter((p) => p.categoria === categoria).map((p) => p.id);
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), comoMostrarTodas: 'cardapio-completo', destaquesNaCategoria: daCategoria.slice(0, 2) });
    const publica = await resultado<Record<string, unknown>>(anonimo.chamar('configuracao', 'obter'));
    expect(publica).toMatchObject({ comoMostrarTodas: 'cardapio-completo', destaquesNaCategoria: daCategoria.slice(0, 2) });
  });

  it('recusa opção desconhecida, produto que não existe e o quinto destaque da mesma categoria', async () => {
    const { repos } = await cenario();
    const atual = await repos.configuracao.obter();
    const produtos = await repos.produtos.listar();
    const categoria = produtos.map((p) => p.categoria).find((c) => produtos.filter((p) => p.categoria === c).length > 4)!;
    const cheia = produtos.filter((p) => p.categoria === categoria);
    await expect(repos.configuracao.salvar({ ...atual, comoMostrarTodas: 'tudo' as never })).rejects.toThrow(MENSAGEM_COMO_MOSTRAR_TODAS);
    await expect(repos.configuracao.salvar({ ...atual, destaquesNaCategoria: ['nao-existe'] })).rejects.toThrow(MENSAGEM_DESTAQUE_INVALIDO);
    await expect(repos.configuracao.salvar({ ...atual, destaquesNaCategoria: cheia.slice(0, 5).map((p) => p.id) })).rejects.toThrow(MENSAGEM_LIMITE_DE_DESTAQUES);
    // 4 passam
    await repos.configuracao.salvar({ ...atual, destaquesNaCategoria: cheia.slice(0, 4).map((p) => p.id) });
    expect((await repos.configuracao.obter()).destaquesNaCategoria).toEqual(cheia.slice(0, 4).map((p) => p.id));
  });

  it('um destaque guardado de um produto que saiu do catálogo some sem travar a gravação de outra parte', async () => {
    const { armazenamento, repos } = await cenario();
    const [primeiro] = await repos.produtos.listar();
    const guardada = JSON.parse(armazenamento.getItem('encomendas:configuracao') ?? '{"chavePix":"","whatsapp":""}') as Record<string, unknown>;
    armazenamento.setItem('encomendas:configuracao', JSON.stringify({ ...guardada, destaquesNaCategoria: [primeiro.id, 'apagado'] }));
    const atual = await repos.configuracao.obter();
    await repos.configuracao.salvar({ ...atual, modoDaVitrine: { computador: 'cartoes', celular: 'cartoes' } });
    expect((await repos.configuracao.obter()).destaquesNaCategoria).toEqual([primeiro.id]);
  });
});
