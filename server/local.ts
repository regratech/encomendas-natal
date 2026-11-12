/**
 * O app da API do projeto (uma só instância por processo: `npm run dev` e `npm start`).
 *
 * Onde ficam os dados: com `SUPABASE_URL` e `SUPABASE_SECRET_KEY` (no ambiente ou no arquivo `.env`, que fica fora do
 * git), no Supabase (`armazenamento-supabase.ts`, a tabela `documentos`); com `SUPABASE_TABELAS=1` também, nas tabelas
 * de cada coleção, pela API SEM ESTADO (`sem-estado.ts`, a mesma da Vercel: lê e grava a cada pedido, sem carregar tudo
 * na memória, e pode rodar junto com a da Vercel); sem elas, nos arquivos da pasta `dados/`, como sempre.
 * Os insumos da planilha entram ao ligar só nos arquivos de `dados/` (e na fase A); nas tabelas, pelo comando
 * `npm run semear` (quando a planilha ou os preços mudarem), e não a cada vez que o servidor liga.
 * Quem entra: o Supabase Auth (fase B1), que precisa também de `SUPABASE_PUBLISHABLE_KEY` (`autenticacaoDoAmbiente`).
 * O frete pela distância: o Google Maps (`GOOGLE_MAPS_CHAVE_DA_API`) ou o OpenRouteService (`ORS_API_KEY`), em `medidorDoAmbiente` (`frete.ts`); sem chave, "A Combinar".
 */
import { join } from 'node:path';
import { Hono, type Context } from 'hono';
import { criarApp } from './app';
import { criarArmazenamento, type ArmazenamentoDoServidor } from './armazenamento';
import { abrirArmazenamentoSupabase, configuracaoDoSupabase, lerArquivoDeAmbiente, criarClienteDoServidor, criarPersistenciaSupabase, type ArmazenamentoSupabase } from './armazenamento-supabase';
import { resumoDoResultado, semearInsumos } from './semear-insumos';
import { autenticacaoIndisponivel, type ServicoDeAutenticacao } from './autenticacao';
import { configuracaoDaAutenticacao, criarAutenticacaoSupabase } from './autenticacao-supabase';
import { medidorDoAmbiente } from './frete';
import { criarAppSemEstado } from './sem-estado';
import { configuracaoDosEnderecos } from './buffets';

/**
 * Vários buffets: no computador qualquer endereço é principal (localhost, o endereço de rede do computador para o
 * celular no mesmo Wi-Fi): a raiz é a página de entrar geral e cada buffet, o Regra 3 também, abre com o nome depois da
 * barra (04/11/2026). Só aqui: na Vercel o endereço desconhecido é 404.
 */
const buffetsDoComputador = () => ({ configuracao: { ...configuracaoDosEnderecos(), qualquerEnderecoEhPrincipal: true } });

let app: Hono | undefined;

/**
 * Ao ligar: os insumos da planilha da dona e os preços de base (`dados-origem/`) entram no cadastro. Pode repetir a cada
 * vez que liga: não duplica nem troca preço da dona. As gravações do repositório local são feitas na hora (antes de a
 * promessa voltar), então terminam antes do primeiro pedido das telas.
 */
function semear(armazenamento: ArmazenamentoDoServidor, raiz: string) {
  return semearInsumos(armazenamento, join(raiz, 'dados-origem'))
    .then((resultado) => console.log(resumoDoResultado(resultado)))
    .catch((erro: unknown) => console.error('Não foi possível registrar os insumos da planilha.', erro));
}

/** Ao desligar (Ctrl+C), espera as últimas mudanças chegarem ao Supabase. */
function esvaziarAoDesligar(armazenamento: Pick<ArmazenamentoSupabase, 'esvaziar' | 'pendentes'>) {
  let desligando = false;
  const desligar = () => {
    if (desligando) return;
    desligando = true;
    console.log('Gravando as últimas mudanças no Supabase antes de desligar.');
    void armazenamento.esvaziar(20_000).then((tudo) => {
      if (!tudo) console.error(`Ficaram ${armazenamento.pendentes()} mudança(s) sem gravar no Supabase.`);
      process.exit(0);
    });
  };
  process.once('SIGINT', desligar);
  process.once('SIGTERM', desligar);
}

/**
 * Quem confere o acesso: o Supabase Auth, com SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY. Sem elas,
 * ninguém entra (não existe acesso de reserva) e o console avisa.
 */
function autenticacaoDoAmbiente(): ServicoDeAutenticacao {
  const config = configuracaoDaAutenticacao();
  if (config) return criarAutenticacaoSupabase(config);
  console.error('Acesso desligado: faltam SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY. Ninguém consegue entrar.');
  return autenticacaoIndisponivel;
}

export function criarAppLocal(raiz: string): Hono {
  if (app) return app;
  lerArquivoDeAmbiente(raiz);
  const supabase = configuracaoDoSupabase();
  // o cache do frete fica num arquivo à parte (não é uma chave do sistema: gravar nele não faz as telas relerem)
  const medidorDeDistancia = medidorDoAmbiente(join(raiz, 'dados', 'frete.cache'));
  if (!supabase) {
    const armazenamento = criarArmazenamento(join(raiz, 'dados'));
    // a biblioteca dos modelos (12/11/2026) numa pasta à parte; a planilha dos insumos vai para ela (decisão 6.7 da dona)
    const biblioteca = criarArmazenamento(join(raiz, 'dados', 'biblioteca'));
    void semear(biblioteca, raiz);
    app = criarApp(armazenamento, { autenticacao: autenticacaoDoAmbiente(), medidorDeDistancia, buffets: buffetsDoComputador(), biblioteca });
    return app;
  }
  if (process.env.SUPABASE_TABELAS?.trim() === '1') {
    console.log('Dados no Supabase, nas tabelas de cada coleção (API sem estado).');
    app = criarAppSemEstado(process.env, { qualquerEnderecoEhPrincipal: true })!;
    return app;
  }
  const cliente = criarClienteDoServidor(supabase.url, supabase.chaveSecreta);
  console.log('Dados no Supabase.');
  const pronto = abrirArmazenamentoSupabase(criarPersistenciaSupabase(cliente)).then(async (armazenamento) => {
    esvaziarAoDesligar(armazenamento);
    await semear(armazenamento, raiz);
    return criarApp(armazenamento, { autenticacao: autenticacaoDoAmbiente(), medidorDeDistancia, buffets: buffetsDoComputador() });
  });
  pronto.catch((erro: unknown) => console.error('Não foi possível abrir os dados no Supabase.', erro instanceof Error ? erro.message : erro));
  // Enquanto os dados carregam, os pedidos da API esperam; se não carregarem, cada pedido volta com o erro.
  const casca = new Hono();
  const repassar = async (c: Context) => {
    try {
      return await (await pronto).fetch(c.req.raw);
    } catch {
      return c.json({ erro: 'Não foi possível abrir os dados do sistema.' }, 503);
    }
  };
  casca.all('/api/*', repassar);
  // a loja com barra (03/11/2026): o pedido segue inteiro; o app de dentro tira o prefixo e acha o buffet pelo nome
  casca.all('/:loja/api/*', repassar);
  app = casca;
  return app;
}
