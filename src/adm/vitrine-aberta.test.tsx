/**
 * Configurações › Informações do buffet › Vitrine aberta (06/11/2026): a chave manual e o horário automático, com a
 * semana começando na segunda, como o horário de retirada.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

async function abrir() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp('/adm/configuracoes', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByLabelText('Chave PIX');
  return { u, repos, parte: within(await screen.findByRole('region', { name: 'Vitrine aberta' })) };
}

describe('ADM: vitrine aberta', () => {
  it('de fábrica: ligada e sem o horário automático', async () => {
    const { parte } = await abrir();
    const botao = parte.getByRole('button', { name: 'Vitrine Ligada' });
    expect(botao).toHaveAttribute('aria-pressed', 'true');
    expect(botao).toHaveTextContent('Ligada');
    expect(parte.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' })).not.toBeChecked();
    expect(parte.queryByRole('list', { name: 'Horário da vitrine' })).toBeNull();
  });

  it('o horário automático: a semana começa na segunda; salva os dias abertos; só confere o formato (o fim antes do início vale: a madrugada)', async () => {
    const { u, repos, parte } = await abrir();
    await u.click(parte.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' }));
    const dias = within(parte.getByRole('list', { name: 'Horário da vitrine' })).getAllByRole('listitem');
    expect(dias.map((d) => d.getAttribute('aria-label'))).toEqual(['Segunda-Feira', 'Terça-Feira', 'Quarta-Feira', 'Quinta-Feira', 'Sexta-Feira', 'Sábado', 'Domingo']);
    await u.click(parte.getByRole('checkbox', { name: 'Segunda-Feira' }));
    await u.type(parte.getByLabelText('Segunda-Feira: início'), '18');
    await u.type(parte.getByLabelText('Segunda-Feira: fim'), '0200');
    await u.click(parte.getByRole('button', { name: 'Salvar vitrine' }));
    expect(await parte.findByText('Segunda-Feira: informe o início e o fim no formato 09:00.')).toBeInTheDocument();
    expect((await repos.configuracao.obter()).vitrineAberta).toBeUndefined();
    await u.clear(parte.getByLabelText('Segunda-Feira: início'));
    await u.type(parte.getByLabelText('Segunda-Feira: início'), '1800');
    await u.click(parte.getByRole('button', { name: 'Salvar vitrine' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).vitrineAberta?.automatico).toBe(true));
    const guardada = (await repos.configuracao.obter()).vitrineAberta!;
    expect(guardada.ligada).toBe(true);
    expect(guardada.dias[1]).toEqual({ aberto: true, inicio: '18:00', fim: '02:00' });
    expect(guardada.dias.filter((d) => d.aberto)).toHaveLength(1);
  });

  it('o botão liga e desliga na hora: um clique grava só a vitrine ligada ou desligada, sem o horário ainda não salvo', async () => {
    const { u, repos, parte } = await abrir();
    await u.click(parte.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' }));
    await u.click(parte.getByRole('button', { name: 'Vitrine Ligada' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).vitrineAberta?.ligada).toBe(false));
    expect((await repos.configuracao.obter()).vitrineAberta?.automatico).toBe(false);
    const desligado = parte.getByRole('button', { name: 'Vitrine Desligada' });
    expect(desligado).toHaveAttribute('aria-pressed', 'false');
    expect(desligado).toHaveTextContent('Desligada');
    // o horário sendo mudado continua na tela
    expect(parte.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' })).toBeChecked();
    await waitFor(() => expect(desligado).toBeEnabled());
    await u.click(desligado);
    await waitFor(async () => expect((await repos.configuracao.obter()).vitrineAberta?.ligada).toBe(true));
    expect(await parte.findByRole('button', { name: 'Vitrine Ligada' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('se não gravar, o botão volta e aparece o aviso', async () => {
    const { u, repos, parte } = await abrir();
    vi.spyOn(repos.configuracao, 'salvar').mockRejectedValueOnce(new Error('falhou'));
    await u.click(parte.getByRole('button', { name: 'Vitrine Ligada' }));
    expect(await parte.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(parte.getByRole('button', { name: 'Vitrine Ligada' })).toHaveAttribute('aria-pressed', 'true');
    expect((await repos.configuracao.obter()).vitrineAberta).toBeUndefined();
  });
});
