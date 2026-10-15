import { LogOut } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSessaoDaEquipe } from '@/autenticacao/sessao';
import { CartaoDeAcesso } from '@/cliente/area-de-acesso';
import { Campo } from '@/componentes/campo';
import { Logo } from '@/componentes/logo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { ErroDeAcesso } from '@/dominio/erros';
import { podeAcessar } from '@/dominio/permissoes';
import { QuadroDeComandas } from './comandas';

/** O acesso da cozinha: e-mail ou usuário e a senha da conta da Cozinha (Configurações › Acessos da Equipe). */
function EntrarDaCozinha() {
  const { entrar } = useSessaoDaEquipe();
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEntrando(true);
    try {
      await entrar(login, senha);
    } catch (falha) {
      setErro(falha instanceof ErroDeAcesso ? falha.message : 'Não Foi Possível Entrar. Tente de Novo.');
      setEntrando(false);
    }
  }

  return (
    <CartaoDeAcesso titulo="Acesso da Cozinha">
      <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
        {erro && <Alerta>{erro}</Alerta>}
        <Campo rotulo="E-mail ou Usuário" autoCapitalize="none" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} />
        <Campo rotulo="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <div className="text-right">
          <Button asChild variant="link" size="sm">
            <Link to="/recuperar-senha">Esqueci Minha Senha</Link>
          </Button>
        </div>
        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={entrando}>
          Entrar
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}

/**
 * `/cozinha`: a tela própria da cozinha (pedido da dona de 14/10/2026), como a do entregador: fora do ADM e da loja,
 * pensada para o tablet da cozinha, com letras e botões grandes. Sem conta, mostra o acesso; com conta de outro perfil,
 * avisa que não há acesso (quem decide é `permissoes.ts`); com a conta da Cozinha, mostra as comandas. Nada do ADM, de
 * cliente além do primeiro nome, de preço ou de pagamento aparece aqui. A equipe da cozinha é cadastrada no ADM.
 */
export function AreaDaCozinha() {
  const { membro, carregando, sair } = useSessaoDaEquipe();
  const podeVer = !!membro && podeAcessar(membro.perfil, 'comandas-da-cozinha');
  // com uma comanda aberta, o título é o dela
  const comandaAberta = useSearchParams()[0].has('pedido');
  return (
    <>
      <header className="sticky top-0 z-30 h-16 border-b border-border/80 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-full w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
          <Logo altura={22} />
          <span className="min-w-0 truncate rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background">Cozinha</span>
          {membro && (
            <Button variant="ghost" className="ml-auto h-11" onClick={sair} aria-label="Sair">
              <LogOut aria-hidden />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
        {carregando ? (
          <Carregando />
        ) : !membro ? (
          <EntrarDaCozinha />
        ) : !podeVer ? (
          <Alerta className="mt-8">Você Não Tem Acesso a Esta Área.</Alerta>
        ) : (
          <>
            {comandaAberta ? (
              <div className="mt-4" />
            ) : (
              <div className="mb-5 mt-6">
                <h1 className="text-[28px] font-semibold leading-tight">Comandas</h1>
                <p className="mt-1 break-words text-muted-foreground">{membro.nome}</p>
              </div>
            )}
            <QuadroDeComandas modo="cozinha" responsavel={membro.nome} />
          </>
        )}
      </main>
    </>
  );
}
