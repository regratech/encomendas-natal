import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { marcarAvisoDosPrecos } from '@/adm/aviso-dos-precos-na-entrada';
import { useSessao } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { AvisoDoGoogle, EntrarComGoogle } from '@/componentes/entrar-com-google';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { emailValido } from '@/dominio/contas';
import { ErroSemConta } from '@/dominio/erros';
import { emTitulo } from '@/lib/titulo';
import { CartaoDeAcesso, comVoltar, LINK_DO_RODAPE, semAnterior, Separador, voltarDoEndereco } from './area-de-acesso';

/**
 * `/entrar`: a PÁGINA ÚNICA de entrar (rodada 5, 15/10/2026), para todo mundo: cliente, administrador, cozinha e
 * entregador. Quem decide o papel é o servidor, pela conta que entrou; a tela só vai para onde ele mandar (o início
 * da tela de cada um, ou o `?voltar=` quando é da área de quem entrou). As telas que antes tinham o próprio acesso
 * (o ADM, a cozinha, o entregador) trazem para cá, com o `?voltar=`.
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
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [semConta, setSemConta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const criarConta = comVoltar('/criar-conta', voltar);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: { email?: string; senha?: string } = {};
    if (!emailValido(email)) novos.email = 'E-mail Inválido.';
    if (!senha) novos.senha = 'Informe a Senha.';
    setErros(novos);
    setErroGeral('');
    setSemConta(false);
    if (novos.email || novos.senha) return;
    setEnviando(true);
    try {
      const { papel, destino } = await entrar(email, senha, voltar);
      // o aviso dos preços aparece uma vez, logo depois de o administrador entrar (sai no OK)
      if (papel === 'adm') marcarAvisoDosPrecos();
      navegar(destino, { replace: true, ...(semAnterior(local) && { state: { semAnterior: true } }) });
    } catch (erro) {
      setSemConta(erro instanceof ErroSemConta);
      setErroGeral(erro instanceof Error ? emTitulo(erro.message) : 'Não Foi Possível Entrar.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso
      titulo="Entrar"
      rodape={
        <>
          Não Tem Conta?{' '}
          <Link to={criarConta} className={LINK_DO_RODAPE}>
            Criar Conta
          </Link>
        </>
      }
    >
      <form onSubmit={enviar} noValidate className="space-y-4">
        {!erroGeral && <AvisoDoGoogle />}
        {erroGeral && (
          <Alerta>
            {erroGeral}
            {semConta && (
              <>
                {' '}
                <Link to={criarConta} className={LINK_DO_RODAPE}>
                  Criar Conta
                </Link>
              </>
            )}
          </Alerta>
        )}
        <Campo rotulo="E-mail" type="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} erro={erros.email} />
        <Campo
          rotulo="Senha"
          type={verSenha ? 'text' : 'password'}
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          acao={
            <Button type="button" variant="ghost" size="icon" aria-label={verSenha ? 'Esconder Senha' : 'Mostrar Senha'} onClick={() => setVerSenha((v) => !v)}>
              {verSenha ? <EyeOff /> : <Eye />}
            </Button>
          }
        />
        <div className="text-right">
          <Button asChild variant="link" size="sm">
            <Link to="/recuperar-senha">Esqueci Minha Senha</Link>
          </Button>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={enviando}>
          Entrar
        </Button>
      </form>
      <Separador />
      <EntrarComGoogle voltar={voltar} />
    </CartaoDeAcesso>
  );
}
