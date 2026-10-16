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
import { emTitulo } from '@/lib/titulo';
import { BotaoVerSenha, CartaoDeAcesso, comVoltar, LINK_DO_RODAPE, NotaDeSeguranca, semAnterior, Separador, voltarDoEndereco } from './area-de-acesso';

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
    if (!emailValido(email)) novos.email = 'E-mail Inválido.';
    if (!senha) novos.senha = 'Informe a Senha.';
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
      setErroGeral(erro instanceof Error ? emTitulo(erro.message) : 'Não Foi Possível Entrar.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso
      titulo="Entrar"
      subtitulo="Acesse Sua Conta e Continue Suas Encomendas."
      painel={{ frase: 'Que Bom Ter Você de Volta', texto: 'Entre para Fazer Suas Encomendas de Natal, Acompanhar a Entrega e Repetir Seus Pedidos Favoritos.' }}
      troca={{ pergunta: 'Não Tem Conta?', rotulo: 'Criar Conta', para: criarConta }}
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
                  Criar Conta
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
          <CaixaDeSelecao rotulo="Lembrar de Mim" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} classeDoContorno="items-center gap-2 text-[13px] sm:text-sm" />
          <Link to="/recuperar-senha" className={LINK_DO_RODAPE}>
            Esqueceu Sua Senha?
          </Link>
        </div>
        <Button type="submit" size="lg" className="h-12 w-full" disabled={enviando}>
          Entrar
          <ArrowRight aria-hidden />
        </Button>
      </form>
      <Separador />
      <EntrarComGoogle voltar={voltar} />
      <NotaDeSeguranca className="mt-8">Sua Conta É Segura e Seus Dados Estão Protegidos.</NotaDeSeguranca>
    </CartaoDeAcesso>
  );
}
