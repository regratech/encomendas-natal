import { beforeEach, describe, expect, it } from 'vitest';
import {
  MENSAGEM_MAXIMO_DE_FOTOS,
  MENSAGEM_PRECO_INFORMADO,
  MENSAGEM_REGRA_DE_PRECO_PENDENTE,
  MENSAGEM_SEM_FOTO,
  MENSAGEM_TAMANHO_DA_FOTO,
  MENSAGEM_TAMANHO_DO_VIDEO,
  MENSAGEM_TIPO_DA_FOTO,
  MENSAGEM_TIPO_DO_VIDEO,
  type DadosDoProdutoNovo,
} from '@/dominio/cadastro-de-produto';
import { arredondar } from '@/dominio/dinheiro';
import { montarItem, totais, type NovoPedido } from '@/dominio/pedidos';
import { precoDeVenda, valorUnitario } from '@/dominio/precificacao';
import {
  apareceNaLoja,
  disponibilidadeDe,
  estaAVenda,
  MAXIMO_DE_FOTOS,
  PREFIXO_DAS_MIDIAS,
  TAMANHO_MAXIMO_DA_IMAGEM,
  TAMANHO_MAXIMO_DO_VIDEO,
  type Disponibilidade,
  type Produto,
} from '@/dominio/produtos';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA } from './semente';
import { criarRepositoriosLocais, ErroForaDeVenda } from './repositorios';

/** Um dataURL do tipo pedido, com `bytes` de tamanho (múltiplo de 3, para não ter enchimento). */
const arquivo = (tipo: string, bytes = 3) => `data:${tipo};base64,${'QUJD'.repeat(Math.ceil(bytes / 3))}`;
const nova = (tipo: string, bytes?: number) => ({ id: 'rascunho', tipo, conteudo: arquivo(tipo, bytes) });

/** Um produto novo À Venda: com a foto que a regra pede. */
const DADOS: DadosDoProdutoNovo = {
  nome: 'Rabanada Recheada',
  categoria: 'Sobremesas',
  fotos: [nova('image/png')],
  disponibilidade: 'a-venda',
  embalagemId: '',
  modoDePreco: 'informado',
  precoInformado: 48.5,
};

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
let guardados = memoria();
const repos = () => criarRepositoriosLocais(guardados);
const guardado = async (r: ReturnType<typeof repos>, id: string) => (await r.produtos.listar()).find((p) => p.id === id)!;
const chavesDeMidia = () => Array.from({ length: guardados.length }, (_, i) => guardados.key(i)!).filter((c) => c.startsWith(PREFIXO_DAS_MIDIAS));

function pedidoCom(p: Produto): NovoPedido {
  const itens = [montarItem(p, undefined, 'unidades', 1)];
  return { contaId: 'c1', itens, ...totais(itens), formaDePagamento: 'outra' } as unknown as NovoPedido;
}

beforeEach(() => {
  guardados = memoria();
});

describe('produtos: cadastro à mão', () => {
  it('cria com o id tirado do nome, sem repetir, e guarda o que foi preenchido', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, descricao: 'Com doce de leite', pesoOuQuantidade: '6 unidades', servePessoas: 6 });
    expect(p.id).toBe('rabanada-recheada');
    expect(p.criadoNoAdm).toBe(true);
    expect(await guardado(r, p.id)).toMatchObject({ nome: 'Rabanada Recheada', categoria: 'Sobremesas', descricao: 'Com doce de leite', pesoOuQuantidade: '6 unidades', servePessoas: 6 });
    expect((await r.produtos.criar(DADOS)).id).toBe('rabanada-recheada-2');
    // os da planilha continuam lá
    expect((await r.produtos.listar()).length).toBe(PRODUTOS_DA_PLANILHA.length + 2);
  });

  it('recusa sem nome, com pessoas inválidas e com preço informado vazio', async () => {
    const r = repos();
    await expect(r.produtos.criar({ ...DADOS, nome: '  ' })).rejects.toThrow('Informe o nome do produto.');
    await expect(r.produtos.criar({ ...DADOS, servePessoas: 0 })).rejects.toThrow(/pessoas/);
    await expect(r.produtos.criar({ ...DADOS, precoInformado: undefined })).rejects.toThrow(MENSAGEM_PRECO_INFORMADO);
    expect((await r.produtos.listar()).length).toBe(PRODUTOS_DA_PLANILHA.length);
  });
});

