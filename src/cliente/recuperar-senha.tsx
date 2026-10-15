import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Voltar } from '@/componentes/voltar';
import { useAcesso } from '@/dados/contexto';
import { emailValido } from '@/dominio/contas';
import { ErroDeAcesso } from '@/dominio/erros';
import { CartaoDeAcesso } from './area-de-acesso';

/**
 * Esqueci Minha Senha (fase B1): o servidor pede ao Supabase o e-mail com o link para a página Criar Senha. Vale para
 * todos (cliente, equipe e a dona); a resposta é sempre a mesma, tenha ou não conta com o e-mail.
 */
export function RecuperarSenha() {
  const acesso = useAcesso();
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!emailValido(email)) {
      setErro('E-mail Inválido.');
      return;
    }
    setErro('');
    setErroGeral('');
    setEnviando(true);
    try {
      await acesso.esqueciASenha(email.trim());
      setEnviado(true);
    } catch (falha) {
      setErroGeral(falha instanceof ErroDeAcesso ? falha.message : 'Não Foi Possível Enviar Agora. Tente de Novo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso titulo="Esqueci Minha Senha" voltar={<Voltar destino="/entrar" />}>
      {enviado ? (
        <div className="space-y-4">
          <p role="status">Se Houver Conta com Esse E-mail, o Link para Criar a Senha Chega em Instantes.</p>
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to="/entrar">Voltar para Entrar</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
          {erroGeral && <Alerta>{erroGeral}</Alerta>}
          <p className="text-muted-foreground">Informe o E-mail Usado no Cadastro.</p>
          <Campo rotulo="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} erro={erro} />
          <Button type="submit" size="lg" className="w-full" disabled={enviando}>
            Enviar Link
          </Button>
        </form>
      )}
    </CartaoDeAcesso>
  );
}
