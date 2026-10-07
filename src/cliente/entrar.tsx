import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { EntrarComGoogle } from '@/componentes/entrar-com-google';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { emailValido } from '@/dominio/contas';
import { CartaoDeAcesso, destinoDepoisDeEntrar } from './area-de-acesso';

export function Entrar() {
  const { entrar } = useSessaoCliente();
  const navegar = useNavigate();
  const { state } = useLocation();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [verSenha, setVerSenha] = useState(false);
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: { email?: string; senha?: string } = {};
    if (!emailValido(email)) novos.email = 'E-mail inválido';
    if (!senha) novos.senha = 'Informe a senha';
    setErros(novos);
    setErroGeral('');
    if (novos.email || novos.senha) return;
    setEnviando(true);
    try {
      await entrar(email, senha);
      navegar(destinoDepoisDeEntrar(state), { replace: true });
    } catch (erro) {
      setErroGeral(erro instanceof Error ? erro.message : 'Não foi possível entrar.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso titulo="Entrar">
      <form onSubmit={enviar} noValidate className="space-y-4">
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <Campo rotulo="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} erro={erros.email} />
        <Campo
          rotulo="Senha"
          type={verSenha ? 'text' : 'password'}
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          acao={
            <Button type="button" variant="ghost" size="icon" aria-label={verSenha ? 'Esconder senha' : 'Mostrar senha'} onClick={() => setVerSenha((v) => !v)}>
              {verSenha ? <EyeOff /> : <Eye />}
            </Button>
          }
        />
        <div className="text-right">
          <Button asChild variant="link" size="sm">
            <Link to="/recuperar-senha">Esqueceu sua senha?</Link>
          </Button>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={enviando}>
          Entrar
        </Button>
      </form>
      <div className="my-4 flex items-center gap-3 text-[13px] text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        ou
        <span className="h-px flex-1 bg-border" />
      </div>
      <EntrarComGoogle texto="Entrar com o Google" />
      <Button asChild variant="outline" size="lg" className="mt-2 w-full">
        <Link to="/criar-conta" state={state}>
          Criar conta
        </Link>
      </Button>
    </CartaoDeAcesso>
  );
}
