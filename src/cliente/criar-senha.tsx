import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useAcesso } from '@/dados/contexto';
import { caminhoInterno, INICIO_DO_PAPEL as DESTINO } from '@/dominio/destinos';
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';
import { ErroDeAcesso } from '@/dominio/erros';
import { MINIMO_DA_SENHA } from '@/dominio/usuarios';
import { CartaoDeAcesso } from './area-de-acesso';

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
    if (senha.length < MINIMO_DA_SENHA) novos.senha = `Use pelo menos ${MINIMO_DA_SENHA} caracteres.`;
    else if (confirmacao !== senha) novos.confirmacao = 'As senhas não são iguais.';
    setErros(novos);
    setErroGeral('');
    if (novos.senha || novos.confirmacao) return;
    setEnviando(true);
    try {
      const { papel, aviso: avisoDoServidor, destino } = await acesso.criarSenha({ tokenHash, tipo, senha });
      if (avisoDoServidor || !papel) {
        setAviso(avisoDoServidor ?? 'Senha criada.');
        setEnviando(false);
        return;
      }
      // a sessão nova é lida de novo ao abrir a área (o cookie já foi gravado pelo servidor); na raiz (04/11/2026), o
      // servidor diz para onde ir (o ADM do buffet de quem criou a senha)
      window.location.assign(caminhoInterno(destino) ?? `${prefixoDaLoja(window.location.pathname)}${DESTINO[papel]}`);
    } catch (falha) {
      setErroGeral(falha instanceof ErroDeAcesso ? falha.message : 'Não foi possível criar a senha agora. Tente novamente.');
      setEnviando(false);
    }
  }

  if (!tokenHash)
    return (
      <CartaoDeAcesso titulo="Criar senha">
        <div className="space-y-4">
          <Alerta>Este link está incompleto. Peça um novo em Esqueci minha senha.{/* padrão-dos-textos: manter (nome do link) */}</Alerta>
          <Button asChild size="lg" className="w-full">
            <Link to="/recuperar-senha">Esqueci minha senha</Link>
          </Button>
        </div>
      </CartaoDeAcesso>
    );

  if (aviso)
    return (
      <CartaoDeAcesso titulo="Criar senha">
        <div className="space-y-4">
          <p role="status">{aviso}</p>
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to="/">Ir para a loja</Link>
          </Button>
        </div>
      </CartaoDeAcesso>
    );

  const botaoVer = (
    <Button type="button" variant="ghost" size="icon" aria-label={verSenha ? 'Esconder senha' : 'Mostrar senha'} onClick={() => setVerSenha((v) => !v)}>
      {verSenha ? <EyeOff /> : <Eye />}
    </Button>
  );
  return (
    <CartaoDeAcesso titulo="Criar senha">
      <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <p className="text-muted-foreground">Escolha a senha para entrar no sistema.</p>
        <Campo
          rotulo="Senha nova"
          type={verSenha ? 'text' : 'password'}
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          acao={botaoVer}
        />
        <Campo
          rotulo="Repita a senha"
          type={verSenha ? 'text' : 'password'}
          autoComplete="new-password"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          erro={erros.confirmacao}
        />
        <Button type="submit" size="lg" className="w-full" disabled={enviando}>
          Criar senha e entrar
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}
