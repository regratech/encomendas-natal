/**
 * Teste com o Supabase Auth de verdade (fase B1). Só roda com `SUPABASE_TESTE=1` e as chaves do `.env.supabase`:
 *
 *   SUPABASE_TESTE=1 npx vitest run server/autenticacao.integracao.test.ts
 *
 * Usa só usuários de teste descartáveis (`teste-claude-<sorteio>@example.com`, apagados no fim) e os dados na MEMÓRIA
 * (`criarArmazenamento()` sem pasta): nunca lê nem grava a tabela `documentos` nem o bucket `arquivos`. Nenhum e-mail
 * sai: os usuários são criados já confirmados e o link de senha é gerado pelo servidor (`generateLink`), sem envio.
 */
import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { MENSAGEM_CONTA_DESATIVADA } from '@/dominio/usuarios';
import { navegador } from '../testes/navegador';
import { criarApp, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarArmazenamento } from './armazenamento';
import { lerArquivoDeAmbiente } from './armazenamento-supabase';
import { configuracaoDaAutenticacao, criarAutenticacaoSupabase } from './autenticacao-supabase';

const ligado = process.env.SUPABASE_TESTE === '1';
if (ligado) lerArquivoDeAmbiente(fileURLToPath(new URL('../', import.meta.url)), '.env.supabase');
const config = ligado ? configuracaoDaAutenticacao() : undefined;

