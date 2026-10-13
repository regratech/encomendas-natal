import { describe, expect, it } from 'vitest';
import type { NovoPedido } from '@/dominio/pedidos';
import { criarRepositoriosLocais, ErroDeAcesso, ErroForaDeVenda } from './repositorios';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novo: NovoPedido = { contaId: 'c1', itens: [], subtotal: 10, total: 10, formaDePagamento: 'pix', comprovante: COMPROVANTE_DE_TESTE, situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '1', complemento: '', bairro: 'B', cidade: 'C', uf: 'SP' } };

describe('repositórios locais', () => {
  it('começa com os produtos e a embalagem da planilha', async () => {
    const r = criarRepositoriosLocais(memoria());
    expect(await r.produtos.listar()).toHaveLength(14);
    expect((await r.embalagens.listar()).map((e) => e.id)).toEqual(['embalagem-da-planilha']);
  });
  it('guarda a receita editada e a tabela de preços (por nome normalizado)', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const original = (await r.receitas.listar())[0];
    expect(original.blocos[0].ligacoes).toBeDefined();
    const editada = { ...original, blocos: [{ ...original.blocos[0], passos: ['Passo novo'] }, ...original.blocos.slice(1)] };
    await r.receitas.salvar(editada);
    const lidas = await criarRepositoriosLocais(m).receitas.listar();
    expect(lidas.find((x) => x.id === original.id)!.blocos[0].passos).toEqual(['Passo novo']);
    expect(lidas).toHaveLength((await criarRepositoriosLocais(memoria()).receitas.listar()).length);
    expect(await r.precos.obter()).toEqual({});
    await r.precos.definir('Manteiga  sem SAL', 60);
    expect((await criarRepositoriosLocais(m).precos.obter())['manteiga sem sal']).toBe(60);
  });
  it('receita guardada sem ligações recebe as da semente', async () => {
    const m = memoria();
    const semente = (await criarRepositoriosLocais(memoria()).receitas.listar())[0];
    const { ligacoes, ...bloco } = semente.blocos[0];
    expect(ligacoes).toBeDefined();
    m.setItem('encomendas:receitas', JSON.stringify([{ ...semente, blocos: [bloco, ...semente.blocos.slice(1)] }]));
    const lidas = await criarRepositoriosLocais(m).receitas.listar();
    expect(lidas[0].blocos[0].ligacoes).toEqual(ligacoes);
  });
  it('recusa criar pedido com produto esgotado (mesmo vindo de uma sacola antiga) e não grava nada', async () => {
    const r = criarRepositoriosLocais(memoria());
    const beef = (await r.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await r.produtos.salvar({ ...beef, ativo: false });
    const item = { produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades' as const, quantidade: 1, precoAplicado: 10, valor: 10 };
    await expect(r.pedidos.criar({ ...novo, itens: [item] })).rejects.toThrow(ErroForaDeVenda);
    await expect(r.pedidos.criar({ ...novo, itens: [item] })).rejects.toThrow('Este produto não está mais à venda.');
    // produto que nem existe mais no catálogo: também recusa
    await expect(r.pedidos.criar({ ...novo, itens: [{ ...item, produtoId: 'saiu-do-catalogo' }] })).rejects.toThrow(ErroForaDeVenda);
    expect(await r.pedidos.listar()).toEqual([]);
    await r.produtos.salvar({ ...beef, ativo: true, fotos: [{ id: 'nova', tipo: 'image/png', conteudo: 'data:image/png;base64,iVBORw0KGgo=' }] }); // para voltar à loja, precisa da foto
    expect((await r.pedidos.criar({ ...novo, itens: [item] })).numero).toBe(5400);
  });
  it('numera pedidos em sequência e lista o mais novo primeiro', async () => {
    const r = criarRepositoriosLocais(memoria());
    const a = await r.pedidos.criar({ ...novo });
    const b = await r.pedidos.criar({ ...novo });
    expect([a.numero, b.numero]).toEqual([5400, 5401]);
    expect((await r.pedidos.daConta('c1')).map((p) => p.numero)).toEqual([5401, 5400]);
  });
  it('o número de um pedido apagado de vez nunca volta, nem depois de recarregar', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await r.pedidos.criar({ ...novo });
    const dois = await r.pedidos.criar({ ...novo });
    await r.pedidos.apagar(dois.id);
    expect((await criarRepositoriosLocais(m).pedidos.criar({ ...novo })).numero).toBe(5402);
  });
  it('sem contador guardado (dados antigos), o contador parte do maior número existente', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await r.pedidos.criar({ ...novo });
    await r.pedidos.criar({ ...novo });
    m.removeItem('encomendas:ultimo-numero');
    expect((await r.pedidos.criar({ ...novo })).numero).toBe(5402);
    expect(m.getItem('encomendas:ultimo-numero')).toBe('5402');
  });
  it('pedido antigo com situacaoDoPedido ganha a situação da entrega ao ler', async () => {
    const m = memoria();
    const antigo = (id: string, numero: number, situacaoDoPedido: string) => ({ ...novo, situacaoDaEntrega: undefined, situacaoDoPedido, id, numero, criadoEm: '2026-10-01T10:00:00.000Z' });
    m.setItem('encomendas:pedidos', JSON.stringify([
      antigo('a', 1, 'Finalizado'), antigo('b', 2, 'Pronto'), antigo('c', 3, 'Em preparação'), antigo('d', 4, 'Novo'), antigo('e', 5, 'Pagamento confirmado'),
    ]));
    const r = criarRepositoriosLocais(m);
    const lidos = Object.fromEntries((await r.pedidos.listar()).map((p) => [p.id, p]));
    expect(['a', 'b', 'c', 'd', 'e'].map((i) => lidos[i].situacaoDaEntrega)).toEqual(['Entregue', 'Pronto', 'Em preparação', 'A preparar', 'A preparar']);
    expect(lidos.a).not.toHaveProperty('situacaoDoPedido');
    expect((await r.pedidos.obter('a'))?.situacaoDaEntrega).toBe('Entregue');
    expect((await r.pedidos.daConta('c1')).every((p) => !('situacaoDoPedido' in p))).toBe(true);
    await r.pedidos.salvar({ ...lidos.d, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em transporte' });
    const gravado = (JSON.parse(m.getItem('encomendas:pedidos')!) as Record<string, unknown>[]).find((p) => p.id === 'd')!;
    expect(gravado.situacaoDaEntrega).toBe('Em transporte');
    expect(gravado).not.toHaveProperty('situacaoDoPedido');
  });
  it('conta: cria, recusa e-mail repetido e entra com a senha certa', async () => {
    const r = criarRepositoriosLocais(memoria());
    await r.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'Ana@Ex.com ', senha: 'segredo1' });
    await expect(r.contas.criar({ nome: 'A', sobrenome: 'B', email: 'ana@ex.com', senha: 'x' })).rejects.toThrow(ErroDeAcesso);
    expect((await r.contas.entrar('ana@ex.com', 'segredo1')).nome).toBe('Ana');
    await expect(r.contas.entrar('ana@ex.com', 'errada')).rejects.toThrow('E-mail ou senha incorretos.');
  });
  it('configuração começa vazia e guarda chave PIX, WhatsApp e endereço de retirada', async () => {
    const m = memoria();
    expect(await criarRepositoriosLocais(m).configuracao.obter()).toMatchObject({ chavePix: '', whatsapp: '', enderecoRetirada: '' });
    const c = { chavePix: 'pix@buffet.com', whatsapp: '(11) 91234-5678', enderecoRetirada: 'Rua do Buffet, 1' };
    await criarRepositoriosLocais(m).configuracao.salvar(c);
    expect(await criarRepositoriosLocais(m).configuracao.obter()).toMatchObject(c);
  });
  it('o endereço de retirada da antiga Agenda passa para a configuração; depois de salvar, vale o da configuração', async () => {
    const m = memoria();
    m.setItem('encomendas:configuracao', JSON.stringify({ chavePix: 'pix@buffet.com', whatsapp: '' }));
    m.setItem('encomendas:agenda', JSON.stringify({ prazoFinal: '2026-12-21T18:00', enderecoRetirada: '  Rua do Buffet, 1 ', datas: [] }));
    const r = criarRepositoriosLocais(m);
    expect(await r.configuracao.obter()).toMatchObject({ chavePix: 'pix@buffet.com', whatsapp: '', enderecoRetirada: 'Rua do Buffet, 1' });
    await r.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '', enderecoRetirada: '' });
    expect((await r.configuracao.obter()).enderecoRetirada).toBe('');
    // sem configuração guardada, também vem da agenda antiga
    const outra = memoria();
    outra.setItem('encomendas:agenda', JSON.stringify({ enderecoRetirada: 'Rua B, 2', datas: [] }));
    expect(await criarRepositoriosLocais(outra).configuracao.obter()).toMatchObject({ chavePix: '', whatsapp: '', enderecoRetirada: 'Rua B, 2' });
  });
  it('pedido guarda como será entregue (a retirada não leva endereço)', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { endereco: _semEndereco, ...semEndereco } = novo;
    const ped = await r.pedidos.criar({ ...semEndereco, entrega: { tipo: 'retirada', data: '2026-12-24', horario: '10:00–12:00' } });
    const lido = await r.pedidos.obter(ped.id);
    expect(lido?.entrega).toEqual({ tipo: 'retirada', data: '2026-12-24', horario: '10:00–12:00' });
    expect(lido?.endereco).toBeUndefined();
  });
  it('guarda alterações de produto, pedido, conta e configuração', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const [p] = await r.produtos.listar();
    await r.produtos.salvar({ ...p, nome: 'Alterado' });
    expect((await r.produtos.listar()).find((x) => x.id === p.id)?.nome).toBe('Alterado');
    expect(await r.produtos.listar()).toHaveLength(14);
    const ped = await r.pedidos.criar({ ...novo });
    await r.pedidos.salvar({ ...ped, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto' });
    expect((await r.pedidos.obter(ped.id))?.situacaoDaEntrega).toBe('Pronto');
    const c = await r.contas.criar({ nome: 'Ana', sobrenome: 'S', email: 'a@b.com', senha: 's' });
    await r.contas.salvar({ ...c, nome: 'Bia' });
    expect((await r.contas.obter(c.id))?.nome).toBe('Bia');
    await r.configuracao.salvar({ chavePix: 'k', whatsapp: '1', enderecoRetirada: '' });
    expect(await criarRepositoriosLocais(m).configuracao.obter()).toMatchObject({ chavePix: 'k', whatsapp: '1', enderecoRetirada: '' });
    expect(m.getItem('encomendas:contas')).not.toContain('"s"');
  });

  const comprovante = { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: 'data:image/png;base64,QUJD', enviadoEm: '2026-10-06T12:00:00.000Z' };

  it('o arquivo do comprovante fica em chave própria e volta no pedido', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const ped = await r.pedidos.criar({ ...novo });
    await r.pedidos.salvar({ ...ped, comprovante });
    expect(m.getItem('encomendas:pedidos')).not.toContain('base64');
    expect(m.getItem(`encomendas:comprovante:${ped.id}`)).toContain('base64,QUJD');
    expect((await r.pedidos.obter(ped.id))?.comprovante).toEqual(comprovante);
    expect((await r.pedidos.daConta('c1'))[0].comprovante?.conteudo).toBe(comprovante.conteudo);
    await r.pedidos.salvar({ ...(await r.pedidos.obter(ped.id))!, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto' });
    expect((await r.pedidos.obter(ped.id))?.comprovante).toEqual(comprovante);
  });
  it('lixeira: excluir marca excluidoEm (listar devolve todos), restaurar tira a marca, apagar remove o pedido e o comprovante', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const a = await r.pedidos.criar({ ...novo });
    const b = await r.pedidos.criar({ ...novo });
    await r.pedidos.salvar({ ...b, comprovante });
    await r.pedidos.excluir(a.id);
    expect((await r.pedidos.obter(a.id))?.excluidoEm).toEqual(expect.any(String));
    expect((await r.pedidos.listar()).map((p) => p.id)).toEqual([b.id, a.id]);
    await r.pedidos.restaurar(a.id);
    expect('excluidoEm' in (await r.pedidos.obter(a.id))!).toBe(false);

    await r.pedidos.excluir(b.id);
    await r.pedidos.apagar(b.id);
    expect(await r.pedidos.obter(b.id)).toBeUndefined();
    expect(m.getItem(`encomendas:comprovante:${b.id}`)).toBeNull();
    expect((await r.pedidos.listar()).map((p) => p.id)).toEqual([a.id]);
  });
  it('sem espaço no navegador, avisa em português e não grava', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    // pedido "A combinar" nasce sem comprovante; o cliente envia um depois
    const { comprovante: _semComprovante, ...combinar } = novo;
    const ped = await r.pedidos.criar({ ...combinar, formaDePagamento: 'a-combinar' });
    const setItem = m.setItem.bind(m);
    m.setItem = (k, v) => {
      if (k.startsWith('encomendas:comprovante:')) throw new DOMException('cheio', 'QuotaExceededError');
      setItem(k, v);
    };
    const falha = r.pedidos.salvar({ ...ped, comprovante });
    await expect(falha).rejects.toThrow(ErroDeAcesso);
    await expect(falha).rejects.toThrow('Sem espaço no navegador para guardar o arquivo. Tente uma imagem menor.');
    expect((await r.pedidos.obter(ped.id))?.comprovante).toBeUndefined();
  });
  it('pedido por PIX sem comprovante é recusado (nada é gravado); "A combinar" nasce sem comprovante', async () => {
    const r = criarRepositoriosLocais(memoria());
    const { comprovante: _semComprovante, ...semComprovante } = novo;
    await expect(r.pedidos.criar(semComprovante)).rejects.toThrow(ErroDeAcesso);
    await expect(r.pedidos.criar({ ...novo, comprovante: { ...comprovante, conteudo: '' } })).rejects.toThrow('O pedido por PIX precisa do comprovante do pagamento.');
    expect(await r.pedidos.listar()).toEqual([]);
    const combinado = await r.pedidos.criar({ ...semComprovante, formaDePagamento: 'a-combinar' });
    expect(combinado.comprovante).toBeUndefined();
    const pix = await r.pedidos.criar({ ...novo, situacaoDoPagamento: 'Comprovante enviado' });
    expect((await r.pedidos.obter(pix.id))?.comprovante).toEqual(novo.comprovante);
  });
  it('a entrega só sai de "A preparar" com o pagamento confirmado (na mesma gravação vale); dados antigos continuam salvando', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const ped = await r.pedidos.criar({ ...novo, situacaoDoPagamento: 'Comprovante enviado' });
    await expect(r.pedidos.salvar({ ...ped, situacaoDaEntrega: 'Em preparação' })).rejects.toThrow('Aguardando confirmação do pagamento.');
    expect((await r.pedidos.obter(ped.id))?.situacaoDaEntrega).toBe('A preparar');
    // outras mudanças sem mexer na entrega passam
    await r.pedidos.salvar({ ...ped, situacaoDoPagamento: 'Em análise' });
    expect((await r.pedidos.obter(ped.id))?.situacaoDoPagamento).toBe('Em análise');
    await r.pedidos.salvar({ ...ped, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect((await r.pedidos.obter(ped.id))?.situacaoDaEntrega).toBe('Em preparação');
    // pedido antigo já adiantado sem pagamento confirmado: abre e salva, e anda depois de "A preparar"
    const antigo = { ...ped, id: 'velho', numero: 99, situacaoDoPagamento: 'Aguardando pagamento' as const, situacaoDaEntrega: 'Pronto' as const };
    m.setItem('encomendas:pedidos', JSON.stringify([...JSON.parse(m.getItem('encomendas:pedidos')!), { ...antigo, comprovante: undefined }]));
    await r.pedidos.salvar({ ...antigo, comprovante: undefined, veiculoId: 'v1' });
    await r.pedidos.salvar({ ...antigo, comprovante: undefined, situacaoDaEntrega: 'Em transporte' });
    expect((await r.pedidos.obter('velho'))?.situacaoDaEntrega).toBe('Em transporte');
  });
  it('a imagem da embalagem fica em chave própria, volta ao listar e some ao remover', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await r.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 3, unidade: 'unidade', tamanho: '25 cm', imagem: 'data:image/png;base64,AAAA' });
    expect(m.getItem('encomendas:embalagem-imagem:caixa')).toBe(JSON.stringify('data:image/png;base64,AAAA'));
    expect(m.getItem('encomendas:embalagens')).not.toContain('AAAA');
    const lida = (await criarRepositoriosLocais(m).embalagens.listar()).find((e) => e.id === 'caixa')!;
    expect([lida.tamanho, lida.imagem]).toEqual(['25 cm', 'data:image/png;base64,AAAA']);
    await r.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 3, unidade: 'unidade' });
    expect(m.getItem('encomendas:embalagem-imagem:caixa')).toBeNull();
    expect((await r.embalagens.listar()).find((e) => e.id === 'caixa')!.imagem).toBeUndefined();
  });
  it('sem espaço para a imagem da embalagem: ErroDeAcesso e a lista não muda', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    const original = m.setItem.bind(m);
    m.setItem = (k, v) => {
      if (k.startsWith('encomendas:embalagem-imagem:')) throw new Error('cheio');
      original(k, v);
    };
    await expect(r.embalagens.salvar({ id: 'x', nome: 'X', custo: 1, unidade: 'unidade', imagem: 'data:image/png;base64,AAAA' })).rejects.toBeInstanceOf(ErroDeAcesso);
    expect((await r.embalagens.listar()).map((e) => e.id)).toEqual(['embalagem-da-planilha']);
  });
  it('veículos: começa vazio; salva, edita pelo id e remove sem mexer nos pedidos', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    expect(await r.veiculos.listar()).toEqual([]);
    const fiorino = { id: 'v1', nome: 'Fiorino', placa: 'ABC1D23', motorista: 'João', whatsappMotorista: '(11) 91234-5678' };
    await r.veiculos.salvar(fiorino);
    await r.veiculos.salvar({ id: 'v2', nome: 'Moto', placa: '', motorista: '', whatsappMotorista: '' });
    await r.veiculos.salvar({ ...fiorino, motorista: 'Pedro' });
    expect(m.getItem('encomendas:veiculos')).not.toBeNull();
    const lidos = await criarRepositoriosLocais(m).veiculos.listar();
    expect(lidos.map((v) => [v.id, v.motorista])).toEqual([['v1', 'Pedro'], ['v2', '']]);
    const pedido = await r.pedidos.criar({ ...novo, situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' });
    await r.veiculos.remover('v1');
    expect((await r.veiculos.listar()).map((v) => v.id)).toEqual(['v2']);
    expect((await r.pedidos.obter(pedido.id))?.veiculoId).toBe('v1');
  });
  it('lista de compras: adicionar marca a falta da produção, sem duplicar; remover desmarca nas origens; tudo guardado', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    expect(await r.compras.listar()).toEqual([]);
    expect(await r.compras.faltas()).toEqual({});
    await r.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 }, 'produto:limao');
    await r.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 }, 'produto:limao');
    await r.compras.adicionar({ nome: 'Açúcar refinado', unidade: 'g', quantidade: 280 }, 'produto:alho');
    await r.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, 'produto:limao');
    expect(m.getItem('encomendas:lista-de-compras')).not.toBeNull();
    expect(m.getItem('encomendas:producao-faltas')).not.toBeNull();
    const outra = criarRepositoriosLocais(m);
    const lista = await outra.compras.listar();
    expect(lista.map((i) => [i.nome, i.partes.length])).toEqual([['Açúcar refinado', 2], ['Claras', 1]]);
    expect(await outra.compras.faltas()).toEqual({ 'produto:limao': ['acucar refinado|g', 'claras|g'], 'produto:alho': ['acucar refinado|g'] });

    await r.compras.removerOrigem('acucar refinado', 'produto:alho', 'g');
    expect((await r.compras.listar()).find((i) => i.chave === 'acucar refinado')?.partes.map((p) => p.origem)).toEqual(['produto:limao']);
    expect(await r.compras.faltas()).toEqual({ 'produto:limao': ['acucar refinado|g', 'claras|g'] });

    await r.compras.remover('acucar refinado');
    expect((await r.compras.listar()).map((i) => i.chave)).toEqual(['claras']);
    expect(await r.compras.faltas()).toEqual({ 'produto:limao': ['claras|g'] });
  });

  it('lista de compras: comprar guarda a compra; desfazer devolve à lista e marca a falta de novo; remover não apaga o comprado', async () => {
    const m = memoria();
    const r = criarRepositoriosLocais(m);
    await r.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, 'produto:limao');
    await r.compras.comprar('claras');
    expect((await criarRepositoriosLocais(m).compras.listar())[0].partes).toEqual([{ origem: 'produto:limao', unidade: 'g', quantidade: 140, comprada: 140 }]);

    // nova necessidade do mesmo produto: só a diferença fica pendente; remover tira só ela
    await r.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 210 }, 'produto:limao');
    expect((await r.compras.listar())[0].partes).toEqual([{ origem: 'produto:limao', unidade: 'g', quantidade: 210, comprada: 140 }]);
    await r.compras.remover('claras');
    expect((await r.compras.listar())[0].partes).toEqual([{ origem: 'produto:limao', unidade: 'g', quantidade: 140, comprada: 140 }]);
    expect(await r.compras.faltas()).toEqual({});

    await r.compras.desfazerCompra('claras');
    expect((await r.compras.listar())[0].partes).toEqual([{ origem: 'produto:limao', unidade: 'g', quantidade: 140 }]);
    expect(await r.compras.faltas()).toEqual({ 'produto:limao': ['claras|g'] });
  });

  it('lista de compras: os dados antigos (origens com data) são lidos e gravados no formato de hoje, sem perder nada', async () => {
    const m = memoria();
    m.setItem(
      'encomendas:lista-de-compras',
      JSON.stringify([
        {
          chave: 'manteiga sem sal',
          nome: 'Manteiga sem sal',
          partes: [
            { origem: '2026-12-24::limao', unidade: 'g', quantidade: 116.5 },
            { origem: '2026-12-31::limao', unidade: 'g', quantidade: 58.5 },
            { origem: '2026-12-24', unidade: 'g', quantidade: 147 },
          ],
        },
      ]),
    );
    m.setItem('encomendas:producao-faltas', JSON.stringify({ '2026-12-24::limao': ['manteiga sem sal|g'], '2026-12-31::limao': ['manteiga sem sal|g'], '2026-12-24': ['manteiga sem sal|g'] }));
    const r = criarRepositoriosLocais(m);
    expect((await r.compras.listar())[0].partes).toEqual([
      { origem: 'produto:limao', unidade: 'g', quantidade: 175 },
      { origem: 'geral', unidade: 'g', quantidade: 147 },
    ]);
    expect(await r.compras.faltas()).toEqual({ 'produto:limao': ['manteiga sem sal|g'], geral: ['manteiga sem sal|g'] });
    // a próxima gravação já guarda no formato novo
    await r.compras.adicionar({ nome: 'Claras', unidade: 'g', quantidade: 140 }, 'produto:limao');
    expect(JSON.parse(m.getItem('encomendas:lista-de-compras') ?? '[]')[0].partes.map((p: { origem: string }) => p.origem)).toEqual(['produto:limao', 'geral']);
    expect(Object.keys(JSON.parse(m.getItem('encomendas:producao-faltas') ?? '{}'))).toEqual(['produto:limao', 'geral']);
  });
});
