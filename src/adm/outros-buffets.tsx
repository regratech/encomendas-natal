/**
 * Vários buffets, F4 (pedido da dona de 27/10/2026): a aba "Outros buffets" do ADM do Regra 3, só para a administradora
 * da plataforma (o item do menu e tudo o que esta tela pede vêm do servidor, que confere a cada pedido). Aqui ela vê os
 * buffets, cria um novo (com o administrador dele; nasce sem produtos), entra em qualquer um (só nesta aba), suspende,
 * reativa, exclui e desfaz a exclusão.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, LogIn, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useHref, useSearchParams } from 'react-router-dom';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { criarPlataforma, type BuffetDaLista, type MudancaDeSituacao, type Plataforma } from '@/dados/plataforma';
import { MINIMO_DA_SENHA } from '@/dominio/usuarios';
import { nomeDaLojaDoNome } from '@/dominio/endereco-da-loja';
import { normalizarNome } from '@/dominio/custos';
import { cn } from '@/lib/utils';

export const plataformaPadrao = criarPlataforma();
export const CHAVE_DOS_BUFFETS = ['plataforma-buffets'];
const CHAVE = CHAVE_DOS_BUFFETS;

export const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

/** "Ativo", "Suspenso" ou "Em exclusão, apaga em 27/11/2026". */
export function textoDaSituacao(b: Pick<BuffetDaLista, 'situacao' | 'apagarEm'>): string {
  if (b.situacao === 'ativo') return 'Ativo';
  if (b.situacao === 'suspenso') return 'Suspenso';
  return b.apagarEm ? `Em exclusão, apaga em ${dataCurta(b.apagarEm)}` : 'Em exclusão';
}

/** "Apaga em 27/11/2026, às 14h" (ou "às 14h30"): o prazo da exclusão no horário de Brasília. */
export function textoDoPrazo(apagarEm: string): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(apagarEm))
      .map((p) => [p.type, p.value]),
  );
  const hora = String(Number(partes.hour));
  return `Apaga em ${partes.day}/${partes.month}/${partes.year}, às ${hora}h${partes.minute === '00' ? '' : partes.minute}`;
}

/** O endereço do buffet: com o domínio principal, o endereço inteiro; sem ele, o endereço principal com a barra e o nome (03/11/2026). */
/** O endereço de um buffet: sempre com a barra (04/11/2026: o subdomínio não é mais usado). */
export const enderecoDe = (nome: string) => `${window.location.origin}/${nome}`;
/** O aviso da senha temporária (o mesmo na criação do buffet e na ficha). */
export const PASSE_A_SENHA = 'Passe esta senha ao administrador da loja.';

/** Administração geral › Lojas (11/11/2026; antes "Outras lojas", em `/adm/outros-buffets`). */
export const CAMINHO_DAS_LOJAS = '/adm/geral/lojas';
/** "Nova loja" do Início da Administração geral: a lista abre direto no formulário. */
export const CAMINHO_DA_NOVA_LOJA = `${CAMINHO_DAS_LOJAS}?nova=1`;

