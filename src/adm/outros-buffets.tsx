/**
 * Vários buffets, F4 (pedido da dona de 27/10/2026): a aba "Outros buffets" do ADM do Regra 3, só para a administradora
 * da plataforma (o item do menu e tudo o que esta tela pede vêm do servidor, que confere a cada pedido). Aqui ela vê os
 * buffets, cria um novo (com o administrador dele e o catálogo inicial), entra em qualquer um (só nesta aba), suspende,
 * reativa, exclui e desfaz a exclusão.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, LogIn, Pencil, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { criarPlataforma, type BuffetDaLista, type MudancaDeSituacao, type Plataforma } from '@/dados/plataforma';
import { MINIMO_DA_SENHA } from '@/dominio/usuarios';
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';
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

/** O endereço do buffet: com o domínio principal, o endereço inteiro; sem ele, o endereço principal com a barra e o nome (03/11/2026). */
export const enderecoDe = (subdominio: string, dominio: string | null) => (dominio ? `https://${subdominio}.${dominio}` : `${window.location.origin}/${subdominio}`);
export const SEM_DOMINIO = 'O endereço funciona depois que o domínio for configurado.';
/** O aviso da senha temporária (o mesmo na criação do buffet e na ficha). */
export const PASSE_A_SENHA = 'Passe esta senha ao administrador do buffet. O convite por e-mail fica para depois que o domínio e o envio de e-mails estiverem configurados.';

