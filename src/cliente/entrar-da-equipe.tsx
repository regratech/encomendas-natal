import { ArrowRight, Lock, Mail } from 'lucide-react';
import { isValidElement, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSessaoCliente, useSessaoDaEquipe } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { emailValido } from '@/dominio/contas';
import { INICIO_DO_PAPEL } from '@/dominio/destinos';
import { podeAcessar } from '@/dominio/permissoes';
import { emFrase } from '@/lib/titulo';
import { BotaoVerSenha, CartaoDeAcesso, LINK_DO_RODAPE, useGuardaDoPapel } from './area-de-acesso';

type AreaDaEquipe = 'cozinha' | 'entregador';

const DA_AREA: Record<AreaDaEquipe, { palavra: string; frase: string; texto: string; area: 'comandas-da-cozinha' | 'entregas-do-entregador' }> = {
  cozinha: { palavra: 'COZINHA', frase: 'Área da cozinha', texto: 'Acesse para consultar as comandas do dia.', area: 'comandas-da-cozinha' },
  entregador: { palavra: 'ENTREGADOR', frase: 'Área do entregador', texto: 'Acesse para consultar as entregas do dia.', area: 'entregas-do-entregador' },
};

/**
 * A página de entrar própria da cozinha e do entregador (pedido da dona de 06/11/2026), dentro do endereço de cada
 * buffet (`/<nome>/cozinha`, `/<nome>/entregador`): o mesmo cartão das páginas de entrar, com a palavra da área no
 * lugar do logo e as cores do buffet; só o e-mail e a senha da conta da equipe (sem Criar conta e sem Google). Entra
 * pela sessão da equipe e fica na mesma tela; a conta do outro perfil vai para a tela dela, como na página de entrar.
 */
export function EntrarDaEquipe({ area }: { area: AreaDaEquipe }) {
  const { entrar } = useSessaoDaEquipe();
  const navegar = useNavigate();
  const { palavra, frase, texto, area: areaDoPerfil } = DA_AREA[area];
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [verSenha, setVerSenha] = useState(false);
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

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
      const membro = await entrar(email, senha);
      // a conta desta área: a tela aparece aqui mesmo; a do outro perfil vai para a tela dela
      if (!podeAcessar(membro.perfil, areaDoPerfil)) navegar(INICIO_DO_PAPEL[membro.perfil], { replace: true });
    } catch (erro) {
      setErroGeral(erro instanceof Error ? emFrase(erro.message) : 'Não foi possível entrar.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso titulo="Entrar" semVoltarAoInicio palavra={palavra} painel={{ frase, texto }}>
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
        <div className="flex justify-end text-[13px] sm:text-sm">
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

/**
 * A guarda da tela da cozinha e da do entregador: as mesmas regras de `useGuardaDoPapel`, mas sem a sessão da área a
 * página de entrar é a própria (`EntrarDaEquipe`), ali mesmo. Com a cliente dentro, segue como antes (a página de
 * entrar da loja). `propria`: a guarda é a página de entrar própria (a tela a mostra sozinha, sem o topo da área).
 */
export function useGuardaDaEquipe(permitido: boolean, area: AreaDaEquipe): { guarda: ReactNode | null; propria: boolean } {
  const { conta } = useSessaoCliente();
  const guarda = useGuardaDoPapel(permitido, conta ? undefined : () => <EntrarDaEquipe area={area} />);
  return { guarda, propria: isValidElement(guarda) && guarda.type === EntrarDaEquipe };
}