describe('produtos: os dois modos de preço', () => {
  it('Preço Informado é o preço de venda, sem somar a embalagem, e o pedido cobra esse valor', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, embalagemId: EMBALAGEM_DA_PLANILHA.id });
    expect(precoDeVenda(p, EMBALAGEM_DA_PLANILHA)).toBe(48.5);
    expect(estaAVenda(p)).toBe(true);
    const pedido = await r.pedidos.criar(pedidoCom(p));
    expect(pedido.itens[0].precoAplicado).toBe(48.5);
  });

  it('produto da planilha no Preço Informado vende pelo valor digitado; de volta ao Calculado, vale a conta da planilha', async () => {
    const r = repos();
    const torta = await guardado(r, 'torta-mousse-de-alho-poro');
    expect(arredondar(valorUnitario(torta, EMBALAGEM_DA_PLANILHA))).toBe(164.4);
    await r.produtos.salvar({ ...torta, modoDePreco: 'informado', precoInformado: 150 });
    expect(valorUnitario(await guardado(r, torta.id), EMBALAGEM_DA_PLANILHA)).toBe(150);
    await r.produtos.salvar({ ...torta, modoDePreco: 'calculado', precoInformado: 150 });
    expect(arredondar(valorUnitario(await guardado(r, torta.id), EMBALAGEM_DA_PLANILHA))).toBe(164.4);
  });

  it('os produtos da planilha guardados antes continuam com o preço de hoje', async () => {
    const r = repos();
    for (const p of await r.produtos.listar()) {
      expect(precoDeVenda(p, EMBALAGEM_DA_PLANILHA)).toBeCloseTo(p.custo / (1 - p.percentualVenda / 100) + 10, 10);
      expect(estaAVenda(p)).toBe(true);
    }
  });

  it('produto novo no Preço Calculado: sem regra definida não tem preço, não vai à venda e o pedido é recusado', async () => {
    const r = repos();
    const dados: DadosDoProdutoNovo = { ...DADOS, modoDePreco: 'calculado', precoInformado: undefined };
    await expect(r.produtos.criar(dados)).rejects.toThrow(MENSAGEM_REGRA_DE_PRECO_PENDENTE);
    await expect(r.produtos.criar({ ...dados, disponibilidade: 'esgotado' })).rejects.toThrow(MENSAGEM_REGRA_DE_PRECO_PENDENTE);
    const p = await r.produtos.criar({ ...dados, disponibilidade: 'oculto' });
    expect(precoDeVenda(p)).toBeNull();
    expect(estaAVenda(p)).toBe(false);
    expect(apareceNaLoja(p)).toBe(false);
    // mesmo com o registro forçado para "à venda", a regra do pedido não deixa passar
    guardados.setItem('encomendas:produtos', JSON.stringify((await r.produtos.listar()).map((x) => (x.id === p.id ? { ...x, disponibilidade: 'a-venda' } : x))));
    await expect(r.pedidos.criar(pedidoCom(await guardado(r, p.id)))).rejects.toBeInstanceOf(ErroForaDeVenda);
    // com o preço digitado, vende
    await r.produtos.salvar({ ...p, modoDePreco: 'informado', precoInformado: 30, disponibilidade: 'a-venda' });
    expect((await r.pedidos.criar(pedidoCom(await guardado(r, p.id)))).itens[0].precoAplicado).toBe(30);
  });
});

describe('produtos: três estados de disponibilidade', () => {
  it('produto antigo com `ativo: false` continua fora da vitrine; sem `ativo`, à venda; nada é apagado', async () => {
    const antigos = PRODUTOS_DA_PLANILHA.map((p, i) => (i === 0 ? { ...p, ativo: false } : i === 1 ? { ...p, ativo: true } : p));
    guardados.setItem('encomendas:produtos', JSON.stringify(antigos));
    const lista = await repos().produtos.listar();
    expect(lista.length).toBe(PRODUTOS_DA_PLANILHA.length);
    expect(disponibilidadeDe(lista[0])).toBe('oculto');
    expect(apareceNaLoja(lista[0])).toBe(false);
    expect(disponibilidadeDe(lista[1])).toBe('a-venda');
    expect(disponibilidadeDe(lista[2])).toBe('a-venda');
  });

  it.each<[Disponibilidade, boolean, boolean]>([
    ['a-venda', true, true],
    ['esgotado', true, false],
    ['oculto', false, false],
  ])('%s: aparece na loja %s, pode ser pedido %s', async (disponibilidade, naLoja, vende) => {
    const r = repos();
    const beef = await guardado(r, 'beef-wellington');
    await r.produtos.salvar({ ...beef, disponibilidade });
    const p = await guardado(r, beef.id);
    expect(apareceNaLoja(p)).toBe(naLoja);
    if (vende) expect((await r.pedidos.criar(pedidoCom(p))).numero).toBe(5400);
    else await expect(r.pedidos.criar(pedidoCom(p))).rejects.toBeInstanceOf(ErroForaDeVenda);
    // esgotado não é apagado: o registro continua inteiro
    expect(p).toMatchObject({ nome: beef.nome, custo: beef.custo, percentualVenda: beef.percentualVenda });
  });
});

