import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import type { TipoDeSessao } from '@/autenticacao/acesso';
import { useSessao } from '@/autenticacao/sessao';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useAcesso } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dominio/erros';
import { AVISOS_DE_SUCESSO, AVISOS_DO_GOOGLE, ehAvisoDoGoogle } from '@/dominio/google';
import { cn } from '@/lib/utils';

/** "G" multicolorido do Google. */
function IconeGoogle() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

const DESLIGADO =
  'border-dashed bg-muted/60 text-muted-foreground shadow-none disabled:pointer-events-auto disabled:cursor-not-allowed disabled:opacity-70 [&_svg]:opacity-50 [&_svg]:grayscale hover:border-input hover:bg-muted/60 active:scale-100';

/** O Google está ligado no Supabase? (o servidor pergunta; nos testes de tela, nunca) */
function useGoogleDisponivel() {
  const acesso = useAcesso();
  return useQuery({ queryKey: ['google-disponivel'], queryFn: () => acesso.googleDisponivel(), staleTime: 60_000, retry: false });
}

const mensagemDoErro = (erro: unknown) => (erro instanceof ErroDeAcesso ? erro.message : 'Não Foi Possível Abrir o Google Agora. Tente de Novo.');

/**
 * "Entrar com Google" (rodada 5): o servidor começa o fluxo (PKCE) e devolve o endereço do Google; a tela só leva o
 * navegador até lá. Quando o Google não está ligado no Supabase, o botão aparece desligado, com o aviso embaixo.
 */
export function EntrarComGoogle({ voltar }: { voltar?: string }) {
  const acesso = useAcesso();
  const disponivel = useGoogleDisponivel();
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState('');
  const idDoAviso = useId();
  const ligado = disponivel.data === true;

  async function ir() {
    setErro('');
    setIndo(true);
    try {
      window.location.assign(await acesso.entrarComGoogle(voltar));
    } catch (falha) {
      setErro(mensagemDoErro(falha));
      setIndo(false);
    }
  }

  return (
    <div className="grid gap-2">
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={!ligado || indo}
        aria-describedby={!ligado && !disponivel.isLoading ? idDoAviso : undefined}
        className={cn('w-full', !ligado && DESLIGADO)}
        onClick={() => void ir()}
      >
        <IconeGoogle />
        Entrar com Google
      </Button>
      {!ligado && !disponivel.isLoading && (
        <p id={idDoAviso} className="text-center text-[13px] text-muted-foreground">
          Entrar com Google Ainda Não Está Disponível.
        </p>
      )}
    </div>
  );
}

/** O aviso da volta do Google (`?google=…` no endereço): cancelado, recusado, conectado. */
export function AvisoDoGoogle() {
  const [parametros] = useSearchParams();
  const codigo = parametros.get('google');
  if (!ehAvisoDoGoogle(codigo)) return null;
  return AVISOS_DE_SUCESSO.includes(codigo) ? (
    <p role="status" className="rounded-md border border-border/80 bg-accent/50 px-3 py-2 text-sm">
      {AVISOS_DO_GOOGLE[codigo]}
    </p>
  ) : (
    <Alerta className="mb-0">{AVISOS_DO_GOOGLE[codigo]}</Alerta>
  );
}

/**
 * "Conectar Conta Google" (rodada 5), no perfil de quem já entrou com a senha: liga a conta Google a ESTE acesso (a
 * ligação manual do Supabase). Só depois disso o Google abre esta conta; o mesmo e-mail sozinho nunca abre. `tipo`: a
 * sessão da tela (o administrador, a equipe ou o cliente).
 */
export function ConectarGoogle({ tipo, className }: { tipo: TipoDeSessao; className?: string }) {
  const acesso = useAcesso();
  const { google } = useSessao();
  const disponivel = useGoogleDisponivel();
  const local = useLocation();
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState('');
  const conectado = google[tipo] === true;
  const ligado = disponivel.data === true;

  async function conectar() {
    setErro('');
    setIndo(true);
    try {
      window.location.assign(await acesso.conectarGoogle(tipo, local.pathname));
    } catch (falha) {
      setErro(mensagemDoErro(falha));
      setIndo(false);
    }
  }

  return (
    <section aria-label="Conta Google" className={cn('cartao grid gap-3 p-4 text-sm', className)}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted [&_svg]:h-5 [&_svg]:w-5">
          <IconeGoogle />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">Conta Google</h2>
          <p className="text-muted-foreground">
            {conectado ? 'Conectada. Você Também Pode Entrar pelo Google.' : 'Conecte para Entrar pelo Google, sem Digitar a Senha.'}
          </p>
        </div>
      </div>
      <AvisoDoGoogle />
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      {!conectado && (
        <div className="grid gap-1.5">
          <Button type="button" variant="outline" className={cn('w-full sm:w-fit', !ligado && DESLIGADO)} disabled={!ligado || indo} onClick={() => void conectar()}>
            <IconeGoogle />
            Conectar Conta Google
          </Button>
          {!ligado && !disponivel.isLoading && <p className="text-[13px] text-muted-foreground">Entrar com Google Ainda Não Está Disponível.</p>}
        </div>
      )}
    </section>
  );
}
