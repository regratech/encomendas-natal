import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

const BASE = { categoria: 'Teste', alertaQuando: 'atingir' as const, fc: 1 };

describe('ADM: passo a passo da receita nova (21/10/2026)', () => {
  it('adicionar, subir, descer, remover: os números são os da posição; o número digitado sai, o passo vazio sai; aparece na ficha e volta na edição', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.insumos.salvar({ ...BASE, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    renderizarApp('/adm/receitas/nova', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Nova receita', level: 1 });
    await u.type(screen.getByLabelText('Nome'), 'Brigadeiro do teste');
    await u.selectOptions(screen.getByLabelText('Categoria'), 'Sobremesas');
    await u.type(screen.getByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' }), 'Chocol');
    await u.click(await screen.findByRole('button', { name: 'Adicionar Chocolate do teste' }));
    await u.type(screen.getByRole('textbox', { name: 'Quantidade de Chocolate do teste' }), '100');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade de Chocolate do teste' }), 'g');
    await u.type(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '1');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade do rendimento' }), 'kg');

    for (const texto of ['1. Derreter o chocolate', 'Misturar', 'Enrolar']) {
      await u.click(screen.getByRole('button', { name: 'Adicionar passo' }));
      const campos = screen.getAllByRole('textbox', { name: /^Passo \d+$/ });
      await u.type(campos[campos.length - 1], texto);
    }
    const valores = () => screen.getAllByRole('textbox', { name: /^Passo \d+$/ }).map((c) => (c as HTMLTextAreaElement).value);
    const numeros = () =>
      within(screen.getByRole('list', { name: 'Passos da receita' }))
        .getAllByRole('listitem')
        .map((li) => li.querySelector('.numeros')!.textContent);
    expect(numeros()).toEqual(['1', '2', '3']);
    expect(screen.getByRole('button', { name: 'Subir passo 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Descer passo 3' })).toBeDisabled();

    await u.click(screen.getByRole('button', { name: 'Subir passo 3' }));
    expect(valores()).toEqual(['1. Derreter o chocolate', 'Enrolar', 'Misturar']);
    await u.click(screen.getByRole('button', { name: 'Descer passo 1' }));
    expect(valores()).toEqual(['Enrolar', '1. Derreter o chocolate', 'Misturar']);
    await u.click(screen.getByRole('button', { name: 'Remover passo 1' }));
    expect(valores()).toEqual(['1. Derreter o chocolate', 'Misturar']);
    expect(numeros()).toEqual(['1', '2']);
    await u.click(screen.getByRole('button', { name: 'Adicionar passo' })); // fica vazio: sai ao salvar
    expect(numeros()).toEqual(['1', '2', '3']);

    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    const guardada = (await repos.receitas.listar()).find((r) => r.titulo === 'Brigadeiro do teste')!;
    expect(guardada.passos).toEqual(['Derreter o chocolate', 'Misturar']);
    const passos = within(screen.getByRole('region', { name: 'Passo a passo' })).getAllByRole('listitem');
    expect(passos.map((li) => li.textContent)).toEqual(['1Derreter o chocolate', '2Misturar']);

    await u.click(screen.getByRole('link', { name: 'Editar' }));
    await screen.findByRole('heading', { name: 'Editar receita', level: 1 });
    expect(valores()).toEqual(['Derreter o chocolate', 'Misturar']);
  });

  it('é opcional: sem passos a ficha não mostra o bloco; a regra limita a 50 passos de até 1.000 letras', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const chocolate = await repos.insumos.salvar({ ...BASE, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const base = { titulo: 'Brigadeiro do teste', categoria: 'Sobremesas', componentes: [{ tipo: 'insumo' as const, id: chocolate.id, quantidade: 100, unidade: 'g' as const }], rendimento: { quantidade: 1, unidade: 'kg' as const } };
    const receita = await repos.receitas.criar(base);
    expect(receita.passos).toBeUndefined();
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    expect(screen.queryByRole('heading', { name: 'Passo a passo' })).toBeNull();

    await expect(repos.receitas.criar({ ...base, passos: Array.from({ length: 51 }, (_, i) => `Passo ${i}`) })).rejects.toThrow('O passo a passo pode ter até 50 passos.');
    await expect(repos.receitas.criar({ ...base, passos: ['a'.repeat(1001)] })).rejects.toThrow('Cada passo pode ter até 1.000 letras.');
    await expect(repos.receitas.salvar({ ...receita, passos: [3 as unknown as string] })).rejects.toThrow('Passo a passo inválido.');
    expect((await repos.receitas.criar({ ...base, passos: ['  2) Mexer  ', '   '] })).passos).toEqual(['Mexer']);
  });

  it('na ficha, um passo de cada vez (10/11/2026): Editar abre só aquele passo, Salvar muda só ele; adicionar e remover refazem os números; os ingredientes ficam', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const chocolate = await repos.insumos.salvar({ ...BASE, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const receita = await repos.receitas.criar({
      titulo: 'Brigadeiro do teste',
      categoria: 'Sobremesas',
      componentes: [{ tipo: 'insumo', id: chocolate.id, quantidade: 100, unidade: 'g' }],
      rendimento: { quantidade: 1, unidade: 'kg' },
      passos: ['Derreter o chocolate', 'Misturar', 'Enrolar'],
    });
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    const secao = await screen.findByRole('region', { name: 'Passo a passo' });
    const textos = () => within(within(secao).getByRole('list', { name: 'Passo a passo' })).getAllByRole('listitem').map((li) => li.textContent);
    const guardada = async () => (await repos.receitas.listar()).find((r) => r.id === receita.id)!;

    await u.click(within(secao).getByRole('button', { name: 'Editar passo 2' }));
    expect(within(secao).getAllByRole('textbox')).toHaveLength(1);
    const campo = within(secao).getByRole('textbox', { name: 'Passo 2' });
    await u.clear(campo);
    await u.type(campo, '2. Misturar bem');
    await u.click(within(secao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(textos()).toEqual(['1Derreter o chocolate', '2Misturar bem', '3Enrolar']));
    expect(await guardada()).toEqual({ ...receita, passos: ['Derreter o chocolate', 'Misturar bem', 'Enrolar'] });

    await u.click(within(secao).getByRole('button', { name: 'Remover passo 1' }));
    await u.click(within(secao).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(textos()).toEqual(['1Misturar bem', '2Enrolar']));
    await u.click(within(secao).getByRole('button', { name: 'Adicionar passo' }));
    await u.type(within(secao).getByRole('textbox', { name: 'Passo 3' }), 'Servir');
    await u.click(within(secao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(textos()).toEqual(['1Misturar bem', '2Enrolar', '3Servir']));
    expect(await guardada()).toEqual({ ...receita, passos: ['Misturar bem', 'Enrolar', 'Servir'] });
  });
});

describe('ADM: escala da receita nova (21/10/2026)', () => {
  it('½× e 3× multiplicam quantidades, custos, total e rendimento; o custo por unidade fica; a falta e a lista de compras seguem a escala', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const chocolate = await repos.insumos.salvar({ ...BASE, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const ovo = await repos.insumos.salvar({ ...BASE, nome: 'Ovo do teste', unidade: 'und', precoPorEmbalagem: 12, quantidadeNaEmbalagem: 12 });
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: chocolate.id, tipo: 'compra', quantidade: 0.15, chaveDaOperacao: 'teste-chocolate' });
    const receita = await repos.receitas.criar({
      titulo: 'Brigadeiro do teste',
      categoria: 'Sobremesas',
      componentes: [
        { tipo: 'insumo', id: chocolate.id, quantidade: 100, unidade: 'g' },
        { tipo: 'insumo', id: ovo.id, quantidade: 2, unidade: 'und' },
      ],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    const tabela = await screen.findByRole('table', { name: 'Ingredientes' });
    const numeros = () => within(screen.getByRole('region', { name: 'Números da receita' }));
    const celulas = (nome: RegExp) => [...within(tabela).getByRole('row', { name: nome }).querySelectorAll('td')].map((td) => td.textContent!.replace(/\s/g, ' ').trim());
    expect(screen.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true');
    expect(numeros().getByText('R$ 4,00')).toBeInTheDocument();
    expect(celulas(/Ovo do teste/)).toEqual(['Ovo do teste', '2 und', 'R$ 1,00/und', 'R$ 2,00', '0 und', '2 und']);

    await u.click(screen.getByRole('button', { name: '½×' }));
    expect(celulas(/Chocolate do teste/)).toEqual(['Chocolate do teste', '50 g', 'R$ 0,02/g', 'R$ 1,00', '0,15 kg', '']);
    expect(celulas(/Ovo do teste/)).toEqual(['Ovo do teste', '1 und', 'R$ 1,00/und', 'R$ 1,00', '0 und', '1 und']);
    expect(numeros().getByText('R$ 2,00')).toBeInTheDocument();
    expect(numeros().getByText('0,5 kg')).toBeInTheDocument();
    expect(numeros().getByText('R$ 4,00/kg')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: '3×' }));
    expect(celulas(/Chocolate do teste/)).toEqual(['Chocolate do teste', '300 g', 'R$ 0,02/g', 'R$ 6,00', '0,15 kg', '0,15 kg']);
    expect(celulas(/Ovo do teste/)).toEqual(['Ovo do teste', '6 und', 'R$ 1,00/und', 'R$ 6,00', '0 und', '6 und']);
    expect(numeros().getByText('R$ 12,00')).toBeInTheDocument();
    expect(numeros().getByText('3 kg')).toBeInTheDocument();
    expect(numeros().getByText('R$ 4,00/kg')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Enviar para a lista de compras' }));
    expect(await screen.findByText('Itens enviados para a lista de compras')).toBeInTheDocument();
    expect((await repos.compras.listar()).map((i) => [i.nome, i.partes.map((p) => [p.quantidade, p.unidade])])).toEqual([
      ['Chocolate do teste', [[0.15, 'kg']]],
      ['Ovo do teste', [[6, 'und']]],
    ]);
    // só a vista: nada da escala é guardado na receita
    expect((await repos.receitas.listar()).find((r) => r.id === receita.id)).toEqual(receita);
  });
});

/**
 * Os passos juntos num só (pedido da dona de 14/11/2026): a receita guardada com vários passos numerados num passo só
 * mostra cada um como um passo (na ficha e no editor) e, ao salvar, guarda um por passo.
 */
describe('ADM: os passos juntos num só viram passos separados', () => {
  /** Grava os passos como vieram de fora (sem passar pela regra de salvar). */
  function guardarComoVeio(id: string, mudar: (r: Record<string, unknown>) => void) {
    const todas = JSON.parse(localStorage.getItem('encomendas:receitas') ?? '[]') as Record<string, unknown>[];
    mudar(todas.find((r) => r.id === id)!);
    localStorage.setItem('encomendas:receitas', JSON.stringify(todas));
  }

  it('receita nova: a ficha e o editor mostram cada passo; salvar guarda um por passo', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const chocolate = await repos.insumos.salvar({ ...BASE, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const receita = await repos.receitas.criar({
      titulo: 'Brigadeiro do teste',
      categoria: 'Sobremesas',
      componentes: [{ tipo: 'insumo', id: chocolate.id, quantidade: 100, unidade: 'g' }],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    guardarComoVeio(receita.id, (r) => (r.passos = ['1. Derreter o chocolate. 2. Misturar com o leite.', 'Enrolar.\n4. Passar no granulado.']));
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    const secao = await screen.findByRole('region', { name: 'Passo a passo' });
    const textos = within(within(secao).getByRole('list', { name: 'Passo a passo' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(textos).toEqual(['1Derreter o chocolate.', '2Misturar com o leite.', '3Enrolar.', '4Passar no granulado.']);

    await u.click(screen.getByRole('link', { name: 'Editar' }));
    await screen.findByRole('heading', { name: 'Editar receita', level: 1 });
    const valores = screen.getAllByRole('textbox', { name: /^Passo \d+$/ }).map((c) => (c as HTMLTextAreaElement).value);
    expect(valores).toEqual(['Derreter o chocolate.', 'Misturar com o leite.', 'Enrolar.', 'Passar no granulado.']);
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    await waitFor(async () =>
      expect((await repos.receitas.listar()).find((r) => r.id === receita.id)?.passos).toEqual(['Derreter o chocolate.', 'Misturar com o leite.', 'Enrolar.', 'Passar no granulado.']),
    );
  });

  it('receita da planilha: o preparo mostra cada passo e editar um deles guarda a lista já separada', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const todas = await repos.receitas.listar();
    localStorage.setItem('encomendas:receitas', JSON.stringify(todas));
    const receita = todas.find((r) => r.blocos.length > 0)!;
    guardarComoVeio(receita.id, (r) => {
      const blocos = r.blocos as { passos: string[] }[];
      blocos[0].passos = ['Levar as frutas para descongelar.', 'Mexer e deixar apurar.' + ' '.repeat(40) + '4. Bater metade do preparo. Levar para refrigerar.'];
    });
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    const lista = (await screen.findAllByRole('list', { name: 'Passo a passo' }))[0];
    expect(within(lista).getAllByRole('listitem').map((li) => li.querySelector('span.min-w-0')?.textContent)).toEqual([
      'Levar as frutas para descongelar.',
      'Mexer e deixar apurar.',
      'Bater metade do preparo. Levar para refrigerar.',
    ]);
    await u.click(within(lista).getByRole('button', { name: 'Editar passo 3' }));
    const campo = within(lista).getByRole('textbox', { name: 'Passo 3' });
    await u.clear(campo);
    await u.type(campo, 'Bater tudo.');
    await u.click(within(lista).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () =>
      expect((await repos.receitas.listar()).find((r) => r.id === receita.id)?.blocos[0].passos).toEqual([
        'Levar as frutas para descongelar.',
        'Mexer e deixar apurar.',
        'Bater tudo.',
      ]),
    );
  });
});
