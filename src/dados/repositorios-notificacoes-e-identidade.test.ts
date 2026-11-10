import { describe, expect, it, vi } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import { comPagamento, type NovoPedido } from '@/dominio/pedidos';
import { MAXIMO_DA_FRASE_DA_VITRINE, MENSAGEM_CONJUNTO_DESCONHECIDO, MENSAGEM_TAMANHO_DA_CAPA, MENSAGEM_TAMANHO_DO_LOGO, MENSAGEM_TIPO_DA_CAPA, MENSAGEM_TIPO_DO_LOGO, TAMANHO_MAXIMO_DA_CAPA, TAMANHO_MAXIMO_DO_LOGO } from '@/dominio/identidade-visual';
import { ID_DA_CAPA, MENSAGEM_BANNER_INVALIDO, MENSAGEM_ESTATICO_COM_UMA, MENSAGEM_MAXIMO_DO_BANNER, MENSAGEM_MIDIA_DO_BANNER_SUMIU, MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER, MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER, MENSAGEM_TIPO_DA_MIDIA_DO_BANNER, TAMANHO_MAXIMO_DA_FOTO_DO_BANNER, TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER } from '@/dominio/banner-da-vitrine';
import type { EnviadorDeEmail } from '@/dominio/notificacoes';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import { CHAVE_DA_CAPA_DO_BUFFET, CHAVE_DAS_NOTIFICACOES, CHAVE_DO_LOGO_DO_BUFFET, CHAVE_DO_LOGO_ESCURO_DO_BUFFET, criarRepositoriosLocais, ErroDeAcesso } from './repositorios';
import { buscarComoAdm } from '../../testes/navegador';

// a parte que está dormindo (pendente por decisão da dona) é testada com a chave ligada só aqui dentro
vi.mock('@/dominio/notificacoes', async (original) => ({ ...(await original<typeof import('@/dominio/notificacoes')>()), NOTIFICACOES_POR_EMAIL_LIGADAS: true }));

const novo: NovoPedido = {
  contaId: 'c1',
  itens: [],
  subtotal: 10,
  total: 10,
  formaDePagamento: 'a-combinar',
  situacaoDoPagamento: 'Aguardando pagamento',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '1', complemento: '', bairro: 'B', cidade: 'C', uf: 'SP' },
  entrega: { tipo: 'entrega' },
  horarioParaReceber: { periodo: 'tarde' },
};

/** O servidor inteiro em memória: as telas falam com ele como no app de verdade. */
function servidor() {
  const armazenamento = criarArmazenamento();
  const app = criarApp(armazenamento);
  const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
  return { repos: criarRepositoriosRemotos('/api', buscar), armazenamento, app };
}

const resumo = (lista: { numero: number; evento: string; situacao: string }[]) => lista.map((n) => `${n.numero} ${n.evento} ${n.situacao}`);

