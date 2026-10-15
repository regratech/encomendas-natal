import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { PapelDaConta } from '@/autenticacao/acesso';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useAcesso } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dominio/erros';
import { MINIMO_DA_SENHA } from '@/dominio/usuarios';
import { CartaoDeAcesso } from './area-de-acesso';

/** Para onde cada papel vai depois de criar a senha. */
const DESTINO: Record<PapelDaConta, string> = { adm: '/adm', entregador: '/entregador', cozinha: '/cozinha', cliente: '/' };

/**
 * Criar Senha (fase B1): a página do link do e-mail (o da troca do acesso, para a equipe, e o de Esqueci Minha Senha,
 * para todos). O link traz `token_hash` e `type`; o servidor só confere o link quando a pessoa aperta o botão (um leitor
 * de e-mail que abre o link sozinho não gasta o link). Com a senha criada, a pessoa já entra e vai para a área dela.
 */
export function CriarSenha() {
  const acesso = useAcesso();
  const [parametros] = useSearchParams();
  const tokenHash = parametros.get('token_hash') ?? '';
  const tipo = parametros.get('type') === 'invite' ? 'invite' : 'recovery';
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [verSenha, setVerSenha] = useState(false);
  const [erros, setErros] = useState<{ senha?: string; confirmacao?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: { senha?: string; confirmacao?: string } = {};
    if (senha.length < MINIMO_DA_SENHA) novos.senha = `Use pelo Menos ${MINIMO_DA_SENHA} Caracteres.`;
    else if (confirmacao !== senha) novos.confirmacao = 'As Senhas Não São Iguais.';
    setErros(novos);
    setErroGeral('');
    if (novos.senha || novos.confirmacao) return;
    setEnviando(true);
    try {
      const { papel, aviso: avisoDoServidor } = await acesso.criarSenha({ tokenHash, tipo, senha });
      if (avisoDoServidor || !papel) {
        setAviso(avisoDoServidor ?? 'Senha Criada.');
        setEnviando(false);
        return;
      }
      // a sessão nova é lida de novo ao abrir a área (o cookie já foi gravado pelo servidor)
      window.location.assign(DESTINO[papel]);
    } catch (falha) {
      setErroGeral(falha instanceof ErroDeAcesso ? falha.message : 'Não Foi Possível Criar a Senha Agora. Tente de Novo.');
      setEnviando(false);
    }
  }

  if (!tokenHash)
    return (
      <CartaoDeAcesso titulo="Criar Senha">
        <div className="space-y-4">
          <Alerta>Este Link Está Incompleto. Peça um Novo em Esqueci Minha Senha.</Alerta>
          <Button asChild size="lg" className="w-full">
            <Link to="/recuperar-senha">Esqueci Minha Senha</Link>
          </Button>
        </div>
      </CartaoDeAcesso>
    );

  if (aviso)
    return (
      <CartaoDeAcesso titulo="Criar Senha">
        <div className="space-y-4">
          <p role="status">{aviso}</p>
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to="/">Ir para a Loja</Link>
          </Button>
        </div>
      </CartaoDeAcesso>
    );

  const botaoVer = (
    <Button type="button" variant="ghost" size="icon" aria-label={verSenha ? 'Esconder Senha' : 'Mostrar Senha'} onClick={() => setVerSenha((v) => !v)}>
      {verSenha ? <EyeOff /> : <Eye />}
    </Button>
  );
  return (
    <CartaoDeAcesso titulo="Criar Senha">
      <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <p className="text-muted-foreground">Escolha a Senha para Entrar no Sistema.</p>
        <Campo
          rotulo="Senha Nova"
          type={verSenha ? 'text' : 'password'}
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          acao={botaoVer}
        />
        <Campo
          rotulo="Repita a Senha"
          type={verSenha ? 'text' : 'password'}
          autoComplete="new-password"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          erro={erros.confirmacao}
        />
        <Button type="submit" size="lg" className="w-full" disabled={enviando}>
          Criar Senha e Entrar
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}
