import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { RotasDoApp } from '@/app';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDaIdentidade } from '@/componentes/identidade-visual';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarAcessoRemoto, criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';
import { criarApp } from '../../server/app';
import { criarBancosNaMemoria } from '../../server/banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from '../../server/buffets';
import { garantirUsuario } from '../../server/contas-de-acesso';
import { criarFonteSemEstado } from '../../server/fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from '../../server/membros';
import { criarRegistroDaPlataformaNaMemoria } from '../../server/plataforma';
import { criarAutenticacaoFalsa } from '../../testes/autenticacao-falsa';
import { navegadorComCaminhos } from '../../testes/navegador';

/**
 * O cliente que cria a conta no meio da compra (correção de 14/11/2026): sacola → "Continuar pedido" → a janela de
 * entrar → "Criar conta" → de volta → "Continuar pedido" segue direto para o Finalizar, com os dados da conta (a conta
 * nova nunca é pedida de novo). Pelo servidor de verdade, com os cookies respeitando o caminho, na loja com barra e no
 * subdomínio, e também na aba em que a administradora da plataforma entrou na loja pela Administração geral (a causa
 * do pedido de novo: ali o servidor só via a entrada dela e esquecia a conta de cliente desta aba).
 */

const abrirEm = (caminho: string) => window.history.replaceState(null, '', caminho);
afterEach(() => {
  abrirEm('/');
  sessionStorage.clear();
});

const FULANO = '00000000-0000-4000-8000-0000000000f1';
const DONA = { email: 'dona@regra3.com', senha: 'senha-dona1' };
const VAGA = 'abaDaDona01';

async function montar(prefixo: '' | '/fulano', opcoes: { dona?: boolean } = {}) {
  const bancos = criarBancosNaMemoria();
  for (const id of [REGRA_3, FULANO]) {
    bancos.armazenamentoDe(id).setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
    bancos.armazenamentoDe(id).setItem('encomendas:descricoes-semeadas', 'true');
    bancos.armazenamentoDe(id).setItem('encomendas:configuracao', JSON.stringify({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' }));
  }
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined });
  const falsa = criarAutenticacaoFalsa();
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    segredoDosCookies: new Uint8Array(32).fill(7),
    buffets: {
      catalogo: criarCatalogoNaMemoria([
        { id: REGRA_3, subdominio: 'regra3' },
        { id: FULANO, subdominio: 'fulano' },
      ]),
      configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production', DOMINIO_PRINCIPAL: 'exemplo.test' }),
    },
  });
  // o endereço principal com a barra da loja, ou o subdomínio da loja (sem barra)
  const host = prefixo ? 'http://menu.festasalva.com.br' : 'http://fulano.exemplo.test';
  const n = navegadorComCaminhos({ request: (e: string, o?: RequestInit) => app.request(`${host}${e}`, o) });
  if (opcoes.dona) {
    // a dona entra no ADM do Regra 3 e, pela Administração geral, na loja (nesta aba)
    const dona = await garantirUsuario(falsa.servico, { email: DONA.email, papel: 'adm', ativo: true, nome: 'Dona' }, { senha: DONA.senha, buffet: { id: REGRA_3, membros } });
    administradores.incluir(dona.usuario.id);
    sessionStorage.setItem('encomendas:aba', VAGA);
    const postar = (e: string, d: unknown) =>
      n.buscar(e, { method: 'POST', headers: { 'Content-Type': 'application/json', [CABECALHO_DA_ABA]: VAGA, [CABECALHO_DA_AREA]: 'adm' }, body: JSON.stringify(d) });
    expect((await postar('/regra3/api/sessao/adm', DONA)).status).toBe(200);
    expect((await postar(`/regra3/api/plataforma/buffets/${FULANO}/entrar`, {})).status).toBe(200);
  }
  const base = `${prefixo}/api`;
  const produto = PRODUTOS_DA_PLANILHA.find((p) => p.ativo !== false)!;
  localStorage.setItem(`encomendas:sacola${prefixo ? `@${prefixo.slice(1)}` : ''}`, JSON.stringify([{ produtoId: produto.id, modo: 'unidades', quantidade: 2 }]));
  abrirEm(`${prefixo}/sacola`);
  const telas = () => (
    <StrictMode>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ProvedorDeDados repositorios={criarRepositoriosRemotos(base, n.buscar)} acesso={criarAcessoRemoto(base, n.buscar)}>
          <ProvedorDeSessao>
            <ProvedorDaIdentidade>
              <BrowserRouter basename={prefixoDaLoja(window.location.pathname)}>
                <RotasDoApp />
              </BrowserRouter>
            </ProvedorDaIdentidade>
          </ProvedorDeSessao>
        </ProvedorDeDados>
      </QueryClientProvider>
    </StrictMode>
  );
  let montada = render(telas());
  /** Recarregar a página: o app inteiro de novo, no endereço de agora, com os mesmos cookies. */
  const recarregar = () => {
    montada.unmount();
    montada = render(telas());
  };
  return { recarregar };
}

