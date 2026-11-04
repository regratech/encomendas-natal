import { Lock, Mail } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { EntrarComGoogle, useGoogleDisponivel } from '@/componentes/entrar-com-google';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { emailValido } from '@/dominio/contas';
import { emFrase } from '@/lib/titulo';
import { comVoltar, LINK_DO_RODAPE, Separador } from './area-de-acesso';

/**
 * A janela de entrar da sacola (03/11/2026): abre por cima da página quando o visitante aperta "Continuar pedido" sem
 * ter entrado. E-mail e senha ali mesmo; "Criar conta" e "Esqueci minha senha" abrem as páginas que já existem (a
 * conta nova volta para a sacola, que fica guardada no navegador). Com o Google ligado, "Continuar com Google" (volta
 * para a sacola; na loja com barra, o servidor põe o nome da loja na frente). Entrando, chama `aoEntrar`. Cada vez que
 * abre, a janela começa sem erros e sem a senha da vez anterior.
 */
export function JanelaDeEntrar({ aberta, aoFechar, aoEntrar }: { aberta: boolean; aoFechar(): void; aoEntrar(): void }) {
  const { entrar } = useSessaoCliente();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const google = useGoogleDisponivel();

  useEffect(() => {
    if (!aberta) return;
    setSenha('');
    setErros({});
    setErroGeral('');
    setEnviando(false);
  }, [aberta]);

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
      await entrar(email, senha);
      aoEntrar();
    } catch (erro) {
      setErroGeral(erro instanceof Error ? emFrase(erro.message) : 'Não foi possível entrar.');
      setEnviando(false);
    }
  }

  return (
    <Dialog open={aberta} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-h-[88vh] gap-4 overflow-y-auto p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-xl">Entrar para continuar</DialogTitle>
          <DialogDescription>Sua sacola fica guardada.</DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} noValidate className="space-y-4">
          {erroGeral && <Alerta className="mb-0">{erroGeral}</Alerta>}
          <Campo
            rotulo="Seu e-mail"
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
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            erro={erros.senha}
            icone={<Lock />}
            className="h-12"
          />
          <Button type="submit" size="lg" className="h-12 w-full" disabled={enviando}>
            Entrar
          </Button>
        </form>
        {google.data === true && <EntrarComGoogle voltar="/sacola" antes={<Separador />} />}
        <div className="grid gap-2 text-center text-sm text-muted-foreground">
          <p>
            Não tem conta?{' '}
            <Link to={comVoltar('/criar-conta', '/sacola')} className={LINK_DO_RODAPE}>
              Criar conta
            </Link>
          </p>
          <Link to="/recuperar-senha" className={LINK_DO_RODAPE}>
            Esqueci minha senha
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