describe('produtos: a foto é obrigatória para aparecer na loja', () => {
  it('produto novo sem foto só é criado Fora da Vitrine; à Venda e Esgotado Visível são recusados com a mensagem', async () => {
    const r = repos();
    await expect(r.produtos.criar({ ...DADOS, fotos: undefined })).rejects.toThrow(MENSAGEM_SEM_FOTO);
    await expect(r.produtos.criar({ ...DADOS, fotos: [], disponibilidade: 'esgotado' })).rejects.toThrow(MENSAGEM_SEM_FOTO);
    expect((await r.produtos.listar()).length).toBe(PRODUTOS_DA_PLANILHA.length);
    const p = await r.produtos.criar({ ...DADOS, fotos: undefined, disponibilidade: 'oculto' });
    expect(disponibilidadeDe(p)).toBe('oculto');
    // sem foto não sai de Fora Da Vitrine; com a foto, sai
    await expect(r.produtos.salvar({ ...p, disponibilidade: 'a-venda' })).rejects.toThrow(MENSAGEM_SEM_FOTO);
    await expect(r.produtos.salvar({ ...p, disponibilidade: 'esgotado' })).rejects.toThrow(MENSAGEM_SEM_FOTO);
    await r.produtos.salvar({ ...p, disponibilidade: 'a-venda', fotos: [nova('image/png')] });
    expect(estaAVenda(await guardado(r, p.id))).toBe(true);
  });

  it('quem está na loja com foto não pode perder a última foto sem sair da vitrine', async () => {
    const r = repos();
    const p = await r.produtos.criar(DADOS);
    await expect(r.produtos.salvar({ ...p, fotos: [] })).rejects.toThrow(MENSAGEM_SEM_FOTO);
    expect((await guardado(r, p.id)).fotos).toEqual(p.fotos);
    await r.produtos.salvar({ ...p, fotos: [], disponibilidade: 'oculto' });
    expect((await guardado(r, p.id)).fotos).toBeUndefined();
  });

  it('CUIDADO DA MIGRAÇÃO: os 14 produtos de hoje, sem foto e à venda, continuam à venda e aceitam salvar os outros campos; só não voltam de Fora da Vitrine sem foto', async () => {
    const r = repos();
    const todos = await r.produtos.listar();
    expect(todos).toHaveLength(14);
    expect(todos.every((p) => !p.fotos?.length && estaAVenda(p))).toBe(true);
    for (const p of todos) await r.produtos.salvar({ ...p, descricao: 'Descrição nova', percentualVenda: p.percentualVenda });
    const depois = await r.produtos.listar();
    expect(depois.every((p) => estaAVenda(p) && p.descricao === 'Descrição nova')).toBe(true);
    // entre os dois estados da vitrine também pode
    const beef = await guardado(r, 'beef-wellington');
    await r.produtos.salvar({ ...beef, disponibilidade: 'esgotado' });
    await r.produtos.salvar({ ...beef, disponibilidade: 'a-venda' });
    expect(estaAVenda(await guardado(r, beef.id))).toBe(true);
    // saiu da vitrine: para voltar, precisa da foto
    await r.produtos.salvar({ ...beef, disponibilidade: 'oculto' });
    await expect(r.produtos.salvar({ ...beef, disponibilidade: 'a-venda' })).rejects.toThrow(MENSAGEM_SEM_FOTO);
    await r.produtos.salvar({ ...beef, disponibilidade: 'a-venda', fotos: [nova('image/jpeg')] });
    expect(estaAVenda(await guardado(r, beef.id))).toBe(true);
  });
});

