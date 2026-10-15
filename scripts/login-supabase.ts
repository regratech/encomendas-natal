/**
 * `npm run login:supabase`: a troca do acesso para o Supabase Auth (fase B1). Lê as contas de sempre (clientes em
 * `encomendas:contas`, equipe em `encomendas:equipe`) e cria no Supabase Auth um usuário para cada uma, com o papel e o
 * cadastro em `app_metadata`; a dona (o e-mail de `EMAIL_DO_ADM`) vira o usuário com o papel `adm`. Pode repetir: quem
 * já existe (pelo cadastro ou pelo e-mail) é atualizado, nunca duplicado. As senhas antigas não passam (o resumo SHA-256
 * não vira senha do Supabase): cada pessoa cria a sua pelo link.
 *
 *   npm run login:supabase -- --ensaio     só mostra o que faria (lê e não grava nada, em lugar nenhum)
 *   npm run login:supabase -- --criar      cria e atualiza os usuários, sem mandar e-mail
 *   npm run login:supabase -- --enviar     cria e atualiza os usuários E manda o link para criar a senha SÓ para a
 *                                          equipe (adm, entregador e cozinha) ativa que ainda não entrou; os clientes
 *                                          não recebem nada (criam a senha em Esqueci Minha Senha, ao entrar)
 *
 *   --dados <pasta>     lê as contas dos arquivos de uma pasta `dados/` em vez da tabela `documentos` do Supabase
 *   --endereco <url>    o endereço do sistema no link do e-mail (padrão: http://192.168.0.143:4330, o da rede)
 *
 * As contas são LIDAS da tabela `documentos` (a mesma que o servidor do dia a dia usa): o script só lê, nunca grava lá.
 * As chaves vêm do `.env` (ou do `.env.supabase`): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAVE_DA_EQUIPE } from '@/dados/repositorios-entregas';
import type { Conta } from '@/dados/repositorios';
import type { ContaGuardada } from '@/dominio/usuarios';
import { criarClienteDoServidor, lerArquivoDeAmbiente, TABELA } from '../server/armazenamento-supabase';
import { ErroDeAutenticacao } from '../server/autenticacao';
import { configuracaoDaAutenticacao, criarAutenticacaoSupabase } from '../server/autenticacao-supabase';
import { EMAIL_DO_ADM, emailMascarado, garantirUsuario, planejarTroca, type ItemDoPlano } from '../server/contas-de-acesso';

const CHAVE_DAS_CONTAS = 'encomendas:contas';
const raiz = fileURLToPath(new URL('../', import.meta.url));
const argumento = (nome: string) => {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const modo = process.argv.includes('--enviar') ? 'enviar' : process.argv.includes('--criar') ? 'criar' : process.argv.includes('--ensaio') ? 'ensaio' : undefined;
if (!modo) {
  console.error('Escolha --ensaio, --criar ou --enviar.');
  process.exit(1);
}
const endereco = (argumento('--endereco') ?? 'http://192.168.0.143:4330').replace(/\/+$/, '');

lerArquivoDeAmbiente(raiz);
lerArquivoDeAmbiente(raiz, '.env.supabase');
const config = configuracaoDaAutenticacao();
if (!config) {
  console.error('Faltam SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY (no ambiente, no .env ou no .env.supabase).');
  process.exit(1);
}

/** As contas de sempre: da pasta `dados/` ou da tabela `documentos` (só leitura). */
async function lerContas(): Promise<{ contas: Conta[]; equipe: ContaGuardada[]; origem: string }> {
  const pasta = argumento('--dados');
  if (pasta) {
    const caminho = resolve(raiz, pasta);
    // o mesmo nome de arquivo do armazenamento do servidor (`armazenamento.ts`)
    const ler = <T>(chave: string): T[] => {
      const arquivo = join(caminho, `${encodeURIComponent(chave)}.json`);
      return existsSync(arquivo) ? (JSON.parse(readFileSync(arquivo, 'utf8')) as T[]) : [];
    };
    return { contas: ler<Conta>(CHAVE_DAS_CONTAS), equipe: ler<ContaGuardada>(CHAVE_DA_EQUIPE), origem: `pasta ${caminho}` };
  }
  const { data, error } = await criarClienteDoServidor(config!.url, config!.chaveSecreta).from(TABELA).select('chave, valor').in('chave', [CHAVE_DAS_CONTAS, CHAVE_DA_EQUIPE]);
  if (error) throw new Error(`Leitura das contas: ${error.message}`);
  const valor = <T>(chave: string) => ((data ?? []).find((l: { chave: string }) => l.chave === chave)?.valor ?? []) as T[];
  return { contas: valor<Conta>(CHAVE_DAS_CONTAS), equipe: valor<ContaGuardada>(CHAVE_DA_EQUIPE), origem: `tabela ${TABELA} do Supabase (só leitura)` };
}

