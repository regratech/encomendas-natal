import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { abrirNoAdm, criarInsumo, lancar, type Usuario } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

// o botão está escondido desde 04/11/2026 (a dona tem ajustes para depois): aqui ele é ligado para testar a tela
vi.mock('./inventario-na-tela', () => ({ INVENTARIO_NA_TELA: true }));

/** O Inventário na tela (pedido da dona de 03/11/2026): a contagem do estoque digitada na lista de insumos. */

const janela = () => within(screen.getByRole('dialog', { name: 'Inventário' }));
const linhas = () => within(janela().getByRole('list', { name: 'Inventário' }));
const linhaDe = (nome: string) => linhas().getByText(nome).closest('li') as HTMLElement;
const contado = (nome: string) => janela().getByRole('textbox', { name: `Contado: ${nome}` });
const nomesNaLista = () => [...janela().getByRole('list', { name: 'Inventário' }).querySelectorAll(':scope > li')].map((li) => li.querySelector('[data-nome]')?.textContent);

/** Leite e Açúcar contáveis (o Leite com 500 g; o Açúcar nunca informado), o Sal marcado "Não uso" e o Fubá desativado. */
async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const leite = await criarInsumo(repos, { nome: 'Leite Teta' });
  const acucar = await criarInsumo(repos, { nome: 'Açúcar Teta' });
  await criarInsumo(repos, { nome: 'Sal Teta', naoUso: true });
  const fuba = await criarInsumo(repos, { nome: 'Fubá Teta' });
  await repos.insumos.definirAtivo(fuba.id, false);
  await lancar(repos, { alvo: 'insumo', alvoId: leite.id, tipo: 'compra', quantidade: 500, unidade: 'g' });
  return { repos, leite, acucar };
}

async function abrirInventario(repos: Repositorios) {
  const { u } = await abrirNoAdm('/adm/insumos', repos);
  await screen.findByRole('list', { name: 'Insumos' });
  await u.click(screen.getByRole('button', { name: 'Inventário' }));
  await screen.findByRole('dialog', { name: 'Inventário' });
  await buscar(u, 'teta');
  return u;
}
async function buscar(u: Usuario, texto: string) {
  const campo = janela().getByRole('searchbox', { name: 'Buscar por nome ou código' });
  await u.clear(campo);
  if (texto) await u.type(campo, texto);
}
/** Sem o nome de quem entrou (tela sem servidor), a tela pede o responsável, como a importação da planilha. */
async function salvar(u: Usuario) {
  const responsavel = janela().queryByRole('textbox', { name: 'Responsável' });
  if (responsavel && !(responsavel as HTMLInputElement).value) await u.type(responsavel, 'Dona');
  await u.click(janela().getByRole('button', { name: 'Salvar inventário' }));
}