describe('notificações gravadas pelo servidor quando o pedido muda de situação', () => {
  it('um pedido, passo a passo: cada aviso é gravado uma vez, pendente, com o número e a atualização', async () => {
    const { repos, armazenamento } = servidor();
    const criado = await repos.pedidos.criar({ ...novo });
    expect(await repos.notificacoes.listar()).toEqual([]); // pedido novo não avisa nada
    expect(armazenamento.getItem(CHAVE_DAS_NOTIFICACOES)).toBeNull();

    // confirmar o pagamento leva o pedido para "Em preparação": um aviso só, que diz as duas coisas
    const pago = comPagamento(criado, 'Confirmado');
    await repos.pedidos.salvar(pago);
    let fila = await repos.notificacoes.listar();
    expect(resumo(fila)).toEqual(['5400 pagamento-confirmado pendente']);
    expect(fila[0]).toMatchObject({
      pedidoId: criado.id,
      numero: 5400,
      email: 'ana@ex.com',
      nome: 'Ana Souza',
      assunto: 'Pedido #5400: pagamento confirmado',
      tentativas: 0,
      motivo: 'Serviço de e-mail não configurado',
    });
    expect(fila[0].texto).toContain('O pagamento do seu pedido #5400 foi confirmado. O pedido entrou em preparação.');
    expect(fila[0].texto).toContain('Entrega em:\nRua A, 1');
    expect(fila[0].texto).toContain('Preferência de horário informada: Tarde');
    expect(fila[0].texto).toContain('Seu pedido:\n');
    expect(new Date(fila[0].criadaEm).getTime()).not.toBeNaN();

    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Pronto' }); // "Pronto" não avisa
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' });
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Entregue' });
    fila = await repos.notificacoes.listar();
    // a mais nova primeiro
    expect(resumo(fila)).toEqual(['5400 entregue pendente', '5400 em-transporte pendente', '5400 pagamento-confirmado pendente']);
    expect(fila[1].texto).toContain('Seu pedido #5400 está em transporte.');
    expect(fila[0].texto).toContain('Seu pedido #5400 foi entregue.');
    // nada é dado como enviado enquanto o serviço está desligado
    expect(fila.every((n) => n.situacao === 'pendente' && n.tentativas === 0 && n.enviadaEm === undefined && n.motivo === 'Serviço de e-mail não configurado')).toBe(true);
    expect(await repos.notificacoes.servico()).toEqual({ ligado: false, motivo: 'Serviço de e-mail não configurado' });
  });

  it('gravar de novo, ou voltar atrás e entrar de novo na mesma situação, não cria outra', async () => {
    const { repos } = servidor();
    const criado = await repos.pedidos.criar({ ...novo });
    const pago = comPagamento(criado, 'Confirmado');
    await repos.pedidos.salvar(pago);
    await repos.pedidos.salvar(pago); // a mesma gravação de novo
    await repos.pedidos.salvar({ ...pago, veiculoId: 'v1' }); // outra coisa mudou, a situação não
    expect(resumo(await repos.notificacoes.listar())).toEqual(['5400 pagamento-confirmado pendente']);

    // o pagamento volta para análise e é confirmado de novo; o preparo volta e recomeça
    await repos.pedidos.salvar({ ...pago, situacaoDoPagamento: 'Em análise' });
    await repos.pedidos.salvar(pago);
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'A preparar' });
    await repos.pedidos.salvar(pago);
    // vai e volta do transporte
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Em transporte' });
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Pronto' });
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Em transporte' });
    expect(resumo(await repos.notificacoes.listar())).toEqual(['5400 em-transporte pendente', '5400 pagamento-confirmado pendente']);
    expect(resumo(await repos.notificacoes.doPedido(criado.id))).toEqual(['5400 em-transporte pendente', '5400 pagamento-confirmado pendente']);
    expect(await repos.notificacoes.doPedido('outro')).toEqual([]);
  });

  it('mudança em lote: um aviso por pedido que mudou; quem não mudou não ganha aviso; repetir o lote não repete', async () => {
    const { repos } = servidor();
    const a = await repos.pedidos.criar({ ...novo });
    const b = await repos.pedidos.criar({ ...novo, dados: { ...novo.dados, nomeCompleto: 'Bruno Dias', email: 'bruno@ex.com' } });
    const c = await repos.pedidos.criar({ ...novo });
    await repos.pedidos.excluir(c.id); // na lixeira, o lote não mexe
    const ids = [a.id, b.id, c.id, 'nao-existe'];

    // antes do pagamento ninguém sai de "A preparar": nada muda, nada é avisado
    await repos.pedidos.mudarEmLote({ ids, campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    expect(await repos.notificacoes.listar()).toEqual([]);

    const confirmados = await repos.pedidos.mudarEmLote({ ids, campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    expect(confirmados.map((r) => r.alterado)).toEqual([true, true, false, false]);
    let fila = await repos.notificacoes.listar();
    expect(resumo(fila).sort()).toEqual(['5400 pagamento-confirmado pendente', '5401 pagamento-confirmado pendente']);
    expect(fila.find((n) => n.numero === 5401)).toMatchObject({ email: 'bruno@ex.com', nome: 'Bruno Dias', pedidoId: b.id });
    expect(fila.find((n) => n.numero === 5401)!.texto).toContain('Olá, Bruno Dias.\n\nO pagamento do seu pedido #5401 foi confirmado. O pedido entrou em preparação.');

    await repos.pedidos.mudarEmLote({ ids, campo: 'situacaoDoPagamento', valor: 'Confirmado' }); // já estão: nada
    await repos.pedidos.mudarEmLote({ ids: [a.id, a.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    await repos.pedidos.mudarEmLote({ ids, campo: 'situacaoDaEntrega', valor: 'Em transporte' }); // só o b muda agora
    await repos.pedidos.mudarEmLote({ ids, campo: 'situacaoDaEntrega', valor: 'Pronto' });
    await repos.pedidos.mudarEmLote({ ids, campo: 'situacaoDaEntrega', valor: 'Em transporte' }); // de novo: sem aviso novo
    fila = await repos.notificacoes.listar();
    expect(resumo(fila).sort()).toEqual([
      '5400 em-transporte pendente',
      '5400 pagamento-confirmado pendente',
      '5401 em-transporte pendente',
      '5401 pagamento-confirmado pendente',
    ]);
    expect(fila.every((n) => n.situacao === 'pendente' && n.tentativas === 0)).toBe(true);
    expect(await repos.notificacoes.doPedido(c.id)).toEqual([]);
  });

  it('na retirada, a mensagem leva o endereço de retirada de Configurações quando o pedido não guardou a cópia', async () => {
    const { repos } = servidor();
    await repos.configuracao.salvar({ chavePix: '', whatsapp: '', retirada: { cep: '01001-000', logradouro: 'Rua do Buffet', numero: '100', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' } });
    const criado = await repos.pedidos.criar({ ...novo, endereco: undefined, entrega: { tipo: 'retirada' } });
    await repos.pedidos.salvar(comPagamento(criado, 'Confirmado'));
    expect((await repos.notificacoes.listar())[0].texto).toContain('Retirada em:\nRua do Buffet, 100\nCentro · São Paulo/SP · CEP 01001-000');
  });

  it('pedido de retirada, pelo servidor: avisa no "Pronto" e no "Entregue" (como retirado), nunca no "Em transporte"; um pedido só ou em lote', async () => {
    const { repos } = servidor();
    const retirada = { ...novo, endereco: undefined, entrega: { tipo: 'retirada' as const, enderecoRetirada: 'Rua do Buffet, 100' } };
    const a = await repos.pedidos.criar(retirada);
    const b = await repos.pedidos.criar(retirada);
    const deEntrega = await repos.pedidos.criar({ ...novo });
    const ids = [a.id, b.id, deEntrega.id];
    await repos.pedidos.mudarEmLote({ ids, campo: 'situacaoDoPagamento', valor: 'Confirmado' });

    const pago = (await repos.pedidos.obter(a.id))!;
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Pronto' });
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Em preparação' });
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Pronto' }); // de novo: não repete
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Em transporte' }); // na retirada não avisa
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Entregue' });
    const doA = await repos.notificacoes.doPedido(a.id);
    expect(doA.map((n) => [n.evento, n.assunto])).toEqual([
      ['entregue', 'Pedido #5400: retirado'],
      ['pronto-para-retirada', 'Pedido #5400: pronto para retirada'],
      ['pagamento-confirmado', 'Pedido #5400: pagamento confirmado'],
    ]);
    expect(doA[0].texto).toContain('Olá, Ana Souza.\n\nSeu pedido #5400 foi retirado.\n\nSeu pedido:\n');
    expect(doA[1].texto).toContain('Olá, Ana Souza.\n\nSeu pedido #5400 está pronto para retirada.\n\nSeu pedido:\n');
    expect(doA[1].texto).toContain('Retirada em:\nRua do Buffet, 100\n\nPreferência de horário informada: Tarde');
    expect(doA.map((n) => n.assunto + n.texto).join(' ')).not.toMatch(/transporte|entregue/i);

    // em lote: "Pronto" avisa só o de retirada; "Em transporte" avisa só o de entrega
    await repos.pedidos.mudarEmLote({ ids: [b.id, deEntrega.id], campo: 'situacaoDaEntrega', valor: 'Pronto' });
    await repos.pedidos.mudarEmLote({ ids: [b.id, deEntrega.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    expect((await repos.notificacoes.doPedido(b.id)).map((n) => n.evento)).toEqual(['pronto-para-retirada', 'pagamento-confirmado']);
    expect((await repos.notificacoes.doPedido(deEntrega.id)).map((n) => n.evento)).toEqual(['em-transporte', 'pagamento-confirmado']);
    expect((await repos.notificacoes.listar()).every((n) => n.situacao === 'pendente' && n.tentativas === 0)).toBe(true);
  });

  it('o encaixe do serviço de verdade: com um enviador ligado, a notificação nova é enviada uma vez e fica "enviado" ou "falhou"', async () => {
    const enviar = vi.fn<EnviadorDeEmail['enviar']>().mockResolvedValueOnce({ enviado: true }).mockResolvedValueOnce({ enviado: false, motivo: 'Endereço Recusado' });
    const repos = criarRepositoriosLocais(criarArmazenamento(), { enviador: { ligado: true, enviar } });
    const criado = await repos.pedidos.criar({ ...novo });
    const pago = comPagamento(criado, 'Confirmado');
    await repos.pedidos.salvar(pago);
    await repos.pedidos.salvar(pago);
    await repos.pedidos.salvar({ ...pago, situacaoDaEntrega: 'Entregue' });
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls[0][0]).toMatchObject({ para: 'ana@ex.com', assunto: 'Pedido #5400: pagamento confirmado' });
    const fila = await repos.notificacoes.listar();
    expect(fila.map((n) => [n.evento, n.situacao, n.tentativas, n.motivo])).toEqual([
      ['entregue', 'falhou', 1, 'Endereço Recusado'],
      ['pagamento-confirmado', 'enviado', 1, undefined],
    ]);
    expect(await repos.notificacoes.servico()).toEqual({ ligado: true });
  });

  it('um problema ao guardar a notificação não impede a gravação do pedido', async () => {
    const armazenamento = criarArmazenamento();
    const repos = criarRepositoriosLocais(armazenamento);
    const criado = await repos.pedidos.criar({ ...novo });
    armazenamento.setItem(CHAVE_DAS_NOTIFICACOES, 'isto não é uma lista');
    const erroNoConsole = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await repos.pedidos.salvar(comPagamento(criado, 'Confirmado'));
    expect(erroNoConsole).toHaveBeenCalled();
    erroNoConsole.mockRestore();
    expect((await repos.pedidos.obter(criado.id))?.situacaoDoPagamento).toBe('Confirmado');
  });
});

describe('identidade visual guardada no servidor', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const dataUrl = (tipo: string, bytes: number) => `data:${tipo};base64,${'A'.repeat(Math.ceil((bytes * 4) / 3))}`;

  it('sem nada guardado vale o conjunto padrão, sem logo; salvar grava o conjunto escolhido', async () => {
    const { repos } = servidor();
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
    expect(await repos.identidade.salvar({ conjunto: 'vinho' })).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'vinho' });
    expect(await repos.identidade.obter()).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'vinho' });
  });

  it('só aceita conjunto da lista (nenhuma cor livre) e logo em JPG, PNG ou WEBP de até 500 KB', async () => {
    const { repos, armazenamento } = servidor();
    const recusa = async (nova: Parameters<typeof repos.identidade.salvar>[0], mensagem: string) => {
      const erro = await repos.identidade.salvar(nova).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ErroDeAcesso);
      expect((erro as Error).message).toBe(mensagem);
    };
    await recusa({ conjunto: 'rosa-choque' }, MENSAGEM_CONJUNTO_DESCONHECIDO);
    await recusa({ conjunto: 'vinho', logo: dataUrl('image/svg+xml', 200) }, MENSAGEM_TIPO_DO_LOGO);
    await recusa({ conjunto: 'vinho', logo: dataUrl('image/png', TAMANHO_MAXIMO_DO_LOGO + 3000) }, MENSAGEM_TAMANHO_DO_LOGO);
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
    expect(armazenamento.getItem(CHAVE_DO_LOGO_DO_BUFFET)).toBeNull();
  });

  it('o logo fica numa chave própria e sai por /api/logo-do-buffet; trocar muda a versão; remover apaga o arquivo', async () => {
    const { repos, armazenamento, app } = servidor();
    expect((await app.request('/api/logo-do-buffet')).status).toBe(404);

    const comLogo = await repos.identidade.salvar({ conjunto: 'verde-oliva', logo: PNG });
    expect(comLogo).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'verde-oliva', logo: { tipo: 'image/png', versao: expect.any(String) as string } });
    expect(JSON.parse(armazenamento.getItem(CHAVE_DO_LOGO_DO_BUFFET)!)).toBe(PNG);
    const resposta = await app.request(`/api/logo-do-buffet?v=${comLogo.logo!.versao}`);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('Content-Type')).toBe('image/png');
    expect(resposta.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(Buffer.from(await resposta.arrayBuffer()).toString('base64')).toBe(PNG.split(',')[1]);

    // trocar só o conjunto mantém o logo e a versão dele
    expect(await repos.identidade.salvar({ conjunto: 'preto-e-cinza' })).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'preto-e-cinza', logo: comLogo.logo });
    // logo novo: versão nova (o navegador busca o arquivo novo)
    const trocado = await repos.identidade.salvar({ conjunto: 'preto-e-cinza', logo: dataUrl('image/webp', 400) });
    expect(trocado.logo).toMatchObject({ tipo: 'image/webp' });
    expect(trocado.logo!.versao).not.toBe(comLogo.logo!.versao);

    expect(await repos.identidade.salvar({ conjunto: 'preto-e-cinza', logo: null })).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'preto-e-cinza' });
    expect(armazenamento.getItem(CHAVE_DO_LOGO_DO_BUFFET)).toBeNull();
    expect((await app.request('/api/logo-do-buffet')).status).toBe(404);
  });

  it('um arquivo que não é imagem aceita, mesmo posto à mão na chave do logo, não sai pelo servidor; conjunto estragado volta ao padrão', async () => {
    const { repos, armazenamento, app } = servidor();
    armazenamento.setItem(CHAVE_DO_LOGO_DO_BUFFET, JSON.stringify('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='));
    expect((await app.request('/api/logo-do-buffet')).status).toBe(404);
    armazenamento.setItem('encomendas:identidade-visual', JSON.stringify({ conjunto: 'nao-existe' }));
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
  });

  it('o logo para fundo escuro (16/10/2026) segue o mesmo caminho em /api/logo-escuro-do-buffet, sem mexer no de fundo claro', async () => {
    const { repos, armazenamento, app } = servidor();
    expect((await app.request('/api/logo-escuro-do-buffet')).status).toBe(404);
    const claro = await repos.identidade.salvar({ conjunto: 'ocre', logo: PNG });

    const comOsDois = await repos.identidade.salvar({ conjunto: 'ocre', logoEscuro: PNG });
    expect(comOsDois).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'ocre', logo: claro.logo, logoEscuro: { tipo: 'image/png', versao: expect.any(String) as string } });
    expect(JSON.parse(armazenamento.getItem(CHAVE_DO_LOGO_ESCURO_DO_BUFFET)!)).toBe(PNG);
    const resposta = await app.request(`/api/logo-escuro-do-buffet?v=${comOsDois.logoEscuro!.versao}`);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('Content-Type')).toBe('image/png');
    expect(resposta.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(resposta.headers.get('Cache-Control')).toContain('immutable');
    expect(Buffer.from(await resposta.arrayBuffer()).toString('base64')).toBe(PNG.split(',')[1]);

    // as mesmas regras do arquivo
    for (const [arquivo, mensagem] of [
      [dataUrl('image/svg+xml', 200), MENSAGEM_TIPO_DO_LOGO],
      [dataUrl('image/png', TAMANHO_MAXIMO_DO_LOGO + 3000), MENSAGEM_TAMANHO_DO_LOGO],
    ] as const) {
      const erro = await repos.identidade.salvar({ conjunto: 'ocre', logoEscuro: arquivo }).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ErroDeAcesso);
      expect((erro as Error).message).toBe(mensagem);
    }

    // remover só o de fundo escuro: o de fundo claro fica
    expect(await repos.identidade.salvar({ conjunto: 'ocre', logoEscuro: null })).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'ocre', logo: claro.logo });
    expect(armazenamento.getItem(CHAVE_DO_LOGO_ESCURO_DO_BUFFET)).toBeNull();
    expect(JSON.parse(armazenamento.getItem(CHAVE_DO_LOGO_DO_BUFFET)!)).toBe(PNG);
    expect((await app.request('/api/logo-escuro-do-buffet')).status).toBe(404);
  });

  it('a foto de capa (03/11/2026) segue o caminho do logo em /api/capa-do-buffet, com limite de 1 MB; a frase da vitrine fica na identidade', async () => {
    const { repos, armazenamento, app } = servidor();
    expect((await app.request('/api/capa-do-buffet')).status).toBe(404);

    const salva = await repos.identidade.salvar({ conjunto: 'ocre', capa: PNG, fraseDaVitrine: '  Encomendas de Natal  ' });
    expect(salva).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'ocre', capa: { tipo: 'image/png', versao: expect.any(String) as string }, fraseDaVitrine: 'Encomendas de Natal' });
    expect(await repos.identidade.obter()).toEqual(salva);
    expect(JSON.parse(armazenamento.getItem(CHAVE_DA_CAPA_DO_BUFFET)!)).toBe(PNG);
    const resposta = await app.request(`/api/capa-do-buffet?v=${salva.capa!.versao}`);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('Content-Type')).toBe('image/png');
    expect(Buffer.from(await resposta.arrayBuffer()).toString('base64')).toBe(PNG.split(',')[1]);

    // trocar só o conjunto mantém a capa e a frase; capa nova muda a versão
    expect(await repos.identidade.salvar({ conjunto: 'vinho' })).toEqual({ ...salva, conjunto: 'vinho' });
    const trocada = await repos.identidade.salvar({ conjunto: 'vinho', capa: dataUrl('image/webp', 400) });
    expect(trocada.capa!.versao).not.toBe(salva.capa!.versao);

    // as regras do arquivo: o tipo do logo e o limite de 1 MB
    for (const [arquivo, mensagem] of [
      [dataUrl('image/svg+xml', 200), MENSAGEM_TIPO_DA_CAPA],
      [dataUrl('image/png', TAMANHO_MAXIMO_DA_CAPA + 3000), MENSAGEM_TAMANHO_DA_CAPA],
    ] as const) {
      const erro = await repos.identidade.salvar({ conjunto: 'vinho', capa: arquivo }).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ErroDeAcesso);
      expect((erro as Error).message).toBe(mensagem);
    }
    expect(MENSAGEM_TAMANHO_DA_CAPA).toContain('1 MB');
    // uma capa de 600 KB passa (o limite do logo é 500 KB)
    await repos.identidade.salvar({ conjunto: 'vinho', capa: dataUrl('image/png', 600 * 1024) });

    // a frase: no máximo 140 caracteres; vazia tira
    const longa = await repos.identidade.salvar({ conjunto: 'vinho', fraseDaVitrine: 'a'.repeat(MAXIMO_DA_FRASE_DA_VITRINE + 1) }).catch((e: unknown) => e);
    expect(longa).toBeInstanceOf(ErroDeAcesso);
    expect((longa as Error).message).toBe('A frase da vitrine tem no máximo 140 caracteres.');
    expect((await repos.identidade.salvar({ conjunto: 'vinho', fraseDaVitrine: 'a'.repeat(MAXIMO_DA_FRASE_DA_VITRINE) })).fraseDaVitrine).toHaveLength(140);
    expect((await repos.identidade.salvar({ conjunto: 'vinho', fraseDaVitrine: '   ' })).fraseDaVitrine).toBeUndefined();

    // remover a capa apaga o arquivo e deixa a frase
    await repos.identidade.salvar({ conjunto: 'vinho', fraseDaVitrine: 'Natal' });
    const sem = await repos.identidade.salvar({ conjunto: 'vinho', capa: null });
    expect(sem).toEqual({ conjuntoDoSistema: 'ocre', conjunto: 'vinho', fraseDaVitrine: 'Natal' });
    expect(armazenamento.getItem(CHAVE_DA_CAPA_DO_BUFFET)).toBeNull();
    expect((await app.request('/api/capa-do-buffet')).status).toBe(404);
  });

  it('o logo guardado antes desta mudança continua sendo o logo para fundo claro, sem migrar nada', async () => {
    const { repos, armazenamento, app } = servidor();
    const logo = { tipo: 'image/png', versao: 'v-antiga' };
    armazenamento.setItem('encomendas:identidade-visual', JSON.stringify({ conjunto: 'vinho', logo }));
    armazenamento.setItem(CHAVE_DO_LOGO_DO_BUFFET, JSON.stringify(PNG));
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'vinho', logo });
    expect((await app.request('/api/logo-do-buffet?v=v-antiga')).status).toBe(200);
    expect((await app.request('/api/logo-escuro-do-buffet')).status).toBe(404);
  });

  it('o conjunto do sistema (10/11/2026): começa igual ao da vitrine e, depois da primeira gravação, cada parte muda sozinha', async () => {
    const { repos, armazenamento } = servidor();
    // um buffet de antes: só o conjunto da vitrine guardado
    armazenamento.setItem('encomendas:identidade-visual', JSON.stringify({ conjunto: 'vinho' }));
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'vinho' });
    // trocar a vitrine guarda o sistema com o conjunto de antes (o que ele já usava)
    expect(await repos.identidade.salvar({ conjunto: 'roxo' })).toEqual({ conjunto: 'roxo', conjuntoDoSistema: 'vinho' });
    // trocar o sistema não mexe na vitrine
    expect(await repos.identidade.salvar({ conjunto: 'roxo', conjuntoDoSistema: 'azul-petroleo' })).toEqual({ conjunto: 'roxo', conjuntoDoSistema: 'azul-petroleo' });
    expect(await repos.identidade.salvar({ conjunto: 'ocre' })).toEqual({ conjunto: 'ocre', conjuntoDoSistema: 'azul-petroleo' });
    // só conjunto conhecido
    const erro = await repos.identidade.salvar({ conjunto: 'ocre', conjuntoDoSistema: 'rosa-choque' }).catch((e: unknown) => e);
    expect((erro as Error).message).toBe(MENSAGEM_CONJUNTO_DESCONHECIDO);
    // excluir o conjunto próprio que o sistema usa: só o sistema volta ao padrão
    const { conjunto: proprio } = await repos.identidade.salvarConjunto({ nome: 'Meu azul', cor: '#1d4ed8' });
    await repos.identidade.salvar({ conjunto: 'vinho', conjuntoDoSistema: proprio.id });
    expect(await repos.identidade.removerConjunto(proprio.id)).toEqual({ conjunto: 'vinho', conjuntoDoSistema: 'ocre' });
  });

  it('o banner (10/11/2026): estático ou carrossel, até 3 fotos ou vídeos, arquivos em /api/midia; sem banner, a capa de antes vale', async () => {
    const { repos, armazenamento, app } = servidor();
    const MP4 = `data:video/mp4;base64,${Buffer.from('\0\0\0\x18ftypmp42').toString('base64')}${'A'.repeat(400)}`;
    // um buffet de antes, com a foto de capa: ela entra no banner novo pelo id "capa", sem mudar de lugar
    const comCapa = await repos.identidade.salvar({ conjunto: 'ocre', capa: PNG });
    expect(comCapa.banner).toBeUndefined();
    const salvo = await repos.identidade.salvar({ conjunto: 'ocre', banner: { modo: 'carrossel', passagem: 'automatica', midias: [{ id: ID_DA_CAPA }, { conteudo: MP4 }, { conteudo: PNG }] } });
    expect(salvo.banner).toEqual({ modo: 'carrossel', passagem: 'automatica', midias: [{ id: 'capa', tipo: 'image/png' }, { id: expect.any(String) as string, tipo: 'video/mp4' }, { id: expect.any(String) as string, tipo: 'image/png' }] });
    expect(salvo.capa).toEqual(comCapa.capa);
    const video = salvo.banner!.midias[1];
    const resposta = await app.request(`/api/midia/${video.id}`);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('Content-Type')).toBe('video/mp4');
    expect((await app.request(`/api/midia/${video.id}`, { headers: { Range: 'bytes=0-9' } })).status).toBe(206);

    // tirar a capa e uma mídia do banner apaga os arquivos delas; a que fica continua com o mesmo arquivo
    const estatico = await repos.identidade.salvar({ conjunto: 'ocre', banner: { modo: 'estatico', passagem: 'automatica', midias: [{ id: video.id }] } });
    expect(estatico.banner).toEqual({ modo: 'estatico', passagem: 'automatica', midias: [video] });
    expect(estatico.capa).toBeUndefined();
    expect(armazenamento.getItem(CHAVE_DA_CAPA_DO_BUFFET)).toBeNull();
    expect((await app.request(`/api/midia/${salvo.banner!.midias[2].id}`)).status).toBe(404);
    expect((await app.request(`/api/midia/${video.id}`)).status).toBe(200);
    // salvar sem mandar o banner não mexe nele
    expect((await repos.identidade.salvar({ conjunto: 'vinho' })).banner).toEqual(estatico.banner);

    // as regras: até 3, estático com uma, foto até 1 MB, vídeo até 15 MB, só foto ou vídeo, só mídia guardada
    const recusa = async (banner: unknown, mensagem: string) => {
      const erro = await repos.identidade.salvar({ conjunto: 'vinho', banner: banner as never }).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ErroDeAcesso);
      expect((erro as Error).message).toBe(mensagem);
    };
    const carrossel = (midias: unknown[]) => ({ modo: 'carrossel', passagem: 'manual', midias });
    await recusa(carrossel([{ conteudo: PNG }, { conteudo: PNG }, { conteudo: PNG }, { conteudo: PNG }]), MENSAGEM_MAXIMO_DO_BANNER);
    await recusa({ modo: 'estatico', passagem: 'automatica', midias: [{ conteudo: PNG }, { conteudo: PNG }] }, MENSAGEM_ESTATICO_COM_UMA);
    await recusa(carrossel([{ conteudo: dataUrl('image/png', TAMANHO_MAXIMO_DA_FOTO_DO_BANNER + 3000) }]), MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER);
    await recusa(carrossel([{ conteudo: dataUrl('video/mp4', TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER + 3000) }]), MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER);
    await recusa(carrossel([{ conteudo: dataUrl('video/quicktime', 100) }]), MENSAGEM_TIPO_DA_MIDIA_DO_BANNER);
    await recusa(carrossel([{ id: 'nao-existe' }]), MENSAGEM_MIDIA_DO_BANNER_SUMIU);
    await recusa({ modo: 'girando', passagem: 'manual', midias: [] }, MENSAGEM_BANNER_INVALIDO);
    expect((await repos.identidade.obter()).banner).toEqual(estatico.banner);
  });

  it('a identidade guardada com o antigo "grafite" é lida como "Preto e cinza", mantendo o logo', async () => {
    const { repos, armazenamento } = servidor();
    const logo = { tipo: 'image/png', versao: 'v1' };
    armazenamento.setItem('encomendas:identidade-visual', JSON.stringify({ conjunto: 'grafite', logo }));
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'preto-e-cinza', logo });
  });
});