/** `/adm/geral/lojas`. */
export function OutrosBuffets({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const { outrosBuffets, carregando } = useSessaoAdm();
  if (!outrosBuffets) return carregando ? <Carregando /> : <Alerta className="mt-8">Você não tem acesso a esta área.</Alerta>;
  return <PainelDaPlataforma plataforma={plataforma} />;
}

function PainelDaPlataforma({ plataforma }: { plataforma: Plataforma }) {
  const consulta = useQuery({ queryKey: CHAVE, queryFn: () => plataforma.listar() });
  const cliente = useQueryClient();
  // o endereço de cada buffet abre a vitrine dele com a conta do Regra 3 dentro (09/11/2026), pela página que entra nele
  const baseDasVitrines = useHref(CAMINHO_DAS_LOJAS);
  const [parametros, setParametros] = useSearchParams();
  const [criando, setCriandoAgora] = useState(() => parametros.get('nova') === '1');
  // "Nova loja" do Início (`?nova=1`): o formulário abre uma vez; cancelar ou criar volta à lista sem o `?nova`
  const setCriando = (valor: boolean) => {
    setCriandoAgora(valor);
    if (!valor && parametros.has('nova')) setParametros({}, { replace: true });
  };
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [mudanca, setMudanca] = useState<{ buffet: BuffetDaLista; tipo: TipoDaJanela } | null>(null);
  const [aba, setAba] = useState<'buffets' | 'excluidos'>('buffets');

  const dominio = consulta.data?.dominio ?? null;
  const lista = useMemo(() => {
    const termo = normalizarNome(busca);
    // o Regra 3 não entra na lista (decisão da dona de 11/11/2026): ele é a Loja de Testes, no Início
    // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
    const todos = (consulta.data?.buffets ?? []).filter((b) => !b.protegido && (b.situacao === 'em exclusao') === (aba === 'excluidos'));
    return termo ? todos.filter((b) => normalizarNome([b.nome, ...b.subdominios].join(' ')).includes(termo)) : todos;
  }, [consulta.data, busca, aba]);

  if (consulta.isLoading) return <Carregando />;
  if (consulta.isError) return <Alerta className="mt-8">Não foi possível carregar as lojas.</Alerta>;

  /**
   * Entrar numa loja abre uma aba NOVA (pedido da dona de 12/11/2026, no lugar da mesma aba de 11/11/2026): a entrada é
   * só da aba, então é a aba nova que entra (a página `lojas/:id/entrar`, que abre o ADM da loja no endereço que o
   * servidor diz); esta continua na Administração geral. `noopener`: a aba nova nasce com a vaga dela.
   */
  function entrar(b: BuffetDaLista) {
    window.open(`${baseDasVitrines}/${encodeURIComponent(b.id)}/entrar`, '_blank', 'noopener');
  }

  async function mudar(b: BuffetDaLista, tipo: MudancaDeSituacao, confirmacao?: string) {
    await plataforma.mudar(b.id, tipo, confirmacao);
    await cliente.invalidateQueries({ queryKey: CHAVE });
  }

  async function apagarDeVez(b: BuffetDaLista, confirmacao: string) {
    await plataforma.apagarDeVez(b.id, confirmacao);
    await cliente.invalidateQueries({ queryKey: CHAVE });
  }

  if (criando)
    return (
      <NovoBuffet
        plataforma={plataforma}
        dominio={dominio}
        aoCancelar={() => setCriando(false)}
        aoCriar={async (b, email) => {
          setCriando(false);
          setAviso(`Loja ${b.nome} criada. Passe ao administrador o e-mail ${email} e a senha temporária.`);
          await cliente.invalidateQueries({ queryKey: CHAVE });
        }}
      />
    );

  return (
    <>
      <Cabecalho
        titulo="Lojas"
        acao={
          <Button onClick={() => (setAviso(''), setCriando(true))}>
            <Plus aria-hidden />
            Nova loja
          </Button>
        }
      />
      {aviso && (
        <Alerta tipo="info" className="mb-4">
          {aviso}
        </Alerta>
      )}
      {erro && <Alerta className="mb-4">{erro}</Alerta>}
      <div className="mb-4 max-w-sm">
        <Campo rotulo="Buscar loja" value={busca} onChange={(e) => setBusca(e.target.value)} icone={<Search />} type="search" />
      </div>
      <div className="mb-4">
        <AbasDasSecoes
          rotulo="Lojas"
          deitadas
          ativa={aba}
          aoEscolher={(id) => setAba(id as 'buffets' | 'excluidos')}
          partes={[
            { id: 'buffets', titulo: 'Lojas', icone: Building2 },
            { id: 'excluidos', titulo: 'Excluídos', icone: Trash2 },
          ]}
        />
      </div>
      {lista.length === 0 ? (
        <p className="text-muted-foreground">{aba === 'excluidos' && !busca.trim() ? 'Nenhuma loja excluída.' : 'Nenhuma loja encontrada.'}</p>
      ) : (
        <ul className="grid gap-3" aria-label="Lojas">
          {lista.map((b) => (
            <li
              key={b.id}
              // dois cliques no cartão também entram na loja (11/11/2026), numa aba nova (12/11/2026); nos botões e links, não
              onDoubleClick={(e) => {
                if (b.protegido || aba !== 'buffets' || (e.target as HTMLElement).closest('a, button, input')) return;
                entrar(b);
              }}
              className="cartao flex flex-wrap items-start justify-between gap-4 p-4"
            >
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 font-semibold">
                  <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  {/* a ficha do buffet (pedido da dona de 28/10/2026): o cadastro dele, para ver e mudar */}
                  <Link to={`${CAMINHO_DAS_LOJAS}/${encodeURIComponent(b.id)}`} className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline">
                    {b.nome}
                    {/* o lápis diz que a ficha se edita (28/10/2026); o Regra 3 só se consulta, então não leva */}
                    {!b.protegido && <Pencil data-icone="editar" className="h-3.5 w-3.5 shrink-0 text-primary-forte" aria-hidden />}
                  </Link>
                </h2>
                {b.subdominios.map((s) => {
                  // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
                  const soOEndereco = b.protegido || b.situacao === 'em exclusao';
                  return (
                    <p key={s} className="mt-1 break-all text-sm">
                      <a
                        // o endereço abre em outra aba (pedido da dona de 12/11/2026): a vitrine com a entrada feita lá, ou o endereço público
                        href={soOEndereco ? enderecoDe(s) : `${baseDasVitrines}/${encodeURIComponent(b.id)}/vitrine`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline-offset-4 hover:underline"
                      >
                        {enderecoDe(s)}
                      </a>
                    </p>
                  );
                })}
                <p className={cn('mt-1 text-sm font-medium', b.situacao === 'ativo' ? 'text-primary-forte' : 'text-destructive')}>{aba === 'excluidos' && b.apagarEm ? textoDoPrazo(b.apagarEm) : textoDaSituacao(b)}</p>
              </div>
              {!b.protegido && aba === 'excluidos' && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => void mudar(b, 'desfazer-exclusao').catch((e: unknown) => setErro(e instanceof Error ? e.message : String(e)))}>
                    Desfazer exclusão
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setMudanca({ buffet: b, tipo: 'apagar' })}>
                    Apagar definitivamente
                  </Button>
                </div>
              )}
              {!b.protegido && aba === 'buffets' && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => entrar(b)}>
                    <LogIn aria-hidden />
                    Entrar na loja
                  </Button>
                  {b.situacao === 'ativo' && (
                    <Button size="sm" variant="outline" onClick={() => setMudanca({ buffet: b, tipo: 'suspender' })}>
                      Suspender
                    </Button>
                  )}
                  {b.situacao === 'suspenso' && (
                    <Button size="sm" variant="outline" onClick={() => void mudar(b, 'reativar').catch((e: unknown) => setErro(e instanceof Error ? e.message : String(e)))}>
                      Reativar
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setMudanca({ buffet: b, tipo: 'excluir' })}>
                    Excluir
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Confirmacao
        mudanca={mudanca}
        aoFechar={() => setMudanca(null)}
        aoConfirmar={async (texto) => {
          if (!mudanca) return;
          if (mudanca.tipo === 'apagar') await apagarDeVez(mudanca.buffet, texto);
          else await mudar(mudanca.buffet, mudanca.tipo, texto);
        }}
      />
    </>
  );
}

/** O que a janela de confirmação faz: as mudanças de situação e o apagar de vez. */
type TipoDaJanela = MudancaDeSituacao | 'apagar';

/** Suspender, excluir e apagar de vez pedem o nome do buffet digitado. */
function Confirmacao({
  mudanca,
  aoFechar,
  aoConfirmar,
}: {
  mudanca: { buffet: BuffetDaLista; tipo: TipoDaJanela } | null;
  aoFechar(): void;
  aoConfirmar(texto: string): Promise<unknown>;
}) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    setTexto('');
    setErro('');
  }, [mudanca]);
  const excluir = mudanca?.tipo === 'excluir';
  const apagar = mudanca?.tipo === 'apagar';
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    try {
      await aoConfirmar(texto);
      aoFechar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <Dialog open={!!mudanca} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent>
        <DialogHeader className="pr-6">
          <DialogTitle>
            {apagar ? `Apagar a loja ${mudanca?.buffet.nome} de vez?` : excluir ? `Excluir a loja ${mudanca?.buffet.nome}?` : `Suspender a loja ${mudanca?.buffet.nome}?`}
          </DialogTitle>
          <DialogDescription>
            {apagar
              ? 'Tudo some: produtos, receitas, insumos, encomendas, clientes, equipe e acessos. O endereço fica livre. Isto não tem volta.'
              : excluir
                ? // padrão-dos-textos: manter (Excluídos é o nome da aba)
                  'A loja vai para os Excluídos e será apagada definitivamente após 3 dias. Até lá, é possível desfazer.'
                : 'O endereço da loja deixa de funcionar e a equipe da loja perde o acesso. Você continua podendo acessá-la por aqui.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void enviar(e)} className="grid gap-4">
          <Campo rotulo="Digite o nome da loja para confirmar" value={texto} onChange={(e) => setTexto(e.target.value)} erro={erro || undefined} autoComplete="off" />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={enviando || texto.trim() !== mudanca?.buffet.nome.trim()}>
              {apagar ? 'Apagar definitivamente' : excluir ? 'Excluir' : 'Suspender'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Novo buffet": o nome, o endereço (conferido enquanto digita) e o administrador. O buffet nasce sem produtos e traz os
 * do Regra 3 pelo botão "Produtos Festa salva" (05/11/2026).
 */
function NovoBuffet({
  plataforma,
  dominio,
  aoCancelar,
  aoCriar,
}: {
  plataforma: Plataforma;
  dominio: string | null;
  aoCancelar(): void;
  aoCriar(b: BuffetDaLista, email: string): Promise<void>;
}) {
  const [nome, setNome] = useState('');
  // o endereço sai do nome (04/11/2026: só o endereço com a barra, sem campo de subdomínio)
  const nomeDoEndereco = nomeDaLojaDoNome(nome);
  const [conferido, setConferido] = useState<{ nome: string; disponivel: boolean; erro?: string } | null>(null);
  const [adm, setAdm] = useState({ nome: '', email: '', senha: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  // o endereço conferido no servidor enquanto digita (um pouco depois da última tecla)
  useEffect(() => {
    if (!nomeDoEndereco) return setConferido(null);
    let valido = true;
    const espera = setTimeout(() => {
      plataforma
        .conferirSubdominio(nomeDoEndereco)
        .then((r) => valido && setConferido({ nome: nomeDoEndereco, ...r }))
        .catch(() => undefined);
    }, 300);
    return () => {
      valido = false;
      clearTimeout(espera);
    };
  }, [nomeDoEndereco, plataforma]);

  const doEndereco = conferido?.nome === nomeDoEndereco ? conferido : null;
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const criado = await plataforma.criar({ nome, subdominio: nomeDoEndereco, administrador: adm });
      await aoCriar(criado, adm.email.trim());
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Cabecalho titulo="Nova loja" />
      <form onSubmit={(e) => void enviar(e)} className="grid max-w-2xl gap-6">
        <section className="cartao grid gap-4 p-5" aria-label="A loja">
          <Campo
            rotulo="Nome da loja"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required
            erro={doEndereco && !doEndereco.disponivel ? doEndereco.erro : undefined}
            dica={nomeDoEndereco ? `${enderecoDe(nomeDoEndereco)}${doEndereco?.disponivel ? ' (disponível)' : ''}` : undefined}
          />
        </section>

        <section className="cartao grid gap-4 p-5" aria-label="Administrador da loja">
          <h2 className="font-semibold">Administrador da loja</h2>
          <Campo rotulo="Nome do administrador" value={adm.nome} onChange={(e) => setAdm({ ...adm, nome: e.target.value })} required />
          <Campo rotulo="E-mail do administrador" type="email" value={adm.email} onChange={(e) => setAdm({ ...adm, email: e.target.value })} required />
          <Campo
            rotulo="Senha temporária"
            value={adm.senha}
            onChange={(e) => setAdm({ ...adm, senha: e.target.value })}
            autoComplete="off"
            required
            minLength={MINIMO_DA_SENHA}
          />
          <p className="text-sm text-muted-foreground">{PASSE_A_SENHA}</p>
        </section>

        {erro && <Alerta>{erro}</Alerta>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={enviando || (!!doEndereco && !doEndereco.disponivel)}>
            Criar loja
          </Button>
          <Button type="button" variant="outline" onClick={aoCancelar}>
            Cancelar
          </Button>
        </div>
      </form>
    </>
  );
}
