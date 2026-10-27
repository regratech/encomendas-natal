import { beforeEach, describe, expect, it } from 'vitest';
import {
  MENSAGEM_MAXIMO_DE_FOTOS,
  MENSAGEM_MAXIMO_DE_VIDEOS,
  MENSAGEM_PRECO_INFORMADO,
  MENSAGEM_PRECO_CALCULADO_SEM_RECEITA,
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
  MAXIMO_DE_VIDEOS,
  PREFIXO_DAS_MIDIAS,
  TAMANHO_MAXIMO_DA_IMAGEM,
  TAMANHO_MAXIMO_DO_VIDEO,
  videosDoProduto,
  type Disponibilidade,
  type Produto,
} from '@/dominio/produtos';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA } from './semente';
import { DESCRICOES_DA_SEMENTE } from './semente/descricoes';
import { criarRepositoriosLocais, ErroForaDeVenda } from './repositorios';

/** Um dataURL do tipo pedido, com `bytes` de tamanho (múltiplo de 3, para não ter enchimento). */
const arquivo = (tipo: string, bytes = 3) => `data:${tipo};base64,${'QUJD'.repeat(Math.ceil(bytes / 3))}`;
const nova = (tipo: string, bytes?: number) => ({ id: 'rascunho', tipo, conteudo: arquivo(tipo, bytes) });