const NOME_DO_PAPEL = { adm: 'Administrador', entregador: 'Entregador', cozinha: 'Cozinha', cliente: 'Cliente' } as const;
const linha = (i: ItemDoPlano) => `  ${emailMascarado(i.conta.email).padEnd(32)} ${NOME_DO_PAPEL[i.conta.papel].padEnd(14)} ${i.acao}${i.conta.ativo ? '' : ' (desativada: fica bloqueada)'}`;

const auth = criarAutenticacaoSupabase(config);
const { contas, equipe, origem } = await lerContas();
console.log(`Projeto: ${new URL(config.url).host}`);
console.log(`Contas lidas da ${origem}: ${contas.length} cliente(s), ${equipe.length} da equipe, mais a conta do administrador.`);
const usuarios = await auth.admin.listar();
console.log(`Usuários que já existem no Supabase Auth: ${usuarios.length}.`);
const plano = planejarTroca({ contas, equipe, emailDoAdm: EMAIL_DO_ADM }, usuarios);

const conta = (acao: string) => plano.itens.filter((i) => i.acao === acao).length;
console.log('');
console.log(`Criar: ${conta('criar')}   Atualizar: ${conta('atualizar')}   Já iguais: ${conta('igual')}`);
console.log('');
console.log('Equipe:');
for (const i of plano.itens.filter((x) => x.conta.papel !== 'cliente')) console.log(linha(i));
console.log(`Clientes: ${plano.itens.filter((x) => x.conta.papel === 'cliente').length} (não recebem link; criam a senha em Esqueci Minha Senha).`);
if (plano.foraDaTroca.length) {
  console.log('');
  console.log('Ficam de fora (não entram até serem corrigidas):');
  for (const f of plano.foraDaTroca) console.log(`  ${f.login.includes('@') ? emailMascarado(f.login) : f.login} (${NOME_DO_PAPEL[f.papel]}): ${f.motivo}`);
}
const comLink = plano.itens.filter((i) => i.recebeLink);
console.log('');
console.log(`Receberiam o link para criar a senha (${comLink.length}), apontando para ${endereco}/criar-senha:`);
for (const i of comLink) console.log(`  ${emailMascarado(i.conta.email)} (${NOME_DO_PAPEL[i.conta.papel]})`);

/** Cria e atualiza os usuários e, com `--enviar`, manda os links. Devolve quantas falhas houve. */
async function aplicar(): Promise<number> {
  let falhas = 0;
  console.log('');
  for (const item of plano.itens.filter((i) => i.acao !== 'igual')) {
    try {
      const { usuario } = await garantirUsuario(auth, item.conta, { usuarios });
      const posicao = usuarios.findIndex((u) => u.id === usuario.id);
      if (posicao >= 0) usuarios[posicao] = usuario;
      else usuarios.push(usuario);
      console.log(`  ${item.acao === 'criar' ? 'Criado' : 'Atualizado'}: ${emailMascarado(item.conta.email)}`);
    } catch (erro) {
      falhas++;
      console.error(`  Falhou: ${emailMascarado(item.conta.email)}: ${erro instanceof Error ? erro.message : erro}`);
    }
  }
  if (modo !== 'enviar') return falhas;
  console.log('');
  for (const [indice, item] of comLink.entries()) {
    try {
      await auth.enviarLinkDeSenha(item.conta.email, `${endereco}/criar-senha`);
      console.log(`  Link enviado: ${emailMascarado(item.conta.email)}`);
    } catch (erro) {
      falhas++;
      const motivo = erro instanceof ErroDeAutenticacao ? erro.motivo : 'outro';
      console.error(`  Link NÃO enviado: ${emailMascarado(item.conta.email)}: ${erro instanceof Error ? erro.message : erro}`);
      if (motivo === 'nao-autorizado') console.error('  O serviço de e-mail padrão do Supabase só entrega para os membros da organização do projeto.');
      if (motivo === 'limite') {
        const faltam = comLink.slice(indice + 1).map((i) => emailMascarado(i.conta.email));
        console.error(`  Limite de e-mails por hora do Supabase atingido. Rode --enviar de novo mais tarde (quem já entrou não recebe de novo).${faltam.length ? ` Faltam: ${faltam.join(', ')}.` : ''}`);
        return falhas + faltam.length;
      }
    }
  }
  return falhas;
}

console.log('');
if (modo === 'ensaio') {
  console.log('Ensaio: nada foi criado, mudado ou enviado.');
} else {
  const falhas = await aplicar();
  console.log('');
  console.log(falhas ? `Terminou com ${falhas} falha(s).` : 'Pronto.');
  // sem process.exit: no Windows, sair com conexões ainda fechando derruba o Node (libuv)
  process.exitCode = falhas ? 1 : 0;
}