describe.skipIf(!ligado)('Supabase Auth de verdade', () => {
  const sorteio = globalThis.crypto.randomUUID().slice(0, 8);
  const email = (quem: string) => `teste-claude-${sorteio}-${quem}@example.com`;
  const admin = () => createClient(config!.url, config!.chaveSecreta, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;

  afterAll(async () => {
    if (!config) return;
    const { data } = await admin().listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) if (u.email?.startsWith(`teste-claude-${sorteio}-`)) await admin().deleteUser(u.id);
    const sobra = (await admin().listUsers({ page: 1, perPage: 1000 })).data?.users.filter((u) => u.email?.startsWith(`teste-claude-${sorteio}-`)) ?? [];
    expect(sobra).toEqual([]);
  });

  it('cliente cria a conta, entra, só vê o que é dela, sai; a equipe desativada fica bloqueada; o link cria a senha', async () => {
    expect(config, 'Faltam SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY no .env.supabase.').toBeDefined();
    const autenticacao = criarAutenticacaoSupabase(config!);
    const app = criarApp(criarArmazenamento(), { autenticacao });

    // a cliente: conta nova pela tela de sempre (usuário confirmado, papel e cadastro em app_metadata)
    const ana = navegador(app);
    const criada = await ana.criarConta({ nome: 'Ana', sobrenome: 'Teste', email: email('cliente'), senha: 'senha-de-teste-1' });
    expect(criada.status).toBe(200);
    const { cliente } = (await criada.json()) as { cliente: { id: string } };
    const usuario = (await autenticacao.admin.listar()).find((u) => u.email === email('cliente'));
    expect(usuario?.appMetadata).toMatchObject({ papel: 'cliente', conta_id: cliente.id });
    expect((await ana.chamar('pedidos', 'daConta', 'outra')).status).toBe(200);
    expect(await (await ana.chamar('pedidos', 'listar')).json()).toEqual({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true });
    // um token inventado não passa pelo getClaims
    const falso = navegador(app);
    falso.cookies.set('encomendas_sessao_cliente', Buffer.from(JSON.stringify(['eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ4In0.x', 'y'])).toString('base64url'));
    expect((await falso.chamar('pedidos', 'daConta', 'x')).status).toBe(401);
    // sair: o token copiado antes deixa de valer
    const copia = navegador(app);
    for (const [nome, valor] of ana.cookies) copia.cookies.set(nome, valor);
    await ana.sair('cliente');
    expect((await copia.chamar('pedidos', 'daConta', 'x')).status).toBe(401);
    expect((await ana.entrarComoCliente(email('cliente'), 'senha-de-teste-1')).status).toBe(200);

    // o administrador de teste (papel adm só pelo servidor) cadastra e desativa uma conta da cozinha
    await autenticacao.admin.criar({ email: email('adm'), senha: 'senha-de-teste-2', appMetadata: { papel: 'adm' } });
    const adm = navegador(app);
    expect((await adm.postar('/api/sessao/adm', { email: email('adm'), senha: 'senha-de-teste-2' })).status).toBe(200);
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    const rita = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: email('cozinha'), perfil: 'cozinha', senha: 'senha-de-teste-3' });
    const cozinha = navegador(app);
    expect((await cozinha.entrarDaEquipe(email('cozinha'), 'senha-de-teste-3')).status).toBe(200);
    expect((await cozinha.chamar('tarefas', 'comandas')).status).toBe(200);
    await repos.usuarios.salvar({ ...rita, ativo: false });
    expect((await cozinha.chamar('tarefas', 'comandas')).status).toBe(401);
    expect(((await (await cozinha.entrarDaEquipe(email('cozinha'), 'senha-de-teste-3')).json()) as { erro: string }).erro).toBe(MENSAGEM_CONTA_DESATIVADA);
    await repos.usuarios.salvar({ ...rita, ativo: true });

    // o link de senha (gerado sem e-mail) cria a senha pela página Criar Senha e já entra na área certa
    const { data: link, error } = await admin().generateLink({ type: 'recovery', email: email('cozinha') });
    expect(error).toBeNull();
    const pagina = navegador(app);
    const criou = await pagina.postar('/api/sessao/criar-senha', { tokenHash: link!.properties!.hashed_token, tipo: 'recovery', senha: 'senha-nova-de-teste' });
    expect(await criou.json()).toEqual({ papel: 'cozinha' });
    expect((await pagina.chamar('tarefas', 'comandas')).status).toBe(200);
    expect((await navegador(app).entrarDaEquipe(email('cozinha'), 'senha-nova-de-teste')).status).toBe(200);
  });

  it('rodada 5: a página única leva cada papel à própria tela; a senha redefinida da cozinha e do entregador vale na hora; o Google responde se está ligado', async () => {
    const autenticacao = criarAutenticacaoSupabase(config!);
    const app = criarApp(criarArmazenamento(), { autenticacao });
    await autenticacao.admin.criar({ email: email('adm5'), senha: 'senha-de-teste-5', appMetadata: { papel: 'adm' } });
    const adm = navegador(app);
    const entrou = await adm.postar('/api/sessao/entrar', { email: email('adm5'), senha: 'senha-de-teste-5' });
    expect(await entrou.json()).toMatchObject({ papel: 'adm', destino: '/adm/pedidos' });
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    const rita = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: email('cozinha5'), perfil: 'cozinha', senha: 'senha-de-teste-6' });
    const ze = await repos.entregadores.salvar({ nome: 'Zé', telefones: ['(11) 91111-1111'], vinculo: 'buffet', login: email('entregador5'), senha: 'senha-de-teste-7' });
    const entrar = async (quem: string, senha: string, voltar?: string) => {
      const r = await navegador(app).postar('/api/sessao/entrar', { email: email(quem), senha, ...(voltar && { voltar }) });
      return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
    };
    expect((await entrar('cozinha5', 'senha-de-teste-6', '/entregador')).corpo).toMatchObject({ papel: 'cozinha', destino: '/cozinha' });
    expect((await entrar('entregador5', 'senha-de-teste-7')).corpo).toMatchObject({ papel: 'entregador', destino: '/entregador' });

    // a senha nova, gravada no Supabase pela API de administrador, vale logo em seguida (relógio do Supabase)
    await repos.usuarios.salvar({ ...rita, senha: 'senha-nova-cozinha' });
    await repos.entregadores.salvar({ ...ze, senha: 'senha-nova-entrega' });
    expect((await entrar('cozinha5', 'senha-de-teste-6')).status).toBe(400);
    expect((await entrar('entregador5', 'senha-de-teste-7')).status).toBe(400);
    expect((await entrar('cozinha5', 'senha-nova-cozinha')).corpo).toMatchObject({ papel: 'cozinha' });
    expect((await entrar('entregador5', 'senha-nova-entrega')).corpo).toMatchObject({ papel: 'entregador' });

    // o servidor pergunta ao Supabase se o Google está ligado (só leitura)
    const google = (await (await navegador(app).buscar('/api/sessao/google')).json()) as { disponivel: unknown };
    expect(typeof google.disponivel).toBe('boolean');
  });
});
