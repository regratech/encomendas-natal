import { describe, expect, it } from 'vitest';
import { aoGravarNoServidor, criarRepositoriosRemotos, type Buscar } from './remotos';

/** Um servidor de mentira: conta os pedidos e responde depois de `liberar()`. */
function servidor(responder: (corpo: { grupo: string; metodo: string }) => unknown) {
  const pedidos: string[] = [];
  const esperando: (() => void)[] = [];
  const buscar: Buscar = async (_endereco, opcoes) => {
    const corpo = JSON.parse(String(opcoes?.body)) as { grupo: string; metodo: string };
    pedidos.push(`${corpo.grupo}.${corpo.metodo}`);
    await new Promise<void>((pronto) => esperando.push(pronto));
    return new Response(JSON.stringify(responder(corpo)), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const liberar = () => esperando.splice(0).forEach((f) => f());
  return { buscar, pedidos, liberar };
}

describe('repositórios remotos: leituras iguais ao mesmo tempo e a versão das gravações', () => {
  it('a mesma leitura pedida duas vezes ao mesmo tempo vai uma vez só; cada uma recebe a sua cópia', async () => {
    const s = servidor(() => ({ resultado: [{ id: 'r1', nome: 'Receita' }], vazio: false }));
    const repos = criarRepositoriosRemotos('/api', s.buscar);
    const a = repos.receitas.listar();
    const b = repos.receitas.listar();
    await new Promise((r) => setTimeout(r, 0));
    s.liberar();
    const [ra, rb] = await Promise.all([a, b]);
    expect(s.pedidos).toEqual(['receitas.listar']);
    expect(ra).toEqual(rb);
    expect(ra).not.toBe(rb);
    // terminada, a próxima leitura vai de novo ao servidor
    const c = repos.receitas.listar();
    await new Promise((r) => setTimeout(r, 0));
    s.liberar();
    await c;
    expect(s.pedidos).toEqual(['receitas.listar', 'receitas.listar']);
  });

  it('gravações iguais nunca se juntam', async () => {
    const s = servidor(() => ({ resultado: null, vazio: true }));
    const repos = criarRepositoriosRemotos('/api', s.buscar);
    const a = repos.precos.definir('Farinha', 5);
    const b = repos.precos.definir('Farinha', 5);
    await new Promise((r) => setTimeout(r, 0));
    s.liberar();
    await Promise.all([a, b]);
    expect(s.pedidos).toEqual(['precos.definir', 'precos.definir']);
  });

  it('a gravação avisa a versão nova que o servidor devolveu', async () => {
    const s = servidor(({ metodo }) => (metodo === 'salvar' ? { resultado: null, vazio: true, versao: 42 } : { resultado: [], vazio: false }));
    const repos = criarRepositoriosRemotos('/api', s.buscar);
    const versoes: number[] = [];
    const parar = aoGravarNoServidor((v) => versoes.push(v));
    const leitura = repos.veiculos.listar();
    const gravacao = repos.veiculos.salvar({ id: 'v1' } as never);
    await new Promise((r) => setTimeout(r, 0));
    s.liberar();
    await Promise.all([leitura, gravacao]);
    parar();
    expect(versoes).toEqual([42]);
  });
});
