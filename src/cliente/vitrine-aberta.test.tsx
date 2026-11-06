/**
 * A vitrine aberta ou fechada na loja (pedido da dona de 06/11/2026): fechada, os produtos continuam aparecendo, com a
 * faixa no alto ("Vitrine fechada no momento." e, pelo horário, quando abre de novo), e não dá para pôr na sacola nem
 * continuar o pedido. Pelo horário, a loja abre e fecha sozinha, conferindo de minuto em minuto.
 */
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { VitrineAberta } from '@/dominio/vitrine-aberta';
import { renderizarApp } from '../../testes/renderizar';
import { CONFERIR_A_VITRINE_A_CADA_MS } from './vitrine-aberta';

const TORTA = 'torta-mousse-de-alho-poro';
const fechado = { aberto: false, inicio: '', fim: '' };
/** Segunda a sexta das 09:00 às 18:00. */
const SEMANA = [fechado, ...Array.from({ length: 5 }, () => ({ aberto: true, inicio: '09:00', fim: '18:00' })), fechado];

async function loja(vitrineAberta?: VitrineAberta, rota = '/') {
  const repos = criarRepositoriosLocais(localStorage);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11999990000', nomeDoBuffet: 'Buffet da Dona', ...(vitrineAberta && { vitrineAberta }) });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  renderizarApp(rota, { repositorios: repos });
  return repos;
}

const faixa = () => screen.queryByRole('status', { name: 'Vitrine fechada' });

describe('loja: a vitrine aberta ou fechada', () => {
  afterEach(() => vi.useRealTimers());

  it('de fábrica (nada configurado): nenhuma faixa e o Adicionar ligado', async () => {
    await loja();
    const botoes = await screen.findAllByRole('button', { name: /^Adicionar / });
    expect(botoes[0]).toBeEnabled();
    expect(faixa()).toBeNull();
  });

  it('a chave desligada: a faixa só com "Vitrine fechada no momento.", os produtos à vista e o Adicionar desligado', async () => {
    await loja({ ligada: false, automatico: false, dias: SEMANA });
    expect(await screen.findByRole('status', { name: 'Vitrine fechada' })).toHaveTextContent(/^Vitrine fechada no momento\.$/);
    const botoes = await screen.findAllByRole('button', { name: /^Adicionar / });
    expect(botoes.length).toBeGreaterThan(1);
    for (const b of botoes) expect(b).toBeDisabled();
    // o item que já está na sacola só diminui
    expect(screen.getByRole('button', { name: /^Aumentar Torta/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Diminuir Torta/i })).toBeEnabled();
  });

  it('a sacola com a vitrine fechada: "Continuar pedido" desligado', async () => {
    await loja({ ligada: false, automatico: false, dias: SEMANA }, '/sacola');
    expect(await screen.findByRole('button', { name: 'Continuar pedido' })).toBeDisabled();
    expect(faixa()).toHaveTextContent('Vitrine fechada no momento.');
  });

  it('pelo horário: fechada fora dele, com o dia e a hora em que abre; abre sozinha na hora, sem recarregar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setInterval', 'clearInterval'] });
    // sexta-feira, 06/11/2026, 18:30 em São Paulo
    vi.setSystemTime(new Date('2026-11-06T18:30:00-03:00'));
    await loja({ ligada: true, automatico: true, dias: SEMANA });
    expect(await screen.findByRole('status', { name: 'Vitrine fechada' })).toHaveTextContent('Vitrine fechada no momento. Abrimos segunda-feira às 09:00.');
    // segunda, 08:58:30; um minuto depois a loja confere: 08:59:30, ainda fechada (abre hoje às 09:00); mais um minuto e abre
    vi.setSystemTime(new Date('2026-11-09T08:58:30-03:00'));
    act(() => void vi.advanceTimersByTime(CONFERIR_A_VITRINE_A_CADA_MS));
    await waitFor(() => expect(faixa()).toHaveTextContent('Vitrine fechada no momento. Abrimos hoje às 09:00.'));
    act(() => void vi.advanceTimersByTime(CONFERIR_A_VITRINE_A_CADA_MS));
    await waitFor(() => expect(faixa()).toBeNull());
    expect((await screen.findAllByRole('button', { name: /^Adicionar / }))[0]).toBeEnabled();
  });

  it('a chave mudada no ADM chega à loja aberta em até um minuto, sem recarregar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setInterval', 'clearInterval'] });
    const repos = await loja({ ligada: true, automatico: false, dias: SEMANA });
    expect((await screen.findAllByRole('button', { name: /^Adicionar / }))[0]).toBeEnabled();
    expect(faixa()).toBeNull();
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), vitrineAberta: { ligada: false, automatico: false, dias: SEMANA } });
    act(() => void vi.advanceTimersByTime(CONFERIR_A_VITRINE_A_CADA_MS));
    await waitFor(() => expect(faixa()).toHaveTextContent('Vitrine fechada no momento.'));
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), vitrineAberta: { ligada: true, automatico: false, dias: SEMANA } });
    act(() => void vi.advanceTimersByTime(CONFERIR_A_VITRINE_A_CADA_MS));
    await waitFor(() => expect(faixa()).toBeNull());
  });
});
