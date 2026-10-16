import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { aplicarIdentidadeGuardada, ID_DO_ESTILO_DA_IDENTIDADE } from '@/componentes/identidade-visual';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { conjuntoDeCores, derivarCores } from '@/dominio/identidade-visual';
import { renderizarApp } from '../../testes/renderizar';

const estiloDoApp = () => document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE);
afterEach(() => estiloDoApp()?.remove());

async function abrir(repos: Repositorios = criarRepositoriosLocais(localStorage)) {
  const u = userEvent.setup();
  renderizarApp('/adm/configuracoes?aba=identidade-visual', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  const secao = await screen.findByRole('region', { name: 'Identidade Visual' });
  await within(secao).findByRole('radio', { name: 'Ocre' });
  const previa = within(secao).getByRole('group', { name: 'Prévia' });
  return { u, repos, secao, previa };
}

type Usuario = ReturnType<typeof userEvent.setup>;
async function digitarHex(u: Usuario, formulario: HTMLElement, hex: string) {
  const campo = within(formulario).getByLabelText('Código HEX');
  await u.clear(campo);
  await u.type(campo, hex);
}

describe('Configurações › Identidade Visual: conjuntos de cores próprios', () => {
  it('criar um conjunto: nome e cor (seletor ou HEX), prévia do rascunho, e só vai para as telas com "Salvar Identidade Visual"', async () => {
    const { u, repos, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo Conjunto de Cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo Conjunto de Cores' });
    // começa da cor do conjunto marcado (Ocre)
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#9D6715');
    expect(within(formulario).getByText('Você Escolhe a Cor Principal. As Outras Cores do Conjunto Saem Dela e Ficam Sempre Legíveis, no Modo Claro e no Escuro.')).toBeInTheDocument();

    await u.type(within(formulario).getByLabelText('Nome do Conjunto'), 'Rosa da Casa');
    // pelo seletor de cores: o HEX acompanha
    fireEvent.change(within(formulario).getByLabelText('Cor Principal'), { target: { value: '#1b5e74' } });
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#1B5E74');
    // pelo código HEX: o seletor acompanha
    await digitarHex(u, formulario, 'b03060');
    expect(within(formulario).getByLabelText('Cor Principal')).toHaveValue('#b03060');

    // a prévia mostra o rascunho, com as cores derivadas; o app continua no Ocre
    const rosa = derivarCores('#b03060');
    expect(previa).toHaveAttribute('data-previa-da-identidade', 'rascunho');
    expect(previa.querySelector('style')!.textContent).toContain(`[data-previa-da-identidade]{--destaque:${rosa.claro.destaque};--destaque-forte:${rosa.claro.destaqueForte};`);
    expect(within(secao).getByText('A Prévia Mostra o Conjunto que Você Está Montando.')).toBeInTheDocument();
    expect(within(formulario).queryByText(/O Tom Foi Ajustado/)).toBeNull();
    expect(estiloDoApp()!.dataset.conjunto).toBe('ocre');

    await u.click(within(formulario).getByRole('button', { name: 'Salvar Conjunto' }));
    const novo = await within(secao).findByRole('radio', { name: 'Rosa da Casa' });
    expect(novo).toBeChecked();
    expect(within(secao).queryByRole('form')).toBeNull();
    const guardada = await repos.identidade.obter();
    expect(guardada).toEqual({ conjunto: 'ocre', proprios: [{ id: expect.any(String) as string, nome: 'Rosa da Casa', cor: '#b03060' }] });
    const id = guardada.proprios![0].id;
    expect(previa).toHaveAttribute('data-previa-da-identidade', id);
    expect(estiloDoApp()!.dataset.conjunto).toBe('ocre'); // listado e marcado, mas ainda não aplicado
    expect(within(secao).getByRole('button', { name: 'Editar o Conjunto Rosa da Casa' })).toBeInTheDocument();
    expect(within(secao).getByRole('button', { name: 'Excluir o Conjunto Rosa da Casa' })).toBeInTheDocument();
    // conjunto pronto não se edita nem se exclui
    expect(within(secao).queryByRole('button', { name: 'Editar o Conjunto Ocre' })).toBeNull();

    await u.click(within(secao).getByRole('button', { name: 'Salvar Identidade Visual' }));
    expect(await within(secao).findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(estiloDoApp()!.dataset.conjunto).toBe(id));
    expect(estiloDoApp()!.textContent).toContain(`:root:root{--destaque:${rosa.claro.destaque};--destaque-forte:${rosa.claro.destaqueForte};--destaque-suave:${rosa.claro.destaqueSuave};--sobre-destaque:${rosa.claro.sobreDestaque}}`);
    expect(estiloDoApp()!.textContent).toContain(`:root:root.dark{--destaque:${rosa.escuro.destaque};`);
    expect((await repos.identidade.obter()).conjunto).toBe(id);

    // continua valendo ao abrir de novo: antes da primeira tela (do que o navegador lembra) e na loja (do sistema)
    cleanup();
    estiloDoApp()!.remove();
    aplicarIdentidadeGuardada();
    expect(estiloDoApp()!.dataset.conjunto).toBe(id);
    expect(estiloDoApp()!.textContent).toContain(`--destaque:${rosa.claro.destaque};`);
    estiloDoApp()!.remove();
    localStorage.removeItem('identidade-visual:ultima');
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(estiloDoApp()?.textContent).toContain(`--destaque:${rosa.claro.destaque};`));
  });

  it('cor clara demais: o tom é ajustado para ler e a tela avisa, com a cor escolhida e a usada; nada é bloqueado', async () => {
    const { u, repos, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo Conjunto de Cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo Conjunto de Cores' });
    await u.type(within(formulario).getByLabelText('Nome do Conjunto'), 'Amarelo');
    await digitarHex(u, formulario, '#FFE600');

    const amarelo = derivarCores('#ffe600');
    expect(amarelo.ajustada).toBe(true);
    const aviso = within(formulario).getByText(/O Tom Foi Ajustado para Garantir a Leitura/).closest('[role="status"]')!;
    expect(aviso).toHaveTextContent(`O Tom Foi Ajustado para Garantir a Leitura: De #FFE600 para ${amarelo.corUsada.toUpperCase()}.`);
    // a prévia já usa o tom ajustado, não o amarelo ilegível
    expect(previa.querySelector('style')!.textContent).toContain(`--destaque:${amarelo.claro.destaque};`);

    await u.click(within(formulario).getByRole('button', { name: 'Salvar Conjunto' }));
    expect(await within(secao).findByRole('radio', { name: 'Amarelo' })).toBeChecked();
    expect((await repos.identidade.obter()).proprios).toEqual([{ id: expect.any(String) as string, nome: 'Amarelo', cor: '#ffe600' }]);
  });

  it('não salva sem nome, com nome repetido ou com HEX incompleto, e diz o motivo; cancelar fecha sem gravar', async () => {
    const { u, repos, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo Conjunto de Cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo Conjunto de Cores' });

    await u.click(within(formulario).getByRole('button', { name: 'Salvar Conjunto' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Dê um Nome ao Conjunto de Cores.');
    await u.type(within(formulario).getByLabelText('Nome do Conjunto'), 'verde oliva');
    await u.click(within(formulario).getByRole('button', { name: 'Salvar Conjunto' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Já Existe um Conjunto de Cores com Esse Nome.');

    await u.clear(within(formulario).getByLabelText('Nome do Conjunto'));
    await u.type(within(formulario).getByLabelText('Nome do Conjunto'), 'Meu Verde');
    await digitarHex(u, formulario, '#12');
    expect(within(formulario).getByLabelText('Código HEX')).toHaveAttribute('aria-invalid', 'true');
    // com o HEX incompleto não há rascunho: a prévia volta para o conjunto marcado
    expect(previa).toHaveAttribute('data-previa-da-identidade', 'ocre');
    await u.click(within(formulario).getByRole('button', { name: 'Salvar Conjunto' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Informe uma Cor como #A87A2A.');
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });

    await u.click(within(formulario).getByRole('button', { name: 'Cancelar' }));
    expect(within(secao).queryByRole('form')).toBeNull();
    expect(within(secao).getByRole('button', { name: 'Novo Conjunto de Cores' })).toBeInTheDocument();
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
  });

  it('editar um conjunto próprio em uso troca o nome e a cor, e as telas passam a usar a cor nova', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { conjunto } = await repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' });
    await repos.identidade.salvar({ conjunto: conjunto.id });
    const { u, secao } = await abrir(repos);
    expect(within(secao).getByRole('radio', { name: 'Rosa' })).toBeChecked();
    await waitFor(() => expect(estiloDoApp()?.textContent).toContain(`--destaque:${derivarCores('#b03060').claro.destaque};`));

    await u.click(within(secao).getByRole('button', { name: 'Editar o Conjunto Rosa' }));
    const formulario = within(secao).getByRole('form', { name: 'Editar Conjunto de Cores' });
    expect(within(formulario).getByLabelText('Nome do Conjunto')).toHaveValue('Rosa');
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#B03060');
    await u.type(within(formulario).getByLabelText('Nome do Conjunto'), ' Forte');
    await digitarHex(u, formulario, '#900040');
    await u.click(within(formulario).getByRole('button', { name: 'Salvar Conjunto' }));

    expect(await within(secao).findByRole('radio', { name: 'Rosa Forte' })).toBeChecked();
    expect((await repos.identidade.obter()).proprios).toEqual([{ id: conjunto.id, nome: 'Rosa Forte', cor: '#900040' }]);
    await waitFor(() => expect(estiloDoApp()!.textContent).toContain(`--destaque:${derivarCores('#900040').claro.destaque};`));
    expect(estiloDoApp()!.dataset.conjunto).toBe(conjunto.id);
  });

  it('excluir pede confirmação; excluir o conjunto em uso devolve as telas ao Ocre', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const rosa = (await repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' })).conjunto;
    const mar = (await repos.identidade.salvarConjunto({ nome: 'Mar', cor: '#1b5e74' })).conjunto;
    await repos.identidade.salvar({ conjunto: rosa.id });
    const { u, secao } = await abrir(repos);
    await waitFor(() => expect(estiloDoApp()?.dataset.conjunto).toBe(rosa.id));

    // desistir não apaga
    await u.click(within(secao).getByRole('button', { name: 'Excluir o Conjunto Mar' }));
    const pergunta = within(secao).getByRole('group', { name: 'Excluir o Conjunto Mar?' });
    expect(pergunta).toHaveTextContent('Excluir o Conjunto Mar?');
    expect(pergunta).not.toHaveTextContent('Voltam para o Ocre');
    await u.click(within(pergunta).getByRole('button', { name: 'Cancelar' }));
    expect(within(secao).getByRole('radio', { name: 'Mar' })).toBeInTheDocument();

    await u.click(within(secao).getByRole('button', { name: 'Excluir o Conjunto Mar' }));
    await u.click(within(within(secao).getByRole('group', { name: 'Excluir o Conjunto Mar?' })).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(within(secao).queryByRole('radio', { name: 'Mar' })).toBeNull());
    expect((await repos.identidade.obter()).proprios).toEqual([rosa]);
    expect(mar.id).not.toBe(rosa.id);

    // o que está em uso: a pergunta avisa, e as telas voltam para o padrão
    await u.click(within(secao).getByRole('button', { name: 'Excluir o Conjunto Rosa' }));
    const doUso = within(secao).getByRole('group', { name: 'Excluir o Conjunto Rosa?' });
    expect(doUso).toHaveTextContent('Excluir o Conjunto Rosa? As Telas Usam Este Conjunto e Voltam para o Ocre.');
    await u.click(within(doUso).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(within(secao).queryByRole('radio', { name: 'Rosa' })).toBeNull());
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
    await waitFor(() => expect(estiloDoApp()!.dataset.conjunto).toBe('ocre'));
    expect(estiloDoApp()!.textContent).toContain(`--destaque:${conjuntoDeCores('ocre').claro.destaque};`);
    expect(within(secao).getByRole('radio', { name: 'Ocre' })).toBeChecked();
  });
});