/** Um produto novo À Venda, com uma foto. */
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

  it('produto novo no Preço Calculado sem receita: não tem preço, não vai à venda e o pedido é recusado', async () => {
    const r = repos();
    const dados: DadosDoProdutoNovo = { ...DADOS, modoDePreco: 'calculado', precoInformado: undefined, receitaId: undefined };
    await expect(r.produtos.criar(dados)).rejects.toThrow(MENSAGEM_PRECO_CALCULADO_SEM_RECEITA);
    await expect(r.produtos.criar({ ...dados, disponibilidade: 'esgotado' })).rejects.toThrow(MENSAGEM_PRECO_CALCULADO_SEM_RECEITA);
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

describe('produtos: a foto não é obrigatória (decisão da dona)', () => {
  it('produto novo sem foto pode ser criado em qualquer disponibilidade e mudar de uma para outra', async () => {
    const r = repos();
    const aVenda = await r.produtos.criar({ ...DADOS, fotos: undefined });
    expect(estaAVenda(aVenda)).toBe(true);
    const esgotado = await r.produtos.criar({ ...DADOS, nome: 'Outro', fotos: [], disponibilidade: 'esgotado' });
    expect(disponibilidadeDe(esgotado)).toBe('esgotado');
    const oculto = await r.produtos.criar({ ...DADOS, nome: 'Mais um', fotos: undefined, disponibilidade: 'oculto' });
    await r.produtos.salvar({ ...oculto, disponibilidade: 'a-venda' });
    expect(estaAVenda(await guardado(r, oculto.id))).toBe(true);
  });

  it('quem está na loja com foto pode perder a última foto e continua à venda', async () => {
    const r = repos();
    const p = await r.produtos.criar(DADOS);
    await r.produtos.salvar({ ...p, fotos: [] });
    const depois = await guardado(r, p.id);
    expect(depois.fotos).toBeUndefined();
    expect(estaAVenda(depois)).toBe(true);
  });

  it('os produtos de hoje, sem foto, saem e voltam da vitrine sem foto', async () => {
    const r = repos();
    const beef = await guardado(r, 'beef-wellington');
    expect(beef.fotos?.length ?? 0).toBe(0);
    await r.produtos.salvar({ ...beef, disponibilidade: 'oculto' });
    await r.produtos.salvar({ ...beef, disponibilidade: 'a-venda' });
    expect(estaAVenda(await guardado(r, beef.id))).toBe(true);
  });
});

describe('produtos: fotos e vídeo guardados à parte', () => {
  it('cada arquivo vai para a sua chave; a lista de produtos guarda só id e tipo', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, fotos: [nova('image/jpeg'), nova('image/png')], videos: [nova('video/webm')] });
    expect(p.fotos).toHaveLength(2);
    expect(p.fotos!.map((f) => f.tipo)).toEqual(['image/jpeg', 'image/png']);
    expect(p.videos?.map((v) => v.tipo)).toEqual(['video/webm']);
    expect(new Set([...p.fotos!.map((f) => f.id), ...p.videos!.map((v) => v.id)]).size).toBe(3);
    expect(guardados.getItem('encomendas:produtos')).not.toContain('base64');
    expect(JSON.stringify(await r.produtos.listar())).not.toContain('base64');
    expect(chavesDeMidia()).toHaveLength(3);
    expect(await r.produtos.midia(p.fotos![1].id)).toBe(arquivo('image/png'));
    expect(await r.produtos.midia('nao-existe')).toBeUndefined();
  });

  it('remover uma foto e trocar o vídeo apagam os arquivos antigos; salvar outra coisa não mexe neles', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, fotos: [nova('image/jpeg'), nova('image/webp')], videos: [nova('video/mp4')] });
    await r.produtos.salvar({ ...p, descricao: 'Nova descrição' });
    expect(chavesDeMidia()).toHaveLength(3);
    expect((await guardado(r, p.id)).fotos).toEqual(p.fotos);
    expect((await guardado(r, p.id)).videos).toEqual(p.videos);

    await r.produtos.salvar({ ...p, fotos: [p.fotos![1]], videos: [nova('video/webm')] });
    const depois = await guardado(r, p.id);
    expect(depois.fotos).toEqual([p.fotos![1]]);
    expect(depois.videos![0].id).not.toBe(p.videos![0].id);
    expect(await r.produtos.midia(p.fotos![0].id)).toBeUndefined();
    expect(await r.produtos.midia(p.videos![0].id)).toBeUndefined();
    expect(chavesDeMidia()).toHaveLength(2);

    await r.produtos.salvar({ ...depois, disponibilidade: 'oculto', fotos: [], videos: [] });
    expect(chavesDeMidia()).toHaveLength(0);
    const limpo = await guardado(r, p.id);
    expect(limpo.fotos).toBeUndefined();
    expect(limpo.videos).toBeUndefined();
  });

  it('1 vídeo por produto (arquivo ou link); o vídeo único dos dados antigos (`video`) vira o primeiro da lista ao gravar, sem perder o arquivo', async () => {
    const r = repos();
    await expect(r.produtos.criar({ ...DADOS, videos: Array.from({ length: MAXIMO_DE_VIDEOS + 1 }, () => nova('video/mp4')) })).rejects.toThrow(MENSAGEM_MAXIMO_DE_VIDEOS);
    await expect(r.produtos.criar({ ...DADOS, videos: [nova('video/mp4')], videoExterno: { provedor: 'youtube', id: 'dQw4w9WgXcQ' } })).rejects.toThrow(MENSAGEM_MAXIMO_DE_VIDEOS);
    expect(MENSAGEM_MAXIMO_DE_VIDEOS).toBe('Um produto pode ter 1 vídeo: um arquivo ou um link.');
    // um produto gravado antes, com o vídeo no campo antigo
    const p = await r.produtos.criar({ ...DADOS, videos: [nova('video/mp4')] });
    const { videos, ...semLista } = p;
    guardados.setItem('encomendas:produtos', JSON.stringify((await r.produtos.listar()).map((x) => (x.id === p.id ? { ...semLista, video: videos![0] } : x))));
    expect(videosDoProduto(await guardado(r, p.id))).toEqual(videos);
    await r.produtos.salvar({ ...(await guardado(r, p.id)), descricao: 'Outra' });
    const depois = await guardado(r, p.id);
    expect(depois.videos).toEqual(videos);
    expect(depois).not.toHaveProperty('video');
    expect(await r.produtos.midia(videos![0].id)).toBeDefined();
    // a lista nova manda: com `videos: []`, o vídeo antigo também sai
    await r.produtos.salvar({ ...(await guardado(r, p.id)), video: videos![0], videos: [] });
    expect(videosDoProduto(await guardado(r, p.id))).toEqual([]);
    expect(chavesDeMidia()).toEqual(p.fotos!.map((f) => PREFIXO_DAS_MIDIAS + f.id)); // só a foto do produto ficou
  });

  it('a versão pequena da foto vai para a chave dela e sai junto com a foto', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, fotos: [{ ...nova('image/webp'), conteudoDaMiniatura: arquivo('image/webp') }, nova('image/jpeg')] });
    const [comPequena, semPequena] = p.fotos!;
    expect(comPequena.miniatura).toEqual(expect.any(String));
    expect(comPequena).not.toHaveProperty('conteudoDaMiniatura');
    expect(semPequena.miniatura).toBeUndefined();
    expect(await r.produtos.midia(comPequena.miniatura!)).toBe(arquivo('image/webp'));
    expect(chavesDeMidia()).toHaveLength(3);
    expect(guardados.getItem('encomendas:produtos')).not.toContain('base64');
    // salvar outra coisa mantém a pequena; tirar a foto apaga as duas
    await r.produtos.salvar({ ...p, descricao: 'Outra' });
    expect((await guardado(r, p.id)).fotos![0]).toEqual(comPequena);
    await r.produtos.salvar({ ...p, fotos: [semPequena] });
    expect(chavesDeMidia()).toEqual([PREFIXO_DAS_MIDIAS + semPequena.id]);
  });

  it('o link do vídeo fica guardado (só o provedor e o id) e vale como o vídeo do produto', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, videoExterno: { provedor: 'vimeo', id: '76979871', hash: 'abc123' } });
    expect((await guardado(r, p.id)).videoExterno).toEqual({ provedor: 'vimeo', id: '76979871', hash: 'abc123' });
    expect(chavesDeMidia()).toHaveLength(p.fotos?.length ?? 0); // o link não guarda arquivo
    const { videoExterno: _sai, ...semLink } = await guardado(r, p.id);
    await r.produtos.salvar(semLink);
    expect((await guardado(r, p.id)).videoExterno).toBeUndefined();
  });

  it('produto antigo com mais fotos e vídeos do que os limites novos: salvar outra coisa não apaga nada; a dona pode tirar, mas não acrescentar', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, fotos: [nova('image/png')] });
    // os dados de antes de 26/10/2026: 6 fotos e 2 vídeos guardados
    const antigas = Array.from({ length: 6 }, (_, i) => ({ id: `antiga-${i}`, tipo: 'image/png' }));
    const videosAntigos = [{ id: 'video-a', tipo: 'video/mp4' }, { id: 'video-b', tipo: 'video/mp4' }];
    for (const m of [...antigas, ...videosAntigos]) guardados.setItem(PREFIXO_DAS_MIDIAS + m.id, JSON.stringify(arquivo(m.tipo)));
    guardados.setItem('encomendas:produtos', JSON.stringify((await r.produtos.listar()).map((x) => (x.id === p.id ? { ...x, fotos: antigas, videos: videosAntigos } : x))));
    await r.produtos.salvar({ ...(await guardado(r, p.id)), descricao: 'Mudou só o texto' });
    expect((await guardado(r, p.id)).fotos).toEqual(antigas);
    expect((await guardado(r, p.id)).videos).toEqual(videosAntigos);
    await r.produtos.salvar({ ...(await guardado(r, p.id)), fotos: antigas.slice(0, 5) });
    expect((await guardado(r, p.id)).fotos).toHaveLength(5);
    expect(await r.produtos.midia('antiga-5')).toBeUndefined();
    await expect(r.produtos.salvar({ ...(await guardado(r, p.id)), fotos: [...antigas.slice(0, 5), nova('image/png')] })).rejects.toThrow(MENSAGEM_MAXIMO_DE_FOTOS);
    await expect(r.produtos.salvar({ ...(await guardado(r, p.id)), videos: [...videosAntigos, nova('video/mp4')] })).rejects.toThrow(MENSAGEM_MAXIMO_DE_VIDEOS);
  });

  it('uma foto que não é deste produto (id inventado, sem arquivo) não entra', async () => {
    const r = repos();
    const p = await r.produtos.criar({ ...DADOS, disponibilidade: 'oculto', fotos: [{ id: 'de-outro', tipo: 'image/png' }] });
    expect(p.fotos).toBeUndefined();
  });

  it('recusa tipo e tamanho fora do limite, com mensagem clara, sem guardar nada', async () => {
    const r = repos();
    await expect(r.produtos.criar({ ...DADOS, fotos: [nova('image/gif')] })).rejects.toThrow(MENSAGEM_TIPO_DA_FOTO);
    await expect(r.produtos.criar({ ...DADOS, fotos: [nova('image/png', TAMANHO_MAXIMO_DA_IMAGEM + 3)] })).rejects.toThrow(MENSAGEM_TAMANHO_DA_FOTO);
    await expect(r.produtos.criar({ ...DADOS, fotos: Array.from({ length: MAXIMO_DE_FOTOS + 1 }, () => nova('image/png')) })).rejects.toThrow(MENSAGEM_MAXIMO_DE_FOTOS);
    await expect(r.produtos.criar({ ...DADOS, videos: [nova('video/quicktime')] })).rejects.toThrow(MENSAGEM_TIPO_DO_VIDEO);
    await expect(r.produtos.criar({ ...DADOS, videos: [{ id: 'x', tipo: 'video/mp4', conteudo: 'isto não é um arquivo' }] })).rejects.toThrow(MENSAGEM_TIPO_DO_VIDEO);
    await expect(r.produtos.criar({ ...DADOS, videos: [nova('video/mp4', TAMANHO_MAXIMO_DO_VIDEO + 3)] })).rejects.toThrow(MENSAGEM_TAMANHO_DO_VIDEO);
    await expect(r.produtos.criar({ ...DADOS, videoExterno: { provedor: 'youtube', id: 'curto' } })).rejects.toThrow('Link de vídeo não reconhecido.');
    // o campo antigo também passa pelas mesmas regras
    await expect(r.produtos.salvar({ ...(await guardado(r, 'beef-wellington')), video: nova('video/quicktime') })).rejects.toThrow(MENSAGEM_TIPO_DO_VIDEO);
    expect(MENSAGEM_TAMANHO_DO_VIDEO).toBe('O vídeo pode ter até 20 MB.');
    expect(chavesDeMidia()).toHaveLength(0);
    expect((await r.produtos.listar()).length).toBe(PRODUTOS_DA_PLANILHA.length);
  });
});