describe('produtos: fotos e vídeo guardados à parte', () => {
  it('cada arquivo vai para a sua chave; a lista de produtos guarda só id e tipo', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, fotos: [nova('image/jpeg'), nova('image/png')], video: nova('video/mp4') });
    expect(p.fotos).toHaveLength(2);
    expect(p.fotos!.map((f) => f.tipo)).toEqual(['image/jpeg', 'image/png']);
    expect(p.video?.tipo).toBe('video/mp4');
    expect(new Set([...p.fotos!.map((f) => f.id), p.video!.id]).size).toBe(3);
    expect(guardados.getItem('encomendas:produtos')).not.toContain('base64');
    expect(JSON.stringify(await r.produtos.listar())).not.toContain('base64');
    expect(chavesDeMidia()).toHaveLength(3);
    expect(await r.produtos.midia(p.fotos![1].id)).toBe(arquivo('image/png'));
    expect(await r.produtos.midia('nao-existe')).toBeUndefined();
  });

  it('remover uma foto e trocar o vídeo apagam os arquivos antigos; salvar outra coisa não mexe neles', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, fotos: [nova('image/jpeg'), nova('image/webp')], video: nova('video/mp4') });
    await r.produtos.salvar({ ...p, descricao: 'Nova descrição' });
    expect(chavesDeMidia()).toHaveLength(3);
    expect((await guardado(r, p.id)).fotos).toEqual(p.fotos);

    await r.produtos.salvar({ ...p, fotos: [p.fotos![1]], video: nova('video/webm') });
    const depois = await guardado(r, p.id);
    expect(depois.fotos).toEqual([p.fotos![1]]);
    expect(depois.video!.id).not.toBe(p.video!.id);
    expect(await r.produtos.midia(p.fotos![0].id)).toBeUndefined();
    expect(await r.produtos.midia(p.video!.id)).toBeUndefined();
    expect(chavesDeMidia()).toHaveLength(2);

    await r.produtos.salvar({ ...depois, disponibilidade: 'oculto', fotos: [], video: undefined });
    expect(chavesDeMidia()).toHaveLength(0);
    const limpo = await guardado(r, p.id);
    expect(limpo.fotos).toBeUndefined();
    expect(limpo.video).toBeUndefined();
  });

  it('uma foto que não é deste produto (id inventado, sem arquivo) não entra', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, disponibilidade: 'oculto', fotos: [{ id: 'de-outro', tipo: 'image/png' }] });
    expect(p.fotos).toBeUndefined();
    // e não serve de foto para o produto ir à loja
    await expect(r.produtos.criar({ ...DADOS, fotos: [{ id: 'de-outro', tipo: 'image/png' }] })).rejects.toThrow(MENSAGEM_SEM_FOTO);
  });

  it('recusa tipo e tamanho fora do limite, com mensagem clara, sem guardar nada', async () => {
    const r = repos();
    await expect(r.produtos.criar({ ...DADOS, fotos: [nova('image/gif')] })).rejects.toThrow(MENSAGEM_TIPO_DA_FOTO);
    await expect(r.produtos.criar({ ...DADOS, fotos: [nova('image/png', TAMANHO_MAXIMO_DA_IMAGEM + 3)] })).rejects.toThrow(MENSAGEM_TAMANHO_DA_FOTO);
    await expect(r.produtos.criar({ ...DADOS, fotos: Array.from({ length: MAXIMO_DE_FOTOS + 1 }, () => nova('image/png')) })).rejects.toThrow(MENSAGEM_MAXIMO_DE_FOTOS);
    await expect(r.produtos.criar({ ...DADOS, video: nova('video/quicktime') })).rejects.toThrow(MENSAGEM_TIPO_DO_VIDEO);
    await expect(r.produtos.criar({ ...DADOS, video: { id: 'x', tipo: 'video/mp4', conteudo: 'isto não é um arquivo' } })).rejects.toThrow(MENSAGEM_TIPO_DO_VIDEO);
    await expect(r.produtos.criar({ ...DADOS, video: nova('video/mp4', TAMANHO_MAXIMO_DO_VIDEO + 3) })).rejects.toThrow(MENSAGEM_TAMANHO_DO_VIDEO);
    expect(MENSAGEM_TAMANHO_DO_VIDEO).toBe('O vídeo pode ter até 30 MB.');
    expect(chavesDeMidia()).toHaveLength(0);
    expect((await r.produtos.listar()).length).toBe(PRODUTOS_DA_PLANILHA.length);
  });
});
