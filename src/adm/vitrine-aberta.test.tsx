/**
 * Configurações › Informações do buffet › Vitrine aberta (06/11/2026): a chave manual e o horário automático, com a
 * semana começando na segunda, como o horário de retirada.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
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
    expect(parte.getByRole('checkbox', { name: 'Vitrine ligada' })).toBeChecked();
    expect(parte.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' })).not.toBeChecked();
    expect(parte.queryByRole('list', { name: 'Horário da vitrine' })).toBeNull();
  });

  it('o horário automático: a semana começa na segunda; salva os dias abertos; recusa o fim antes do início', async () => {
    const { u, repos, parte } = await abrir();
    await u.click(parte.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' }));
    const dias = within(parte.getByRole('list', { name: 'Horário da vitrine' })).getAllByRole('listitem');
    expect(dias.map((d) => d.getAttribute('aria-label'))).toEqual(['Segunda-Feira', 'Terça-Feira', 'Quarta-Feira', 'Quinta-Feira', 'Sexta-Feira', 'Sábado', 'Domingo']);
    await u.click(parte.getByRole('checkbox', { name: 'Segunda-Feira' }));
    await u.type(parte.getByLabelText('Segunda-Feira: início'), '1800');
    await u.type(parte.getByLabelText('Segunda-Feira: fim'), '0900');
    await u.click(parte.getByRole('button', { name: 'Salvar vitrine' }));
    expect(await parte.findByText('Segunda-Feira: o fim precisa ser depois do início.')).toBeInTheDocument();
    expect((await repos.configuracao.obter()).vitrineAberta).toBeUndefined();
    await u.clear(parte.getByLabelText('Segunda-Feira: início'));
    await u.type(parte.getByLabelText('Segunda-Feira: início'), '0900');
    await u.clear(parte.getByLabelText('Segunda-Feira: fim'));
    await u.type(parte.getByLabelText('Segunda-Feira: fim'), '1800');
    await u.click(parte.getByRole('button', { name: 'Salvar vitrine' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).vitrineAberta?.automatico).toBe(true));
    const guardada = (await repos.configuracao.obter()).vitrineAberta!;
    expect(guardada.ligada).toBe(true);
    expect(guardada.dias[1]).toEqual({ aberto: true, inicio: '09:00', fim: '18:00' });
    expect(guardada.dias.filter((d) => d.aberto)).toHaveLength(1);
  });

  it('a chave manual: desligar e salvar fecha a vitrine', async () => {
    const { u, repos, parte } = await abrir();
    await u.click(parte.getByRole('checkbox', { name: 'Vitrine ligada' }));
    await u.click(parte.getByRole('button', { name: 'Salvar vitrine' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).vitrineAberta?.ligada).toBe(false));
  });
});