describe('descrições dos produtos da planilha (rodada visual de 14/10)', () => {


  it('os 14 produtos têm uma descrição curta, de uma ou duas frases, terminada em ponto', () => {
    expect(Object.keys(DESCRICOES_DA_SEMENTE).sort()).toEqual(PRODUTOS_DA_PLANILHA.map((p) => p.id).sort());
    for (const texto of Object.values(DESCRICOES_DA_SEMENTE)) {
      expect(texto.length).toBeLessThanOrEqual(160);
      expect(texto).toMatch(/\.$/);
      expect(texto.split(/\.\s/).length).toBeLessThanOrEqual(2);
      expect(texto).not.toMatch(/artesanal|o melhor|serve|alérg|glúten|lactose/i);
    }
  });

  it('sem nada guardado, a loja já mostra as descrições; preço e o resto do produto não mudam', async () => {
    const r = criarRepositoriosLocais(guardados);
    const lista = await r.produtos.listar();
    expect(lista).toHaveLength(14);
    for (const p of lista) {
      expect(p.descricao).toBe(DESCRICOES_DA_SEMENTE[p.id]);
      const { descricao: _d, ...resto } = p;
      expect(resto).toEqual(PRODUTOS_DA_PLANILHA.find((x) => x.id === p.id));
    }
  });

  it('com produtos guardados: preenche uma vez só as descrições vazias, nunca troca o que a dona escreveu, e o que ela apagar depois não volta', async () => {
    const iniciais: Produto[] = PRODUTOS_DA_PLANILHA.map((p) =>
      p.id === 'beef-wellington' ? { ...p, descricao: 'Texto da dona.' } : p.id === 'torta-de-frango-20cm' ? { ...p, descricao: '   ' } : { ...p },
    );
    guardados.setItem('encomendas:produtos', JSON.stringify(iniciais));
    const r = criarRepositoriosLocais(guardados);
    const lista = await r.produtos.listar();
    expect(lista.find((p) => p.id === 'beef-wellington')!.descricao).toBe('Texto da dona.');
    expect(lista.find((p) => p.id === 'torta-de-frango-20cm')!.descricao).toBe(DESCRICOES_DA_SEMENTE['torta-de-frango-20cm']);
    expect(lista.find((p) => p.id === 'cheesecake-de-frutas-vermelhas')!.descricao).toBe(DESCRICOES_DA_SEMENTE['cheesecake-de-frutas-vermelhas']);
    // ficou gravado (o servidor e os outros aparelhos leem o mesmo)
    expect((JSON.parse(guardados.getItem('encomendas:produtos')!) as Produto[]).every((p) => !!p.descricao)).toBe(true);
    // preços e o resto iguais
    for (const p of lista) {
      const { descricao: _d, ...resto } = p;
      const { descricao: _o, ...antes } = iniciais.find((x) => x.id === p.id)!;
      expect(resto).toEqual(antes);
    }

    // a dona apaga a descrição de um produto: continua vazia nas próximas leituras
    const cheesecake = lista.find((p) => p.id === 'cheesecake-de-frutas-vermelhas')!;
    await r.produtos.salvar({ ...cheesecake, descricao: undefined });
    expect((await r.produtos.listar()).find((p) => p.id === 'cheesecake-de-frutas-vermelhas')!.descricao).toBeUndefined();
    expect((await criarRepositoriosLocais(guardados).produtos.listar()).find((p) => p.id === 'cheesecake-de-frutas-vermelhas')!.descricao).toBeUndefined();
  });

  it('instalação nova: a dona apaga uma descrição antes de qualquer outra gravação e ela não volta', async () => {
    const r = criarRepositoriosLocais(guardados);
    const torta = (await r.produtos.listar()).find((p) => p.id === 'torta-de-camarao-20cm')!;
    await r.produtos.salvar({ ...torta, descricao: undefined });
    const depois = await criarRepositoriosLocais(guardados).produtos.listar();
    expect(depois.find((p) => p.id === 'torta-de-camarao-20cm')!.descricao).toBeUndefined();
    expect(depois.find((p) => p.id === 'beef-wellington')!.descricao).toBe(DESCRICOES_DA_SEMENTE['beef-wellington']);
  });
});
