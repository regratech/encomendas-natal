import { ArrowRight, Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useSessao } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { AvisoDoGoogle, EntrarComGoogle } from '@/componentes/entrar-com-google';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { emailValido } from '@/dominio/contas';
import { ErroSemConta } from '@/dominio/erros';
import { emFrase } from '@/lib/titulo';
import { BotaoVerSenha, CartaoDeAcesso, comVoltar, LINK_DO_RODAPE, semAnterior, Separador, voltarDoEndereco } from './area-de-acesso';

/**
 * `/entrar`: a PÁGINA ÚNICA de entrar (rodada 5, 15/10/2026), para todo mundo: cliente, administrador, cozinha e
 * entregador. Quem decide o papel é o servidor, pela conta que entrou; a tela só vai para onde ele mandar (o início
 * da tela de cada um, ou o `?voltar=` quando é da área de quem entrou). As telas que antes tinham o próprio acesso
 * (o ADM, a cozinha, o entregador) trazem para cá, com o `?voltar=`.
 *
 * "Lembrar de Mim" (16/10/2026): marcado (o normal), a sessão dura o tempo de sempre; desmarcado, acaba ao fechar o
 * navegador (o servidor grava o cookie sem validade).
 */
export function Entrar() {
  const { entrar } = useSessao();
  const navegar = useNavigate();
  const local = useLocation();
  const [parametros] = useSearchParams();
  const voltar = voltarDoEndereco(parametros, local.state);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [verSenha, setVerSenha] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [semConta, setSemConta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const criarConta = comVoltar('/criar-conta', voltar);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: { email?: string; senha?: string } = {};
    if (!emailValido(email)) novos.email = 'E-mail inválido.';
    if (!senha) novos.senha = 'Informe a senha.';
    setErros(novos);
    setErroGeral('');
    setSemConta(false);
    if (novos.email || novos.senha) return;
    setEnviando(true);
    try {
      const { destino } = await entrar(email, senha, voltar, lembrar);
      navegar(destino, { replace: true, ...(semAnterior(local) && { state: { semAnterior: true } }) });
    } catch (erro) {
      setSemConta(erro instanceof ErroSemConta);
      setErroGeral(erro instanceof Error ? emFrase(erro.message) : 'Não foi possível entrar.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso
      titulo="Entrar"
      subtitulo="Acesse sua conta e continue suas encomendas."
      painel={{ frase: 'Que bom ter você de volta', texto: 'Entre para fazer suas encomendas, acompanhar a entrega e repetir seus pedidos favoritos.' }}
      troca={{ pergunta: 'Não tem conta?', rotulo: 'Criar conta', para: criarConta }}
    >
      <form onSubmit={enviar} noValidate className="space-y-5">
        {!erroGeral && <AvisoDoGoogle />}
        {erroGeral && (
          <Alerta>
            {erroGeral}
            {semConta && (
              <>
                {' '}
                <Link to={criarConta} className={LINK_DO_RODAPE}>
                  Criar conta
                </Link>
              </>
            )}
          </Alerta>
        )}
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
      <EntrarComGoogle voltar={voltar} antes={<Separador />} />
    </CartaoDeAcesso>
  );
}
