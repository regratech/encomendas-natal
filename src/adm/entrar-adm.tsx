import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSessaoAdm, useSessaoDaEquipe } from '@/autenticacao/sessao';
import { CartaoDeAcesso } from '@/cliente/area-de-acesso';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { ErroDeAcesso } from '@/dominio/erros';
import { desmarcarAvisoDosPrecos, marcarAvisoDosPrecos } from './aviso-dos-precos-na-entrada';

/**
 * Formulário de acesso à administração; fica no lugar de qualquer tela de `/adm` enquanto não há sessão. Entra o
 * administrador ou uma conta da equipe (cadastrada em Usuários E Acessos): o que cada perfil abre sai de `permissoes.ts`.
 */
export function EntrarAdm() {
  const { entrar } = useSessaoAdm();
  const equipe = useSessaoDaEquipe();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEntrando(true);
    // o aviso dos preços aparece uma vez, logo depois de entrar: a marca vem antes (a tela do ADM abre assim que a
    // entrada dá certo) e sai se não deu
    marcarAvisoDosPrecos();
    if (await entrar(email, senha).catch(() => false)) return setErro('');
    desmarcarAvisoDosPrecos();
    try {
      await equipe.entrar(email, senha);
    } catch (falha) {
      setErro(falha instanceof ErroDeAcesso ? falha.message : 'Não Foi Possível Entrar. Tente de Novo.');
      setEntrando(false);
    }
  }

  return (
    <CartaoDeAcesso titulo="Acesso Administrativo">
      <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
        {erro && <Alerta>{erro}</Alerta>}
        <Campo rotulo="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Campo rotulo="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <div className="text-right">
          <Button asChild variant="link" size="sm">
            <Link to="/recuperar-senha">Esqueci Minha Senha</Link>
          </Button>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={entrando}>
          Entrar
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}