/** `/adm/outros-buffets`. */
export function OutrosBuffets({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const { outrosBuffets, carregando } = useSessaoAdm();
  if (!outrosBuffets) return carregando ? <Carregando /> : <Alerta className="mt-8">Você não tem acesso a esta área.</Alerta>;
  return <PainelDaPlataforma plataforma={plataforma} />;
}

function PainelDaPlataforma({ plataforma }: { plataforma: Plataforma }) {
  const consulta = useQuery({ queryKey: CHAVE, queryFn: () => plataforma.listar() });
  const cliente = useQueryClient();
  const [criando, setCriando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [mudanca, setMudanca] = useState<{ buffet: BuffetDaLista; tipo: MudancaDeSituacao } | null>(null);

  const dominio = consulta.data?.dominio ?? null;
  const lista = useMemo(() => {
    const termo = normalizarNome(busca);
    const todos = consulta.data?.buffets ?? [];
    return termo ? todos.filter((b) => normalizarNome([b.nome, ...b.subdominios].join(' ')).includes(termo)) : todos;
  }, [consulta.data, busca]);

  if (consulta.isLoading) return <Carregando />;
  if (consulta.isError) return <Alerta className="mt-8">Não foi possível carregar os buffets.</Alerta>;

  async function entrar(b: BuffetDaLista) {
    setErro('');
    try {
      await plataforma.entrar(b.id);
      // a página inteira de novo: nada do Regra 3 fica guardado na tela desta aba
      window.location.assign(`${prefixoDaLoja(window.location.pathname)}/adm/pedidos`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  async function mudar(b: BuffetDaLista, tipo: MudancaDeSituacao, confirmacao?: string) {
    await plataforma.mudar(b.id, tipo, confirmacao);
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
          setAviso(`Buffet ${b.nome} criado. Passe ao administrador o e-mail ${email} e a senha temporária.`);
          await cliente.invalidateQueries({ queryKey: CHAVE });
        }}
      />
    );

  return (
    <>
      <Cabecalho
        titulo="Outros buffets"
        acao={
          <Button onClick={() => (setAviso(''), setCriando(true))}>
            <Plus aria-hidden />
            Novo buffet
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
        <Campo rotulo="Buscar buffet" value={busca} onChange={(e) => setBusca(e.target.value)} icone={<Search />} type="search" />
      </div>
      {lista.length === 0 ? (
        <p className="text-muted-foreground">Nenhum buffet encontrado.</p>
      ) : (
        <ul className="grid gap-3" aria-label="Buffets">
          {lista.map((b) => (
            <li key={b.id} className="cartao flex flex-wrap items-start justify-between gap-4 p-4">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 font-semibold">
                  <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  {/* a ficha do buffet (pedido da dona de 28/10/2026): o cadastro dele, para ver e mudar */}
                  <Link to={`/adm/outros-buffets/${encodeURIComponent(b.id)}`} className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline">
                    {b.nome}
                    {/* o lápis diz que a ficha se edita (28/10/2026); o Regra 3 só se consulta, então não leva */}
                    {!b.protegido && <Pencil data-icone="editar" className="h-3.5 w-3.5 shrink-0 text-primary-forte" aria-hidden />}
                  </Link>
                </h2>
                {b.subdominios.map((s) => (
                  <p key={s} className="mt-1 break-all text-sm">
                    <a href={enderecoDe(s, dominio)} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                      {enderecoDe(s, dominio)}
                    </a>
                  </p>
                ))}
                {!dominio && <p className="text-[13px] text-muted-foreground">{SEM_DOMINIO}</p>}
                <p className={cn('mt-1 text-sm font-medium', b.situacao === 'ativo' ? 'text-primary-forte' : 'text-destructive')}>{textoDaSituacao(b)}</p>
              </div>
              {!b.protegido && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void entrar(b)}>
                    <LogIn aria-hidden />
                    Entrar no buffet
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
                  {/* padrão-dos-textos: manter (o valor guardado no banco, sem acento) */}
                  {b.situacao === 'em exclusao' ? (
                    <Button size="sm" variant="outline" onClick={() => void mudar(b, 'desfazer-exclusao').catch((e: unknown) => setErro(e instanceof Error ? e.message : String(e)))}>
                      Desfazer exclusão
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setMudanca({ buffet: b, tipo: 'excluir' })}>
                      Excluir
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Confirmacao mudanca={mudanca} aoFechar={() => setMudanca(null)} aoConfirmar={async (texto) => mudanca && mudar(mudanca.buffet, mudanca.tipo, texto)} />
    </>
  );
}

/** Suspender e excluir pedem o nome do buffet digitado. */
function Confirmacao({
  mudanca,
  aoFechar,
  aoConfirmar,
}: {
  mudanca: { buffet: BuffetDaLista; tipo: MudancaDeSituacao } | null;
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
          <DialogTitle>{excluir ? `Excluir o buffet ${mudanca?.buffet.nome}?` : `Suspender o buffet ${mudanca?.buffet.nome}?`}</DialogTitle>
          <DialogDescription>
            {excluir
              ? 'Os dados ficam guardados por 30 dias e depois são apagados. Até lá dá para desfazer.'
              : 'O endereço do buffet deixa de abrir e ninguém de lá consegue entrar. Você ainda pode entrar nele por aqui.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void enviar(e)} className="grid gap-4">
          <Campo rotulo="Digite o nome do buffet para confirmar" value={texto} onChange={(e) => setTexto(e.target.value)} erro={erro || undefined} autoComplete="off" />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={enviando || texto.trim() !== mudanca?.buffet.nome.trim()}>
              {excluir ? 'Excluir' : 'Suspender'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Novo buffet": o nome, o endereço (conferido enquanto digita), o administrador e o catálogo inicial. */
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
  const [subdominio, setSubdominio] = useState('');
  const [conferido, setConferido] = useState<{ nome: string; disponivel: boolean; erro?: string } | null>(null);
  const [adm, setAdm] = useState({ nome: '', email: '', senha: '' });
  const [copiar, setCopiar] = useState(false);
  const [escolhidos, setEscolhidos] = useState<Set<string>>(new Set());
  const [buscaDeProdutos, setBuscaDeProdutos] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const produtos = useQuery({ queryKey: ['plataforma-produtos-do-regra-3'], queryFn: () => plataforma.produtosDoRegra3(), enabled: copiar });

  // o endereço conferido no servidor enquanto digita (um pouco depois da última tecla)
  useEffect(() => {
    const nomeDoEndereco = subdominio.trim().toLowerCase();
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
  }, [subdominio, plataforma]);

  const nomeDoEndereco = subdominio.trim().toLowerCase();
  const doEndereco = conferido?.nome === nomeDoEndereco ? conferido : null;
  const listaDeProdutos = useMemo(() => {
    const termo = normalizarNome(buscaDeProdutos);
    const todos = produtos.data ?? [];
    return termo ? todos.filter((p) => normalizarNome(`${p.nome} ${p.categoria}`).includes(termo)) : todos;
  }, [produtos.data, buscaDeProdutos]);

  function alternar(id: string) {
    setEscolhidos((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const criado = await plataforma.criar({ nome, subdominio: nomeDoEndereco, administrador: adm, produtos: copiar ? [...escolhidos] : [] });
      await aoCriar(criado, adm.email.trim());
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Cabecalho titulo="Novo buffet" />
      <form onSubmit={(e) => void enviar(e)} className="grid max-w-2xl gap-6">
        <section className="cartao grid gap-4 p-5" aria-label="O buffet">
          <Campo rotulo="Nome do buffet" value={nome} onChange={(e) => setNome(e.target.value)} required />
          <Campo
            rotulo="Endereço (subdomínio)"
            value={subdominio}
            onChange={(e) => setSubdominio(e.target.value.toLowerCase())}
            autoComplete="off"
            required
            erro={doEndereco && !doEndereco.disponivel ? doEndereco.erro : undefined}
            dica={nomeDoEndereco ? `${enderecoDe(nomeDoEndereco, dominio)}${doEndereco?.disponivel ? ' (disponível)' : ''}` : undefined}
          />
          {!dominio && <p className="text-[13px] text-muted-foreground">{SEM_DOMINIO}</p>}
        </section>

        <section className="cartao grid gap-4 p-5" aria-label="Administrador do buffet">
          <h2 className="font-semibold">Administrador do buffet</h2>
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

        <section className="cartao grid gap-4 p-5" aria-label="Catálogo inicial">
          <h2 className="font-semibold">Catálogo inicial</h2>
          <div className="grid gap-2" role="radiogroup" aria-label="Catálogo inicial">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="catalogo" checked={!copiar} onChange={() => setCopiar(false)} />
              Começar vazio
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="catalogo" checked={copiar} onChange={() => setCopiar(true)} />
              Copiar produtos do Regra 3
            </label>
          </div>
          {copiar && (
            <div className="grid gap-3">
              <Campo rotulo="Buscar produto" type="search" value={buscaDeProdutos} onChange={(e) => setBuscaDeProdutos(e.target.value)} icone={<Search />} />
              {produtos.isLoading ? (
                <Carregando />
              ) : produtos.isError ? (
                <Alerta>Não foi possível carregar os produtos do Regra 3.</Alerta>
              ) : (
                <>
                {/* marcar ou desmarcar de uma vez os que estão na lista (os da busca, quando há busca) */}
                <CaixaDeSelecao
                  rotulo="Marcar todos"
                  checked={listaDeProdutos.length > 0 && listaDeProdutos.every((p) => escolhidos.has(p.id))}
                  indeterminado={listaDeProdutos.some((p) => escolhidos.has(p.id)) && !listaDeProdutos.every((p) => escolhidos.has(p.id))}
                  disabled={listaDeProdutos.length === 0}
                  onChange={() =>
                    setEscolhidos((atual) => {
                      const todos = listaDeProdutos.every((p) => atual.has(p.id));
                      const novo = new Set(atual);
                      for (const p of listaDeProdutos) {
                        if (todos) novo.delete(p.id);
                        else novo.add(p.id);
                      }
                      return novo;
                    })
                  }
                />
                <ul className="grid max-h-80 gap-2 overflow-y-auto" aria-label="Produtos do Regra 3">
                  {listaDeProdutos.map((p) => (
                    <li key={p.id}>
                      <CaixaDeSelecao checked={escolhidos.has(p.id)} onChange={() => alternar(p.id)} rotulo={`${p.nome} (${p.categoria})`} />
                    </li>
                  ))}
                </ul>
                </>
              )}
              <p className="text-sm">{escolhidos.size === 1 ? '1 produto escolhido' : `${escolhidos.size} produtos escolhidos`}</p>
            </div>
          )}
        </section>

        {erro && <Alerta>{erro}</Alerta>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={enviando || (!!doEndereco && !doEndereco.disponivel) || (copiar && escolhidos.size === 0)}>
            Criar buffet
          </Button>
          <Button type="button" variant="outline" onClick={aoCancelar}>
            Cancelar
          </Button>
        </div>
      </form>
    </>
  );
}

/** O aviso no topo do ADM quando esta aba está em outro buffet, com a volta ao Regra 3. */
export function AvisoDaPlataforma({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const { dentroDoBuffet } = useSessaoAdm();
  const [erro, setErro] = useState('');
  if (!dentroDoBuffet) return null;
  async function voltar() {
    try {
      await plataforma.voltar();
      window.location.assign(`${prefixoDaLoja(window.location.pathname)}/adm/outros-buffets`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    // amarelo com texto escuro (pedido da dona de 28/10/2026, antes era vermelho): legível no modo claro e no escuro
    <div role="status" data-aviso-da-plataforma className="sticky top-16 z-30 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-[#FDE047] px-4 py-2 text-sm font-medium text-[#1C1917] print:hidden">
      <span>Você está no buffet {dentroDoBuffet.nome} como administradora da plataforma</span>
      <Button size="sm" variant="outline" className="text-foreground" onClick={() => void voltar()}>
        Voltar ao Regra 3
      </Button>
      {erro && <span>{erro}</span>}
    </div>
  );
}