describe('ADM: Inventário', () => {
  it('lista os insumos ativos e sem "Não uso", com o Saldo atual ("—" quando nunca informado) e o Contado em branco; a busca filtra', async () => {
    const { repos } = await preparar();
    const u = await abrirInventario(repos);
    expect(janela().getByText('Insumo')).toBeInTheDocument();
    expect(janela().getByText('Saldo atual')).toBeInTheDocument();
    expect(janela().getByText('Contado')).toBeInTheDocument();
    expect(nomesNaLista()).toEqual(['Açúcar Teta', 'Leite Teta']);
    expect(linhaDe('Leite Teta')).toHaveTextContent('500 g');
    expect(linhaDe('Açúcar Teta')).toHaveTextContent('—');
    expect(contado('Leite Teta')).toHaveValue('');
    expect(contado('Leite Teta')).toHaveAttribute('inputmode', 'decimal');
    await buscar(u, 'leite teta');
    expect(nomesNaLista()).toEqual(['Leite Teta']);
  });

  it('0 no Leite e 3 no Açúcar: "Salvar inventário" manda só essas duas linhas, avisa e leva o saldo ao contado', async () => {
    const { repos, leite, acucar } = await preparar();
    const inventario = vi.spyOn(repos.estoque, 'inventario');
    const u = await abrirInventario(repos);
    await u.type(contado('Leite Teta'), '0');
    await u.type(contado('Açúcar Teta'), '3');
    await salvar(u);
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 2 itens ajustados.');
    expect(inventario).toHaveBeenCalledTimes(1);
    const enviado = inventario.mock.calls[0][0];
    expect(enviado.inventarioId).toBeTruthy();
    expect(enviado.responsavel).toBe('Dona');
    expect(enviado.linhas).toEqual([
      { insumoId: acucar.id, contado: 3, unidade: 'g' },
      { insumoId: leite.id, contado: 0, unidade: 'g' },
    ]);
    const saldos = Object.fromEntries((await repos.insumos.listar()).map((i) => [i.id, i.saldo]));
    expect(saldos[leite.id]).toBe(0);
    expect(saldos[acucar.id]).toBe(3);
    // as linhas salvas saem do formulário
    await waitFor(() => expect(contado('Leite Teta')).toHaveValue(''));
    expect(contado('Açúcar Teta')).toHaveValue('');
  });

  it('a vírgula vale como decimal; Enter passa para o próximo Contado', async () => {
    const { repos, acucar } = await preparar();
    const inventario = vi.spyOn(repos.estoque, 'inventario');
    const u = await abrirInventario(repos);
    await u.type(contado('Açúcar Teta'), '2,5{Enter}');
    expect(contado('Leite Teta')).toHaveFocus();
    await salvar(u);
    await janela().findByRole('status');
    expect(inventario.mock.calls[0][0].linhas).toEqual([{ insumoId: acucar.id, contado: 2.5, unidade: 'g' }]);
  });

  it('tudo em branco: avisa para preencher e não manda nada', async () => {
    const { repos } = await preparar();
    const inventario = vi.spyOn(repos.estoque, 'inventario');
    const u = await abrirInventario(repos);
    await u.click(janela().getByRole('button', { name: 'Salvar inventário' }));
    expect(await janela().findByText('Preencha a quantidade contada de pelo menos um item.')).toBeInTheDocument();
    expect(inventario).not.toHaveBeenCalled();
  });

  it('a linha recusada fica com a mensagem dela; as salvas somem; salvar de novo é outro inventário', async () => {
    const { repos, leite, acucar } = await preparar();
    const inventario = vi.spyOn(repos.estoque, 'inventario').mockResolvedValueOnce({ ajustados: 1, iguais: 0, recusados: [{ insumoId: acucar.id, erro: 'Insumo não encontrado.' }] });
    const u = await abrirInventario(repos);
    await u.type(contado('Leite Teta'), '0');
    await u.type(contado('Açúcar Teta'), '3');
    // a busca esconde o Açúcar; a recusa limpa a busca para a linha recusada aparecer com a mensagem
    await buscar(u, 'leite teta');
    expect(nomesNaLista()).toEqual(['Leite Teta']);
    await salvar(u);
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    expect(janela().getByRole('searchbox', { name: 'Buscar por nome ou código' })).toHaveValue('');
    await waitFor(() => expect(nomesNaLista()).toContain('Açúcar Teta'));
    expect(within(linhaDe('Açúcar Teta')).getByText('Insumo não encontrado.')).toBeInTheDocument();
    expect(contado('Açúcar Teta')).toHaveValue('3');
    expect(contado('Leite Teta')).toHaveValue('');
    expect(linhaDe('Leite Teta')).not.toHaveTextContent('Insumo não encontrado.');
    await salvar(u);
    await waitFor(() => expect(inventario).toHaveBeenCalledTimes(2));
    expect(inventario.mock.calls[1][0].linhas).toEqual([{ insumoId: acucar.id, contado: 3, unidade: 'g' }]);
    expect(inventario.mock.calls[1][0].inventarioId).not.toBe(inventario.mock.calls[0][0].inventarioId);
    expect(inventario.mock.calls[0][0].linhas.map((l) => l.insumoId)).toContain(leite.id);
  });

  it('a falha ao gravar mostra o erro de quando não salva e guarda o que foi digitado; tentar de novo é o mesmo inventário', async () => {
    const { repos } = await preparar();
    const inventario = vi.spyOn(repos.estoque, 'inventario').mockRejectedValueOnce(new Error('Sem espaço no navegador'));
    const u = await abrirInventario(repos);
    await u.type(contado('Leite Teta'), '0');
    await salvar(u);
    expect(await janela().findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(contado('Leite Teta')).toHaveValue('0');
    await salvar(u);
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    expect(inventario).toHaveBeenCalledTimes(2);
    expect(inventario.mock.calls[1][0].inventarioId).toBe(inventario.mock.calls[0][0].inventarioId);
  });

  it('corrigir a contagem depois de uma falha ao gravar é outro inventário: o valor corrigido nunca é ignorado', async () => {
    const { repos, leite } = await preparar();
    const inventario = vi.spyOn(repos.estoque, 'inventario').mockRejectedValueOnce(new Error('Sem espaço no navegador'));
    const u = await abrirInventario(repos);
    await u.type(contado('Leite Teta'), '0');
    await salvar(u);
    expect(await janela().findByText('Não foi possível salvar.')).toBeInTheDocument();
    await u.clear(contado('Leite Teta'));
    await u.type(contado('Leite Teta'), '2');
    await salvar(u);
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    expect(inventario).toHaveBeenCalledTimes(2);
    expect(inventario.mock.calls[1][0].linhas).toEqual([{ insumoId: leite.id, contado: 2, unidade: 'g' }]);
    expect(inventario.mock.calls[1][0].inventarioId).not.toBe(inventario.mock.calls[0][0].inventarioId);
  });

  it('a cozinha não vê o Inventário', async () => {
    const SENHA = 'cozinha1';
    const repos = criarRepositoriosLocais(localStorage);
    await repos.usuarios.salvar({ nome: 'Cozinha Central', contato: '(11) 91234-5678', login: 'cozinha@equipe.com', perfil: 'cozinha', senha: SENHA });
    const u = userEvent.setup();
    renderizarApp('/adm/insumos', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), 'cozinha@equipe.com');
    await u.type(screen.getByLabelText('Senha'), SENHA);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Inventário' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Insumos' })).toBeNull();
  });
});
