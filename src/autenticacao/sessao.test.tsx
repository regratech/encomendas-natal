import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { ProvedorDeSessao, useSessaoAdm, useSessaoCliente } from './sessao';

function Tela() {
  const { conta, carregando, criarConta, sair } = useSessaoCliente();
  if (carregando) return <p>carregando</p>;
  return (
    <div>
      <p>{conta ? `Olá, ${conta.nome}` : 'visitante'}</p>
      <button onClick={() => void criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })}>criar</button>
      <button onClick={sair}>sair</button>
    </div>
  );
}
const App = () => (
  <ProvedorDeDados repositorios={criarRepositoriosLocais(localStorage)}>
    <ProvedorDeSessao>
      <Tela />
    </ProvedorDeSessao>
  </ProvedorDeDados>
);

describe('sessão do cliente', () => {
  it('cria a conta, continua depois de recarregar e some ao sair', async () => {
    const u = userEvent.setup();
    const primeira = render(<App />);
    expect(await screen.findByText('visitante')).toBeInTheDocument();
    await u.click(screen.getByText('criar'));
    expect(await screen.findByText('Olá, Ana')).toBeInTheDocument();
    primeira.unmount();
    render(<App />);
    expect(await screen.findByText('Olá, Ana')).toBeInTheDocument();
    await u.click(screen.getByText('sair'));
    expect(await screen.findByText('visitante')).toBeInTheDocument();
    expect(localStorage.getItem('encomendas:sessao-cliente')).toBeNull();
  });
});

describe('sessão do ADM', () => {
  const envolver = ({ children }: { children: ReactNode }) => (
    <ProvedorDeDados repositorios={criarRepositoriosLocais(localStorage)}>
      <ProvedorDeSessao>{children}</ProvedorDeSessao>
    </ProvedorDeDados>
  );
  it('entra só com o acesso certo e sai', async () => {
    const { result } = renderHook(() => useSessaoAdm(), { wrapper: envolver });
    let ok = true;
    await act(async () => { ok = await result.current.entrar(ACESSO_ADM.email, 'errada'); });
    expect(ok).toBe(false);
    expect(result.current.logado).toBe(false);
    await act(async () => { ok = await result.current.entrar(ACESSO_ADM.email, ACESSO_ADM.senha); });
    expect(ok).toBe(true);
    expect(result.current.logado).toBe(true);
    expect(localStorage.getItem('encomendas:sessao-adm')).toBe('1');
    await act(async () => {
      await result.current.sair();
    });
    expect(result.current.logado).toBe(false);
  });
});
