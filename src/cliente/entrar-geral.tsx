import { ArrowRight, Lock, Mail } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useSessao, useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { emailValido } from '@/dominio/contas';
import { emFrase } from '@/lib/titulo';
import { BotaoVerSenha, CartaoDeAcesso, LINK_DO_RODAPE, voltarDoEndereco } from './area-de-acesso';

/**
 * A página de entrar geral dos administradores, na raiz do site (fora da barra da loja): "quando qualquer adm clica para
 * sair da página de adm precisa voltar para a página de login adm" (pedido da dona de 06/11/2026). Página inteira, porque
 * `/regra3/adm` e `/<nome>/adm` têm a barra da loja como base das rotas. `voltar` só vai junto quando é um `/adm…` da raiz.
 * Fica aqui (e não na área do ADM) para a vitrine fechada do Regra 3 usar sem baixar o pedaço do ADM.
 */
export function irParaEntrarGeral(voltar?: string) {
  window.location.assign(`${window.location.origin}${voltar ? `/?${new URLSearchParams({ voltar })}` : '/'}`);
}

export function IrParaEntrarGeral({ voltar }: { voltar?: string }) {
  useEffect(() => irParaEntrarGeral(voltar), [voltar]);
  return <Carregando />;
}

/** O padrão: recarrega a página inteira no destino (o endereço com barra do buffet muda a base das rotas). */
const irPeloNavegador = (destino: string) => window.location.assign(destino);

/**
 * Entrar geral (pedido da dona de 04/11/2026): na raiz do endereço principal, a página de entrar dos administradores
 * dos buffets, só com o e-mail e a senha (sem Google e sem Criar conta; com o mesmo painel da esquerda da página de entrar do cliente, pedido de 06/11/2026). O servidor acha o
 * buffet pelo e-mail e diz para onde ir (`/adm/...` ou `/regra3/adm/...`). Cliente e equipe entram pelo endereço do
 * buffet. Com o administrador já dentro, vai direto para o ADM.
 */
export function EntrarGeral({ ir = irPeloNavegador }: { ir?: (destino: string) => void }) {
  const { entrar } = useSessao();
  const { logado } = useSessaoAdm();
  const local = useLocation();
  const [parametros] = useSearchParams();
  const voltar = voltarDoEndereco(parametros, local.state);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [verSenha, setVerSenha] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (logado && !enviando) return <Navigate to="/adm/pedidos" replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: { email?: string; senha?: string } = {};
    if (!emailValido(email)) novos.email = 'E-mail inválido.';
    if (!senha) novos.senha = 'Informe a senha.';
    setErros(novos);
    setErroGeral('');
    if (novos.email || novos.senha) return;
    setEnviando(true);
    try {
      const { destino } = await entrar(email, senha, voltar, lembrar);
      ir(destino);
    } catch (erro) {
      setErroGeral(erro instanceof Error ? emFrase(erro.message) : 'Não foi possível entrar.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso
      titulo="Entrar"
      subtitulo="Acesso dos administradores dos buffets."
      semVoltarAoInicio
      palavra="ADMINISTRADOR"
      painel={{ frase: 'Que bom ter você de volta', texto: 'Entre para cuidar das encomendas, dos produtos e das entregas do seu buffet.' }}
    >
      <form onSubmit={enviar} noValidate className="space-y-5">
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <Campo
          rotulo="E-mail"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={erros.email}
          icone={<Mail />}
          className="h-12"
        />
        <Campo
          rotulo="Senha"
          type={verSenha ? 'text' : 'password'}
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          icone={<Lock />}
          acao={<BotaoVerSenha visivel={verSenha} aoTrocar={() => setVerSenha((v) => !v)} />}
          className="h-12"
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-[13px] sm:text-sm">
          <CaixaDeSelecao rotulo="Lembrar de mim" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} classeDoContorno="items-center gap-2 text-[13px] sm:text-sm" />
          <Link to="/recuperar-senha" className={LINK_DO_RODAPE}>
            Esqueceu sua senha?
          </Link>
        </div>
        <Button type="submit" size="lg" className="h-12 w-full" disabled={enviando}>
          Entrar
          <ArrowRight aria-hidden />
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}
