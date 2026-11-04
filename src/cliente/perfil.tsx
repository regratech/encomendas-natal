import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useAcesso } from '@/dados/contexto';
import type { Conta } from '@/dados/repositorios';
import { enderecoVazio, ENDERECO_VAZIO, errosDoEndereco, formatarEndereco, mascararTelefone, type Endereco } from '@/dominio/contas';
import { ErroDeAcesso } from '@/dominio/erros';
import { cn } from '@/lib/utils';
import { CamposDoEndereco } from './campos-do-endereco';
import { MeusPedidos } from './meus-pedidos';
import { useSacola } from './sacola';

const ABAS = [
  { id: 'dados', rotulo: 'Meus dados' },
  { id: 'endereco', rotulo: 'Meu endereço' },
  { id: 'pedidos', rotulo: 'Meus pedidos' },
  { id: 'senha', rotulo: 'Trocar senha' },
] as const;
type IdDaAba = (typeof ABAS)[number]['id'];

/**
 * `/perfil` (03/11/2026): os dados, o endereço (um só), os pedidos e a troca de senha da cliente, mais o Sair (único
 * lugar para sair, já que o topo só leva para cá). Menu à esquerda no computador, abas em cima no celular. Sem foto.
 */
export function Perfil() {
  const { conta, sair } = useSessaoCliente();
  const { limpar } = useSacola();
  const navegar = useNavigate();
  const [params] = useSearchParams();
  if (!conta) return null;
  const aba: IdDaAba = ABAS.find((a) => a.id === params.get('aba'))?.id ?? 'dados';

  // sair esvazia também a sacola (ela é da pessoa que estava logada)
  function sairDaConta() {
    sair();
    limpar();
    navegar('/');
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Cabecalho titulo="Meu perfil" />
      <div className="grid gap-4 pb-8 md:grid-cols-[220px_minmax(0,1fr)] md:gap-6">
        <nav aria-label="Seções do perfil" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-2 md:flex-col md:self-start">
          {ABAS.map((a) => (
            <Link
              key={a.id}
              to={a.id === 'dados' ? '/perfil' : `/perfil?aba=${a.id}`}
              aria-current={a.id === aba ? 'page' : undefined}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                a.id === aba && 'bg-primary/10 font-semibold text-primary',
              )}
            >
              {a.rotulo}
            </Link>
          ))}
          <Button type="button" variant="outline" className="ml-auto shrink-0 md:ml-0 md:mt-2" onClick={sairDaConta}>
            Sair
          </Button>
        </nav>
        <section aria-label={ABAS.find((a) => a.id === aba)?.rotulo} className="min-w-0">
          {aba === 'dados' && <MeusDados conta={conta} />}
          {aba === 'endereco' && <MeuEndereco conta={conta} />}
          {aba === 'pedidos' && <MeusPedidos semTitulo />}
          {aba === 'senha' && <TrocarSenha email={conta.email} />}
        </section>
      </div>
    </div>
  );
}

function Cartao({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-cartao">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-titulo text-lg font-semibold">{titulo}</h2>
        {acao}
      </div>
      {children}
    </div>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 border-b border-dashed border-border py-2 text-sm last:border-b-0 sm:grid-cols-[140px_minmax(0,1fr)]">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className="break-words">{valor || '-'}</span>
    </div>
  );
}

function BotaoEditar({ aoClicar, rotulo = 'Editar' }: { aoClicar(): void; rotulo?: string }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={aoClicar}>
      {rotulo}
    </Button>
  );
}

function BotoesDoFormulario({ salvando, aoCancelar }: { salvando: boolean; aoCancelar(): void }) {
  return (
    <div className="flex gap-2">
      <Button type="submit" disabled={salvando}>
        Salvar
      </Button>
      <Button type="button" variant="outline" onClick={aoCancelar}>
        Cancelar
      </Button>
    </div>
  );
}

function AvisoDeSalvo({ texto }: { texto: string }) {
  if (!texto) return null;
  return (
    <p role="status" className="mb-3 text-sm text-success">
      {texto}
    </p>
  );
}

