/**
 * A API sem estado (hospedagem na Vercel, 16/10/2026), montada a partir do ambiente: os dados lidos e gravados a cada
 * pedido nas tabelas do Supabase (`fonte-de-dados.ts`, `banco-de-chaves.ts`), as sessões encerradas e as marcas no banco
 * (`sessoes.ts`), o cache e o limite do frete no banco (`frete.ts`). Nada fica na memória entre um pedido e outro: pode
 * haver várias instâncias ao mesmo tempo, e cada uma pode ser desligada a qualquer hora.
 *
 * É o que roda na Vercel (`server/vercel.ts`) e também no computador com `SUPABASE_TABELAS=1` (`npm run dev`,
 * `npm start`): os dois podem rodar ao mesmo tempo sem atrapalhar um ao outro.
 *
 * Precisa das migrações `20261016120000_api-sem-estado.sql`, `20261016180000_sessoes-das-abas.sql` e
 * `20261027120000_varios-buffets-f0.sql`, `20261027180000_varios-buffets-f1.sql`, `20261028120000_varios-buffets-m2.sql` e
 * `20261028130000_varios-buffets-f4.sql` (vários buffets) aplicadas.
 */
import { createHmac } from 'node:crypto';
import type { Hono } from 'hono';
import { criarApp } from './app';
import { configuracaoDoSupabase, criarClienteDoServidor } from './armazenamento-supabase';
import { autenticacaoIndisponivel, type ServicoDeAutenticacao } from './autenticacao';
import { configuracaoDaAutenticacao, criarAutenticacaoSupabase } from './autenticacao-supabase';
import { criarBancoSupabase } from './banco-de-chaves';
import { criarEnviadorDeEmail, criarEnviadoresResend } from './enviador-de-email';
import { criarCarteiroResend } from './carteiro-de-senha';
import { criarFonteSemEstado } from './fonte-de-dados';
import { medidoresNoBanco } from './frete';
import { criarCofreSupabase, criarRegistroSupabase } from './sessoes';
import { configuracaoDosEnderecos, criarCatalogoSupabase, type ConfiguracaoDosEnderecos } from './buffets';
import { criarAdministradoresSupabase, criarMembrosSupabase } from './membros';
import { criarRegistroDaPlataformaSupabase } from './plataforma';
import { configuracaoDoRegramais, criarConferidorSupabase, criarVinculosSupabase } from './regramais';

/**
 * O segredo dos cookies do Google: o mesmo em todas as instâncias, tirado da chave secreta do Supabase (que só o
 * servidor conhece). Trocar a chave secreta só faz quem estava no meio do "Entrar com Google" começar de novo.
 */
export function segredoDosCookies(chaveSecreta: string): Uint8Array {
  return createHmac('sha256', chaveSecreta).update('encomendas-natal:cookies-do-google').digest();
}

/**
 * O app da API sem estado; sem as chaves do Supabase, `undefined` (quem chama avisa). `enderecos`: só o servidor do
 * computador (`local.ts`) muda (qualquer endereço é principal); na Vercel, nada.
 */
export function criarAppSemEstado(ambiente: NodeJS.ProcessEnv = process.env, enderecos: Pick<ConfiguracaoDosEnderecos, 'qualquerEnderecoEhPrincipal'> = {}): Hono | undefined {
  const supabase = configuracaoDoSupabase(ambiente);
  if (!supabase) return undefined;
  const cliente = criarClienteDoServidor(supabase.url, supabase.chaveSecreta);
  const configuracao = configuracaoDaAutenticacao(ambiente);
  let autenticacao: ServicoDeAutenticacao = autenticacaoIndisponivel;
  if (configuracao) autenticacao = criarAutenticacaoSupabase(configuracao);
  else console.error('Acesso desligado: faltam SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY. Ninguém consegue entrar.');
  const catalogoDosBuffets = criarCatalogoSupabase(cliente);
  // os e-mails do pedido pelo Resend, com o nome de cada buffet; sem a chave, `undefined`
  const enviadores = criarEnviadoresResend(async (id) => (await catalogoDosBuffets.porId?.(id))?.nome, ambiente);
  const bancos = criarBancoSupabase(cliente);
  const fonte = criarFonteSemEstado(bancos, {
    // os avisos do pedido ao cliente (29/10/2026); sem a chave, desligado
    enviador: enviadores ?? criarEnviadorDeEmail(),
    medidorDeDistancia: medidoresNoBanco(cliente),
  });
  // a ponte do Regra+ (17/11/2026): liga sozinha com as três variáveis REGRAMAIS_*; sem elas, desligada
  const configuracaoDaPonte = configuracaoDoRegramais(ambiente);
  return criarApp(fonte, {
    autenticacao,
    registroDeSessoes: criarRegistroSupabase(cliente),
    cofreDeSessoes: criarCofreSupabase(cliente),
    segredoDosCookies: segredoDosCookies(supabase.chaveSecreta),
    // o buffet de cada pedido pelo endereço (vários buffets, F0): `enderecos_dos_buffets` e as variáveis de ambiente
    buffets: { catalogo: catalogoDosBuffets, configuracao: { ...configuracaoDosEnderecos(ambiente), ...enderecos } },
    // as contas de cada buffet (F1): `membros_dos_buffets` e `administradores_da_plataforma`
    membros: criarMembrosSupabase(cliente),
    administradoresDaPlataforma: criarAdministradoresSupabase(cliente),
    // "Outros buffets" (F4): cada entrada, saída, criação e mudança de situação em `acessos_da_plataforma`
    registroDaPlataforma: criarRegistroDaPlataformaSupabase(cliente),
    // os e-mails de senha pelo Resend (29/10/2026); sem `EMAIL_CHAVE_DA_API`, como antes
    carteiro: criarCarteiroResend(ambiente),
    // o e-mail de pedido novo aos administradores (04/11/2026); sem a chave, nada sai
    enviadorDoAdm: enviadores,
    // Excluídos (05/11/2026): os arquivos de um buffet apagado de vez e o segredo do cron diário da Vercel
    bancos,
    segredoDoCron: ambiente.CRON_SECRET,
    // a vitrine do Regra 3 só para os administradores (05/11/2026): ligada aqui, na Vercel e no servidor do computador
    // com as chaves do Supabase (`server/local.ts`)
    vitrineDoRegra3SoParaAdministradores: true,
    // a loja Regra 3 (a Loja de Testes) só para a administradora da plataforma (11/11/2026)
    regra3SoDaPlataforma: true,
    regramais: configuracaoDaPonte
      ? { conferidor: criarConferidorSupabase(configuracaoDaPonte), vinculos: criarVinculosSupabase(cliente), origens: configuracaoDaPonte.origens }
      : undefined,
  });
}
