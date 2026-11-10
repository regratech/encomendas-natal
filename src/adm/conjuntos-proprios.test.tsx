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
  const secao = await screen.findByRole('region', { name: 'Identidade visual do sistema' });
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

describe('Configurações › Identidade visual: conjuntos de cores próprios', () => {
  it('criar um conjunto: nome e cor (seletor ou HEX), prévia do rascunho, e só vai para as telas com "Salvar identidade visual do sistema"', async () => {
    const { u, repos, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo conjunto de cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo conjunto de cores' });
    // começa da cor do conjunto marcado (Ocre)
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#9D6715');
    expect(within(formulario).getByText('Você escolhe a cor principal. As outras cores do conjunto saem dela e ficam sempre legíveis, no modo claro e no escuro.')).toBeInTheDocument();

    await u.type(within(formulario).getByLabelText('Nome do conjunto'), 'Rosa da Casa');
    // pelo seletor de cores: o HEX acompanha
    fireEvent.change(within(formulario).getByLabelText('Cor principal'), { target: { value: '#1b5e74' } });
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#1B5E74');
    // pelo código HEX: o seletor acompanha
    await digitarHex(u, formulario, 'b03060');
    expect(within(formulario).getByLabelText('Cor principal')).toHaveValue('#b03060');

    // a prévia mostra o rascunho, com as cores derivadas; o app continua no Ocre
    const rosa = derivarCores('#b03060');
    expect(previa).toHaveAttribute('data-previa-da-identidade', 'rascunho');
    expect(previa.querySelector('style')!.textContent).toContain(`[data-previa-da-identidade]{--destaque:${rosa.claro.destaque};--destaque-forte:${rosa.claro.destaqueForte};`);
    expect(within(secao).getByText('A prévia mostra o conjunto que você está montando.')).toBeInTheDocument();
    expect(within(formulario).queryByText(/O tom foi ajustado/)).toBeNull();
    expect(estiloDoApp()!.dataset.conjunto).toBe('ocre');

    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    const novo = await within(secao).findByRole('radio', { name: 'Rosa da Casa' });
    expect(novo).toBeChecked();
    expect(within(secao).queryByRole('form')).toBeNull();
    const guardada = await repos.identidade.obter();
    expect(guardada).toEqual({ conjunto: 'ocre', proprios: [{ id: expect.any(String) as string, nome: 'Rosa da Casa', cor: '#b03060' }] });
    const id = guardada.proprios![0].id;
    expect(previa).toHaveAttribute('data-previa-da-identidade', id);
    expect(estiloDoApp()!.dataset.conjunto).toBe('ocre'); // listado e marcado, mas ainda não aplicado
    expect(within(secao).getByRole('button', { name: 'Editar o conjunto Rosa da Casa' })).toBeInTheDocument();
    expect(within(secao).getByRole('button', { name: 'Excluir o conjunto Rosa da Casa' })).toBeInTheDocument();
    // conjunto pronto não se edita nem se exclui
    expect(within(secao).queryByRole('button', { name: 'Editar o conjunto Ocre' })).toBeNull();

    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual do sistema' }));
    expect(await within(secao).findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(estiloDoApp()!.dataset.conjunto).toBe(id));
    expect(estiloDoApp()!.textContent).toContain(`:root:root{--destaque:${rosa.claro.destaque};--destaque-forte:${rosa.claro.destaqueForte};--destaque-suave:${rosa.claro.destaqueSuave};--sobre-destaque:${rosa.claro.sobreDestaque}}`);
    expect(estiloDoApp()!.textContent).toContain(`:root:root.dark{--destaque:${rosa.escuro.destaque};`);
    expect((await repos.identidade.obter()).conjuntoDoSistema).toBe(id);

    // continua valendo ao abrir de novo, antes da primeira tela (do que o navegador lembra); a loja fica com o da vitrine
    cleanup();
    estiloDoApp()!.remove();
    aplicarIdentidadeGuardada();
    expect(estiloDoApp()!.dataset.conjunto).toBe(id);
    expect(estiloDoApp()!.textContent).toContain(`--destaque:${rosa.claro.destaque};`);
    estiloDoApp()!.remove();
    localStorage.removeItem('identidade-visual:ultima');
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(estiloDoApp()?.dataset.conjunto).toBe('ocre'));
  });

  it('cor clara demais: o tom é ajustado para ler e a tela avisa, com a cor escolhida e a usada; nada é bloqueado', async () => {
    const { u, repos, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo conjunto de cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo conjunto de cores' });
    await u.type(within(formulario).getByLabelText('Nome do conjunto'), 'Amarelo');
    await digitarHex(u, formulario, '#FFE600');

    const amarelo = derivarCores('#ffe600');
    expect(amarelo.ajustada).toBe(true);
    const aviso = within(formulario).getByText(/O tom foi ajustado para garantir a leitura/).closest('[role="status"]')!;
    expect(aviso).toHaveTextContent(`O tom foi ajustado para garantir a leitura: de #FFE600 para ${amarelo.corUsada.toUpperCase()}.`);
    // a prévia já usa o tom ajustado, não o amarelo ilegível
    expect(previa.querySelector('style')!.textContent).toContain(`--destaque:${amarelo.claro.destaque};`);

    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(await within(secao).findByRole('radio', { name: 'Amarelo' })).toBeChecked();
    expect((await repos.identidade.obter()).proprios).toEqual([{ id: expect.any(String) as string, nome: 'Amarelo', cor: '#ffe600' }]);
  });

  it('não salva sem nome, com nome repetido ou com HEX incompleto, e diz o motivo; cancelar fecha sem gravar', async () => {
    const { u, repos, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo conjunto de cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo conjunto de cores' });

    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Dê um nome ao conjunto de cores.');
    await u.type(within(formulario).getByLabelText('Nome do conjunto'), 'verde oliva');
    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Já existe um conjunto de cores com esse nome.');

    await u.clear(within(formulario).getByLabelText('Nome do conjunto'));
    await u.type(within(formulario).getByLabelText('Nome do conjunto'), 'Meu Verde');
    await digitarHex(u, formulario, '#12');
    expect(within(formulario).getByLabelText('Código HEX')).toHaveAttribute('aria-invalid', 'true');
    // com o HEX incompleto não há rascunho: a prévia volta para o conjunto marcado
    expect(previa).toHaveAttribute('data-previa-da-identidade', 'ocre');
    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Informe uma cor como #A87A2A.');
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });

    await u.click(within(formulario).getByRole('button', { name: 'Cancelar' }));
    expect(within(secao).queryByRole('form')).toBeNull();
    expect(within(secao).getByRole('button', { name: 'Novo conjunto de cores' })).toBeInTheDocument();
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
  });

  it('editar um conjunto próprio em uso troca o nome e a cor, e as telas passam a usar a cor nova', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { conjunto } = await repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' });
    await repos.identidade.salvar({ conjunto: conjunto.id, conjuntoDoSistema: conjunto.id });
    const { u, secao } = await abrir(repos);
    expect(within(secao).getByRole('radio', { name: 'Rosa' })).toBeChecked();
    await waitFor(() => expect(estiloDoApp()?.textContent).toContain(`--destaque:${derivarCores('#b03060').claro.destaque};`));

    await u.click(within(secao).getByRole('button', { name: 'Editar o conjunto Rosa' }));
    const formulario = within(secao).getByRole('form', { name: 'Editar conjunto de cores' });
    expect(within(formulario).getByLabelText('Nome do conjunto')).toHaveValue('Rosa');
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#B03060');
    await u.type(within(formulario).getByLabelText('Nome do conjunto'), ' Forte');
    await digitarHex(u, formulario, '#900040');
    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));

    expect(await within(secao).findByRole('radio', { name: 'Rosa Forte' })).toBeChecked();
    expect((await repos.identidade.obter()).proprios).toEqual([{ id: conjunto.id, nome: 'Rosa Forte', cor: '#900040' }]);
    await waitFor(() => expect(estiloDoApp()!.textContent).toContain(`--destaque:${derivarCores('#900040').claro.destaque};`));
    expect(estiloDoApp()!.dataset.conjunto).toBe(conjunto.id);
  });

  it('excluir pede confirmação; excluir o conjunto em uso devolve as telas ao Ocre', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const rosa = (await repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' })).conjunto;
    const mar = (await repos.identidade.salvarConjunto({ nome: 'Mar', cor: '#1b5e74' })).conjunto;
    await repos.identidade.salvar({ conjunto: rosa.id, conjuntoDoSistema: rosa.id });
    const { u, secao } = await abrir(repos);
    await waitFor(() => expect(estiloDoApp()?.dataset.conjunto).toBe(rosa.id));

    // desistir não apaga
    await u.click(within(secao).getByRole('button', { name: 'Excluir o conjunto Mar' }));
    const pergunta = within(secao).getByRole('group', { name: 'Excluir o conjunto Mar?' });
    expect(pergunta).toHaveTextContent('Excluir o conjunto Mar?');
    expect(pergunta).not.toHaveTextContent('voltam para o Ocre');
    await u.click(within(pergunta).getByRole('button', { name: 'Cancelar' }));
    expect(within(secao).getByRole('radio', { name: 'Mar' })).toBeInTheDocument();

    await u.click(within(secao).getByRole('button', { name: 'Excluir o conjunto Mar' }));
    await u.click(within(within(secao).getByRole('group', { name: 'Excluir o conjunto Mar?' })).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(within(secao).queryByRole('radio', { name: 'Mar' })).toBeNull());
    expect((await repos.identidade.obter()).proprios).toEqual([rosa]);
    expect(mar.id).not.toBe(rosa.id);

    // o que está em uso: a pergunta avisa, e as telas voltam para o padrão
    await u.click(within(secao).getByRole('button', { name: 'Excluir o conjunto Rosa' }));
    const doUso = within(secao).getByRole('group', { name: 'Excluir o conjunto Rosa?' });
    expect(doUso).toHaveTextContent('Excluir o conjunto Rosa? As telas usam este conjunto e voltam para o Ocre.');
    await u.click(within(doUso).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(within(secao).queryByRole('radio', { name: 'Rosa' })).toBeNull());
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre', conjuntoDoSistema: 'ocre' });
    await waitFor(() => expect(estiloDoApp()!.dataset.conjunto).toBe('ocre'));
    expect(estiloDoApp()!.textContent).toContain(`--destaque:${conjuntoDeCores('ocre').claro.destaque};`);
    expect(within(secao).getByRole('radio', { name: 'Ocre' })).toBeChecked();
  });
});