function MeusDados({ conta }: { conta: Conta }) {
  const { atualizar } = useSessaoCliente();
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(conta.nome);
  const [sobrenome, setSobrenome] = useState(conta.sobrenome);
  const [whatsapp, setWhatsapp] = useState(conta.dados?.whatsapp ?? '');
  const [erros, setErros] = useState<Partial<Record<'nome' | 'sobrenome' | 'whatsapp', string>>>({});
  const [erroGeral, setErroGeral] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState('');

  function editar() {
    setNome(conta.nome);
    setSobrenome(conta.sobrenome);
    setWhatsapp(conta.dados?.whatsapp ?? '');
    setErros({});
    setErroGeral('');
    setAviso('');
    setEditando(true);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const novos: typeof erros = {};
    if (!nome.trim()) novos.nome = 'Informe o nome.';
    if (!sobrenome.trim()) novos.sobrenome = 'Informe o sobrenome.';
    const digitos = whatsapp.replace(/\D/g, '').length;
    if (digitos !== 10 && digitos !== 11) novos.whatsapp = 'WhatsApp com DDD.';
    setErros(novos);
    if (Object.keys(novos).length) return;
    setSalvando(true);
    setErroGeral('');
    try {
      // o e-mail não muda aqui (o servidor também o mantém como está)
      await atualizar({
        ...conta,
        nome: nome.trim(),
        sobrenome: sobrenome.trim(),
        dados: { ...conta.dados, nomeCompleto: `${nome.trim()} ${sobrenome.trim()}`, email: conta.email, whatsapp },
      });
      setEditando(false);
      setAviso('Dados salvos.');
    } catch {
      setErroGeral('Não foi possível salvar agora. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Cartao titulo="Meus dados" acao={!editando && <BotaoEditar aoClicar={editar} />}>
      {!editando && <AvisoDeSalvo texto={aviso} />}
      {editando ? (
        <form onSubmit={(e) => void salvar(e)} noValidate className="space-y-4">
          {erroGeral && <Alerta>{erroGeral}</Alerta>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Nome" autoComplete="given-name" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
            <Campo rotulo="Sobrenome" autoComplete="family-name" value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} erro={erros.sobrenome} />
          </div>
          <Campo rotulo="WhatsApp" type="tel" inputMode="tel" autoComplete="tel" value={whatsapp} onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))} erro={erros.whatsapp} />
          <p className="text-sm text-muted-foreground">E-mail: {conta.email}</p>
          <BotoesDoFormulario salvando={salvando} aoCancelar={() => setEditando(false)} />
        </form>
      ) : (
        <div>
          <Linha rotulo="Nome" valor={conta.nome} />
          <Linha rotulo="Sobrenome" valor={conta.sobrenome} />
          <Linha rotulo="E-mail" valor={conta.email} />
          <Linha rotulo="WhatsApp" valor={conta.dados?.whatsapp ?? ''} />
        </div>
      )}
    </Cartao>
  );
}

function MeuEndereco({ conta }: { conta: Conta }) {
  const { atualizar } = useSessaoCliente();
  const guardado = conta.endereco;
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState<Endereco>(guardado ?? ENDERECO_VAZIO);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [erroGeral, setErroGeral] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState('');
  const digitados = useRef(new Set<keyof Endereco>());
  const erros = mostrarErros ? errosDoEndereco(valor) : {};

  function editar() {
    setValor(guardado ?? ENDERECO_VAZIO);
    digitados.current = new Set();
    setMostrarErros(false);
    setErroGeral('');
    setAviso('');
    setEditando(true);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setMostrarErros(true);
    if (Object.keys(errosDoEndereco(valor)).length) return;
    setSalvando(true);
    setErroGeral('');
    try {
      await atualizar({ ...conta, endereco: valor });
      setEditando(false);
      setAviso('Endereço salvo.');
    } catch {
      setErroGeral('Não foi possível salvar agora. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  const temEndereco = !!guardado && !enderecoVazio(guardado);
  return (
    <Cartao titulo="Meu endereço" acao={!editando && <BotaoEditar aoClicar={editar} rotulo={temEndereco ? 'Editar' : 'Adicionar'} />}>
      {!editando && <AvisoDeSalvo texto={aviso} />}
      {editando ? (
        <form onSubmit={(e) => void salvar(e)} noValidate className="space-y-4">
          {erroGeral && <Alerta>{erroGeral}</Alerta>}
          <CamposDoEndereco valor={valor} aoMudar={setValor} erros={erros} digitados={digitados} />
          <BotoesDoFormulario salvando={salvando} aoCancelar={() => setEditando(false)} />
        </form>
      ) : temEndereco ? (
        <p className="rounded-lg border border-border px-3 py-2.5 text-sm">{formatarEndereco(guardado)}</p>
      ) : (
        <p className="text-sm text-muted-foreground">Você ainda não cadastrou um endereço.</p>
      )}
    </Cartao>
  );
}

/** Não há troca de senha com a cliente logada: o link por e-mail é o mesmo do "Esqueci minha senha". */
function TrocarSenha({ email }: { email: string }) {
  const acesso = useAcesso();
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');
  // a resposta chega depois: se a cliente saiu da aba, a tela não é mais mexida
  const viva = useRef(true);
  useEffect(() => {
    viva.current = true;
    return () => {
      viva.current = false;
    };
  }, []);

  async function enviar() {
    setEnviando(true);
    setErro('');
    try {
      await acesso.esqueciASenha(email);
      if (viva.current) setEnviado(true);
    } catch (falha) {
      if (viva.current) setErro(falha instanceof ErroDeAcesso ? falha.message : 'Não foi possível enviar agora. Tente de novo.');
    } finally {
      if (viva.current) setEnviando(false);
    }
  }

  return (
    <Cartao titulo="Trocar senha">
      {erro && <Alerta className="mb-3">{erro}</Alerta>}
      {enviado ? (
        <p role="status">Enviamos um link para {email}.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Você recebe por e-mail um link para criar uma senha nova.</p>
          <Button type="button" onClick={() => void enviar()} disabled={enviando}>
            Enviar link para trocar a senha
          </Button>
        </div>
      )}
    </Cartao>
  );
}