/** Cria a conta pela janela de entrar da sacola e chega ao Finalizar com os dados dela. */
async function criarAContaEIrAoFinalizar(prefixo: string) {
  const usuario = userEvent.setup();
  await usuario.click(await screen.findByRole('button', { name: 'Continuar pedido' }, { timeout: 5000 }));
  const janela = await screen.findByRole('dialog');
  await usuario.click(within(janela).getByRole('link', { name: 'Criar conta' }));
  await waitFor(() => expect(window.location.pathname).toBe(`${prefixo}/criar-conta`));
  await usuario.type(await screen.findByLabelText('Nome'), 'Maria');
  await usuario.type(screen.getByLabelText('Sobrenome'), 'Souza');
  await usuario.type(screen.getByLabelText('E-mail'), 'maria@exemplo.com');
  await usuario.type(screen.getByLabelText('Senha'), 'segredo123');
  await usuario.click(screen.getByRole('button', { name: /criar minha conta/i }));
  // a conta nova volta para a compra e segue sem pedir a conta de novo
  await waitFor(() => expect(window.location.pathname).toMatch(new RegExp(`^${prefixo}/(sacola|finalizar)$`)), { timeout: 5000 });
  if (window.location.pathname.endsWith('/sacola')) await usuario.click(await screen.findByRole('button', { name: 'Continuar pedido' }));
  await waitFor(() => expect(window.location.pathname).toBe(`${prefixo}/finalizar`), { timeout: 5000 });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(await screen.findByDisplayValue('maria@exemplo.com', undefined, { timeout: 5000 })).toBeInTheDocument();
  return usuario;
}

describe.each([
  ['na loja com barra (/fulano)', '/fulano' as const],
  ['no subdomínio da loja', '' as const],
])('criar a conta no meio da compra, %s', (_nome, prefixo) => {
  it('depois de criar a conta, "Continuar pedido" vai direto para o Finalizar e fecha a encomenda', async () => {
    const { recarregar } = await montar(prefixo);
    const usuario = await criarAContaEIrAoFinalizar(prefixo);
    // continua dentro depois de um instante (nenhuma pergunta ao servidor tira a conta nova)
    await new Promise((r) => setTimeout(r, 300));
    expect(window.location.pathname).toBe(`${prefixo}/finalizar`);
    expect(screen.queryByLabelText('Senha')).toBeNull();
    await usuario.type(screen.getByLabelText('WhatsApp'), '11987654321');
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await usuario.type(await screen.findByLabelText('CEP'), '01234567');
    await usuario.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await usuario.type(screen.getByLabelText('Número'), '120');
    await usuario.type(screen.getByLabelText('Bairro'), 'Centro');
    await usuario.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await usuario.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await usuario.click(await screen.findByRole('radio', { name: /Outras formas de pagamento/ }));
    await usuario.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    // recarregada, a página continua com a conta (o servidor lembra quem entrou)
    recarregar();
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida' }, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe('a administradora da plataforma dentro da loja (Administração geral › Lojas › vitrine)', () => {
  it('cria a conta de cliente na vitrine e o Finalizar não pede a conta de novo, nem depois de recarregar', async () => {
    const { recarregar } = await montar('/fulano', { dona: true });
    await criarAContaEIrAoFinalizar('/fulano');
    recarregar();
    expect(await screen.findByDisplayValue('maria@exemplo.com', undefined, { timeout: 5000 })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 300));
    expect(window.location.pathname).toBe('/fulano/finalizar');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
