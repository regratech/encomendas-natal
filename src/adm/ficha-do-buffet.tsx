/**
 * A ficha do buffet na aba "Outros buffets" (pedido da dona de 28/10/2026: "quando eu clico no buffet preciso ver as
 * informações do cadastro que fiz dele, para poder editar a senha etc."). Abre ao clicar no nome do buffet na lista:
 * o nome, o endereço (muda junto com o nome desde 06/11/2026), a situação com as datas e os
 * administradores do buffet (nome, e-mail, ativo, criado em). A dona muda o nome do buffet, o nome e o e-mail de cada
 * administrador, redefine a senha (a senha temporária que ela passa a ele), desativa ou reativa e adiciona outro
 * administrador. Tudo conferido e registrado no servidor. O Regra 3 abre só para ver.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, UserRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useHref, useParams } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Voltar } from '@/componentes/voltar';
import { textoDoLinkNovo } from '@/dados/link-novo';
import type { AdministradorDaFicha, FichaDoBuffet as Ficha, Plataforma } from '@/dados/plataforma';
import { nomeDaLojaDoNome } from '@/dominio/endereco-da-loja';
import { MINIMO_DA_SENHA } from '@/dominio/usuarios';
import { cn } from '@/lib/utils';
import { CAMINHO_DAS_LOJAS, CHAVE_DOS_BUFFETS, dataCurta, enderecoDe, PASSE_A_SENHA, plataformaPadrao, textoDaSituacao } from './outros-buffets';

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));
const senhaPassada = (email: string) => `Passe ao administrador o e-mail ${email} e a senha temporária.`;

/** `/adm/geral/lojas/:id`. */
export function FichaDoBuffet({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const { outrosBuffets, carregando } = useSessaoAdm();
  const { id = '' } = useParams();
  if (!outrosBuffets) return carregando ? <Carregando /> : <Alerta className="mt-8">Você não tem acesso a esta área.</Alerta>;
  return <Conteudo plataforma={plataforma} id={id} />;
}

function Conteudo({ plataforma, id }: { plataforma: Plataforma; id: string }) {
  const chave = ['plataforma-ficha', id];
  const consulta = useQuery({ queryKey: chave, queryFn: () => plataforma.ficha(id) });
  const cliente = useQueryClient();
  const [aviso, setAviso] = useState('');
  // o endereço abre a vitrine com a conta do Regra 3 dentro (09/11/2026), como na lista de Outros buffets
  const vitrine = useHref(`${CAMINHO_DAS_LOJAS}/${encodeURIComponent(id)}/vitrine`);

  if (consulta.isLoading) return <Carregando />;
  if (consulta.isError || !consulta.data)
    return (
      <>
        <Voltar destino={CAMINHO_DAS_LOJAS} className="mt-8" />
        <Alerta className="mt-4">{consulta.error ? mensagem(consulta.error) : 'Loja não encontrada.'}</Alerta>
      </>
    );
  const { ficha } = consulta.data;
  const so = ficha.protegido === true;

  /** Guarda a ficha que o servidor devolveu e atualiza a lista dos buffets. */
  async function atualizar(resposta: Promise<{ ficha: Ficha; dominio: string | null }>, avisoDepois = '') {
    const nova = await resposta;
    cliente.setQueryData(chave, nova);
    setAviso(avisoDepois);
    await cliente.invalidateQueries({ queryKey: CHAVE_DOS_BUFFETS });
  }

  return (
    <>
      <Voltar destino={CAMINHO_DAS_LOJAS} className="mt-8" />
      <Cabecalho titulo={ficha.nome} />
      {aviso && (
        <Alerta tipo="info" className="mb-4">
          {aviso}
        </Alerta>
      )}
      <div className="grid max-w-2xl gap-6">
        <section className="cartao grid gap-4 p-5" aria-label="A loja">
          {!so && <NomeDoBuffet nome={ficha.nome} subdominio={ficha.subdominios[0]} aoSalvar={(nome) => atualizar(plataforma.renomear(ficha.id, nome))} />}
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="font-medium">Endereço</dt>
              {ficha.subdominios.map((s) => (
                <dd key={s} className="break-all">
                  {/* padrão-dos-textos: manter (o valor guardado no banco, sem acento) */}
                  <a href={so || ficha.situacao === 'em exclusao' ? enderecoDe(s) : vitrine} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                    {enderecoDe(s)}
                  </a>
                </dd>
              ))}
            </div>
            <div>
              <dt className="font-medium">Situação</dt>
              <dd className={cn('font-medium', ficha.situacao === 'ativo' ? 'text-primary-forte' : 'text-destructive')}>{textoDaSituacao(ficha)}</dd>
              {ficha.situacao === 'suspenso' && ficha.suspensoEm && <dd>Suspenso em {dataCurta(ficha.suspensoEm)}</dd>}
            </div>
            {ficha.criadoEm && (
              <div>
                <dt className="font-medium">Criado em</dt>
                <dd>{dataCurta(ficha.criadoEm)}</dd>
              </div>
            )}
          </dl>
        </section>

        <section className="grid gap-3" aria-label="Administradores da loja">
          <h2 className="font-semibold">Administradores da loja</h2>
          {ficha.administradores.length === 0 && <p className="text-sm text-muted-foreground">Nenhum administrador.</p>}
          <ul className="grid gap-3">
            {ficha.administradores.map((a) => (
              <li key={a.id} aria-label={a.nome || a.email} className={cn('cartao grid gap-3 p-4 text-sm', !a.ativo && 'opacity-75')}>
                {so ? (
                  <Administrador administrador={a} />
                ) : (
                  <AdministradorEditavel
                    administrador={a}
                    aoSalvar={(dados) => atualizar(plataforma.salvarAdministrador(ficha.id, a.id, dados))}
                    aoRedefinir={(senha) => atualizar(plataforma.redefinirSenha(ficha.id, a.id, senha), `Senha redefinida. ${senhaPassada(a.email)}`)}
                    aoEnviarLink={() => atualizar(plataforma.enviarLinkDeSenha(ficha.id, a.id), `Link enviado para ${a.email}.`)}
                    aoAtivar={(ativo) => atualizar(plataforma.ativarAdministrador(ficha.id, a.id, ativo))}
                  />
                )}
              </li>
            ))}
          </ul>
          {!so && (
            <NovoAdministrador
              aoAdicionar={(dados) => atualizar(plataforma.adicionarAdministrador(ficha.id, dados), `Administrador adicionado. ${senhaPassada(dados.email.trim())}`)}
            />
          )}
        </section>
      </div>
    </>
  );
}

/**
 * O nome do buffet, com o próprio "Salvar". O link muda junto com o nome (06/11/2026, a mesma regra da criação): antes
 * de salvar um nome que muda o link, a confirmação mostra o link novo. Quem confere se o link serve é o servidor.
 */
function NomeDoBuffet({ nome, subdominio, aoSalvar }: { nome: string; subdominio: string | undefined; aoSalvar(nome: string): Promise<void> }) {
  const [valor, setValor] = useState(nome);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  /** O link novo esperando a confirmação. */
  const [linkNovo, setLinkNovo] = useState('');
  useEffect(() => setValor(nome), [nome]);
  async function salvar() {
    setErro('');
    setSalvando(true);
    try {
      await aoSalvar(valor);
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setSalvando(false);
      setLinkNovo('');
    }
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    const novo = nomeDaLojaDoNome(valor);
    if (novo && novo !== subdominio) return setLinkNovo(enderecoDe(novo));
    void salvar();
  }
  return (
    <form onSubmit={enviar} className="grid gap-3">
      <Campo rotulo="Nome da loja" value={valor} onChange={(e) => setValor(e.target.value)} erro={erro || undefined} required />
      <Button type="submit" className="w-fit" disabled={salvando || !valor.trim() || valor.trim() === nome}>
        {salvando ? 'Salvando…' : 'Salvar'}
      </Button>
      <Dialog open={!!linkNovo} onOpenChange={(aberta) => !aberta && !salvando && setLinkNovo('')}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Nome da loja</DialogTitle>
            <DialogDescription>{linkNovo && textoDoLinkNovo(linkNovo)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLinkNovo('')} disabled={salvando}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void salvar()} disabled={salvando}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

/** Situação e data de criação do administrador. */
function Detalhes({ administrador: a }: { administrador: AdministradorDaFicha }) {
  return (
    <p className="text-muted-foreground">
      {a.ativo ? 'Ativo' : 'Desativado'}
      {a.criadoEm && `. Criado em ${dataCurta(a.criadoEm)}`}
    </p>
  );
}

/** O administrador só para ver (Regra 3). */
function Administrador({ administrador: a }: { administrador: AdministradorDaFicha }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/60 text-primary-forte">
        <UserRound className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        {a.nome && <p className="break-words font-semibold">{a.nome}</p>}
        <p className="break-all">{a.email}</p>
        <Detalhes administrador={a} />
      </div>
    </div>
  );
}

function AdministradorEditavel({
  administrador: a,
  aoSalvar,
  aoRedefinir,
  aoEnviarLink,
  aoAtivar,
}: {
  administrador: AdministradorDaFicha;
  aoSalvar(dados: { nome: string; email: string }): Promise<void>;
  aoRedefinir(senha: string): Promise<void>;
  /** O link por e-mail para criar a própria senha (29/10/2026); a senha temporária fica como reserva. */
  aoEnviarLink(): Promise<void>;
  aoAtivar(ativo: boolean): Promise<void>;
}) {
  const [dados, setDados] = useState({ nome: a.nome, email: a.email });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [senhaAberta, setSenhaAberta] = useState(false);
  const [aDesativar, setADesativar] = useState(false);
  useEffect(() => setDados({ nome: a.nome, email: a.email }), [a.nome, a.email]);
  const mudou = dados.nome.trim() !== a.nome || dados.email.trim().toLowerCase() !== a.email;
  const titulo = a.nome || a.email;

  async function tentar(tarefa: () => Promise<void>) {
    setErro('');
    setSalvando(true);
    try {
      await tarefa();
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void tentar(() => aoSalvar({ nome: dados.nome, email: dados.email }));
        }}
        className="grid gap-3"
      >
        <Campo rotulo="Nome do administrador" value={dados.nome} onChange={(e) => setDados({ ...dados, nome: e.target.value })} required />
        <Campo rotulo="E-mail do administrador" type="email" value={dados.email} onChange={(e) => setDados({ ...dados, email: e.target.value })} required />
        <Detalhes administrador={a} />
        {erro && <Alerta>{erro}</Alerta>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={salvando || !mudou || !dados.nome.trim() || !dados.email.trim()}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
          <Button type="button" variant="outline" size="sm" aria-label={`Redefinir senha de ${titulo}`} onClick={() => setSenhaAberta(true)}>
            Redefinir senha
          </Button>
          <Button type="button" variant="outline" size="sm" aria-label={`Enviar link de senha para ${titulo}`} disabled={salvando} onClick={() => void tentar(aoEnviarLink)}>
            Enviar link por e-mail
          </Button>
          {a.ativo ? (
            <Button type="button" variant="outline" size="sm" aria-label={`Desativar ${titulo}`} onClick={() => setADesativar(true)}>
              Desativar
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" aria-label={`Reativar ${titulo}`} disabled={salvando} onClick={() => void tentar(() => aoAtivar(true))}>
              Reativar
            </Button>
          )}
        </div>
      </form>

      <JanelaDaSenha aberta={senhaAberta} titulo={titulo} aoFechar={() => setSenhaAberta(false)} aoRedefinir={aoRedefinir} />

      <Dialog open={aDesativar} onOpenChange={(o) => !o && setADesativar(false)}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Desativar {titulo}?</DialogTitle>
            <DialogDescription>A pessoa perde o acesso ao sistema. É possível reativá-la depois.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setADesativar(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={salvando} onClick={() => void tentar(() => aoAtivar(false)).then(() => setADesativar(false))}>
              Desativar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Redefinir senha": a senha temporária que a dona digita e passa ao administrador. */
function JanelaDaSenha({ aberta, titulo, aoFechar, aoRedefinir }: { aberta: boolean; titulo: string; aoFechar(): void; aoRedefinir(senha: string): Promise<void> }) {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    setSenha('');
    setErro('');
  }, [aberta]);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      await aoRedefinir(senha);
      aoFechar();
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <Dialog open={aberta} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent>
        <DialogHeader className="pr-6">
          <DialogTitle>Redefinir senha de {titulo}</DialogTitle>
          <DialogDescription>{PASSE_A_SENHA}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void enviar(e)} className="grid gap-4">
          <Campo rotulo="Senha temporária" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="off" required minLength={MINIMO_DA_SENHA} erro={erro || undefined} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={enviando || senha.length < MINIMO_DA_SENHA}>
              Redefinir senha
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Adicionar administrador": os mesmos campos do primeiro administrador (na criação do buffet). */
function NovoAdministrador({ aoAdicionar }: { aoAdicionar(dados: { nome: string; email: string; senha: string }): Promise<void> }) {
  const [aberto, setAberto] = useState(false);
  const [adm, setAdm] = useState({ nome: '', email: '', senha: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  if (!aberto)
    return (
      <Button variant="outline" className="w-fit" onClick={() => (setAdm({ nome: '', email: '', senha: '' }), setErro(''), setAberto(true))}>
        <Plus aria-hidden />
        Adicionar administrador
      </Button>
    );
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      await aoAdicionar(adm);
      setAberto(false);
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <form onSubmit={(e) => void enviar(e)} className="cartao grid gap-4 p-5" aria-label="Adicionar administrador">
      <Campo rotulo="Nome do administrador" value={adm.nome} onChange={(e) => setAdm({ ...adm, nome: e.target.value })} required />
      <Campo rotulo="E-mail do administrador" type="email" value={adm.email} onChange={(e) => setAdm({ ...adm, email: e.target.value })} required />
      <Campo rotulo="Senha temporária" value={adm.senha} onChange={(e) => setAdm({ ...adm, senha: e.target.value })} autoComplete="off" required minLength={MINIMO_DA_SENHA} />
      <p className="text-sm text-muted-foreground">{PASSE_A_SENHA}</p>
      {erro && <Alerta>{erro}</Alerta>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={enviando}>
          Adicionar administrador
        </Button>
        <Button type="button" variant="outline" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
