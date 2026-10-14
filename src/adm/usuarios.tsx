import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CorpoDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { AtSign, Bike, Pencil, Phone, Plus, UserRound, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Voltar } from '@/componentes/voltar';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useUsuarios } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import { DEPARTAMENTOS, errosDaConta, MINIMO_DA_SENHA, NOME_DO_DEPARTAMENTO, type DadosDaConta, type ErrosDaConta, type ContaDaEquipe, type PerfilDaEquipe } from '@/dominio/usuarios';
import { ErroDeAcesso } from '@/dominio/erros';
import { AREAS } from '@/dominio/permissoes';
import { cn } from '@/lib/utils';

function FormularioDoMembro(props: {
  inicial?: ContaDaEquipe;
  outros: ContaDaEquipe[];
  salvando: boolean;
  erro?: string;
  aoSalvar(d: DadosDaConta): void;
  aoCancelar(): void;
}) {
  const { inicial, outros, salvando, erro, aoSalvar, aoCancelar } = props;
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [contato, setContato] = useState(inicial?.contato ?? '');
  const [login, setLogin] = useState(inicial?.login ?? '');
  // os acessos novos daqui são da Cozinha; a conta que já existe fica com o perfil dela
  const perfil: PerfilDaEquipe = inicial?.perfil ?? 'cozinha';
  const [senha, setSenha] = useState('');
  const [erros, setErros] = useState<ErrosDaConta>({});

  function enviar(e: FormEvent) {
    e.preventDefault();
    const dados: DadosDaConta = { ...(inicial && { id: inicial.id }), nome, contato, login, perfil, ...(senha && { senha }) };
    const novos = errosDaConta(dados, outros);
    setErros(novos);
    if (Object.keys(novos).length === 0) aoSalvar(dados);
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <Campo rotulo="Nome" value={nome} erro={erros.nome} autoComplete="off" onChange={(e) => setNome(e.target.value)} />
      <Campo
        rotulo="Contato"
        value={contato}
        erro={erros.contato}
        type="tel"
        inputMode="tel"
        className="numeros"
        placeholder="(11) 91234-5678"
        autoComplete="off"
        onChange={(e) => setContato(mascararTelefone(e.target.value))}
      />
      <p className="-mb-1 text-[13px] text-muted-foreground">O E-mail e a Senha Abaixo São o Acesso Desta Pessoa à Tela Dela.</p>
      <Campo rotulo="E-mail ou Usuário" value={login} erro={erros.login} autoCapitalize="none" autoComplete="off" onChange={(e) => setLogin(e.target.value)} />
      <Campo
        rotulo={inicial ? 'Nova Senha' : 'Senha'}
        type="password"
        value={senha}
        erro={erros.senha}
        autoComplete="new-password"
        placeholder={inicial ? 'Em Branco, a Senha Continua a Mesma' : `Use pelo Menos ${MINIMO_DA_SENHA} Caracteres`}
        onChange={(e) => setSenha(e.target.value)}
      />
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={salvando}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

const mensagemDoErro = (erro: unknown) => (erro instanceof ErroDeAcesso ? erro.message : 'Não Foi Possível Salvar.');

/** Onde fica o cadastro dos entregadores, com o acesso de cada um: na página Entregas. */
export const CAMINHO_DOS_ENTREGADORES = '/adm/entregas?entregadores=1';

/** Onde ficam os acessos da equipe: dentro de Configurações. */
export const CAMINHO_DOS_ACESSOS = AREAS.usuarios;

const contagemDeAcessos = (n: number) => (n === 0 ? 'Nenhum Acesso' : n === 1 ? '1 Acesso' : `${n} Acessos`);

/**
 * Configurações › Acessos Da Equipe: o resumo por departamento (Cozinha e Entrega) e o caminho para a página onde o
 * administrador cria o e-mail e a senha de cada responsável.
 */
export function SecaoAcessosDaEquipe() {
  const lista = useUsuarios();
  const ativos = (lista.data ?? []).filter((m) => m.ativo);
  return (
    <SecaoDeConfiguracao
      titulo="Acessos da Equipe"
      icone={Users}
      descricao="Os Responsáveis por Cada Departamento. O Administrador Cria o E-mail e a Senha que Dão Acesso à Tela de Cada Um."
    >
      {() => (
        <CorpoDaSecao>
      {lista.isError ? (
        <Alerta className="mb-0">Não Foi Possível Carregar os Acessos.</Alerta>
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {DEPARTAMENTOS.map((d) => (
            <div key={d} className="rounded-md border border-border/80 px-3 py-2">
              <dt className="sobretitulo">{NOME_DO_DEPARTAMENTO[d]}</dt>
              <dd className="numeros mt-0.5 font-semibold">{lista.isLoading ? '…' : contagemDeAcessos(ativos.filter((m) => m.perfil === d).length)}</dd>
            </div>
          ))}
        </dl>
      )}
      <Link
        to={CAMINHO_DOS_ACESSOS}
        className="w-fit text-sm font-semibold text-primary-forte underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Gerenciar Acessos
      </Link>
        </CorpoDaSecao>
      )}
    </SecaoDeConfiguracao>
  );
}

/**
 * `/adm/configuracoes/acessos` (Configurações › Acessos Da Equipe): as contas de quem trabalha no buffet, separadas por
 * departamento (Cozinha e Entrega). Na Cozinha, o administrador cadastra (sempre com o e-mail e a senha que ele mesmo
 * cria), edita, redefine a senha e desativa; conta desativada não entra mais. Na Entrega aparecem os mesmos acessos do
 * cadastro dos entregadores (Entregas › Entregadores), que é onde eles são criados e mudados: uma conta só por pessoa.
 * As contas não são apagadas, para os pedidos já atribuídos continuarem mostrando o nome de quem levou.
 */
export function Usuarios() {
  const { usuarios } = useRepositorios();
  const consultas = useQueryClient();
  const lista = useUsuarios();
  // `null` = fechado; `'novo'` = cadastro (da Cozinha); senão, a conta em edição.
  const [aberto, setAberto] = useState<ContaDaEquipe | 'novo' | null>(null);
  const [aDesativar, setADesativar] = useState<ContaDaEquipe | null>(null);
  const atualizar = () => {
    void consultas.invalidateQueries({ queryKey: ['usuarios'] });
    // desativar tira o acesso do entregador na hora
    void consultas.invalidateQueries({ queryKey: ['entregador'] });
  };
  const salvar = useMutation({ mutationFn: (d: DadosDaConta) => usuarios.salvar(d), onSuccess: atualizar });
  const ativar = useMutation({
    mutationFn: ({ membro, ativo }: { membro: ContaDaEquipe; ativo: boolean }) =>
      usuarios.salvar({ id: membro.id, nome: membro.nome, contato: membro.contato, login: membro.login, perfil: membro.perfil, ativo }),
    onSuccess: atualizar,
  });
  const membros = lista.data ?? [];
  const emEdicao = aberto && aberto !== 'novo' ? aberto : undefined;

  return (
    <>
      <Voltar destino="/adm/configuracoes" className="mt-8" />
      <h1 className="mt-3 text-[26px] font-semibold leading-tight sm:text-[30px]">Acessos da Equipe</h1>
      <p className="mb-6 mt-1.5 max-w-2xl text-sm text-muted-foreground">
        Os Responsáveis por Cada Departamento. O Administrador Cria o E-mail e a Senha de Cada Pessoa, e É com Eles que Ela Entra na Própria Tela.
      </p>
      {ativar.isError && <Alerta>{mensagemDoErro(ativar.error)}</Alerta>}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta>Não Foi Possível Carregar os Usuários.</Alerta>
      ) : (
        <div className="grid gap-7">
          {DEPARTAMENTOS.map((d) => {
            const doDepartamento = membros.filter((m) => m.perfil === d);
            const nome = NOME_DO_DEPARTAMENTO[d];
            return (
              <section key={d} aria-label={nome}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/80 pb-2">
                  <h2 className="flex items-baseline gap-2 font-titulo text-lg font-semibold">
                    {nome}
                    <span className="numeros text-[13px] font-normal text-muted-foreground">{contagemDeAcessos(doDepartamento.length)}</span>
                  </h2>
                  {d === 'entregador' ? (
                    <Button asChild variant="outline" size="sm">
                      <Link to={CAMINHO_DOS_ENTREGADORES}>
                        <Bike aria-hidden />
                        Gerenciar em Entregadores
                      </Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" aria-label={`Novo Acesso: ${nome}`} onClick={() => (salvar.reset(), setAberto('novo'))}>
                      <Plus aria-hidden />
                      Novo Acesso
                    </Button>
                  )}
                </div>
                {d === 'entregador' && (
                  <p className="-mt-1 mb-3 text-[13px] text-muted-foreground">Os Acessos da Entrega São Criados e Mudados no Cadastro dos Entregadores, com os Dados de Cada Um.</p>
                )}
                {doDepartamento.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum Acesso Neste Departamento Ainda.</p>
                ) : (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {doDepartamento.map((m) => (
                      <li key={m.id} aria-label={m.nome} className={cn('cartao grid gap-2.5 p-4 text-sm', !m.ativo && 'opacity-75')}>
                        <div className="flex items-start gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/60 text-primary-forte">
                            <UserRound className="h-5 w-5" aria-hidden />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-semibold">{m.nome}</p>
                            {!m.ativo && <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Desativado</span>}
                          </div>
                          {d !== 'entregador' && (
                            <Button variant="ghost" size="icon" aria-label={`Editar ${m.nome}`} onClick={() => (salvar.reset(), setAberto(m))}>
                              <Pencil aria-hidden />
                            </Button>
                          )}
                        </div>
                        <div className="grid gap-1 text-muted-foreground">
                          <p className="flex min-w-0 items-center gap-1.5">
                            <AtSign className="h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span className="min-w-0 break-all">{m.login}</span>
                          </p>
                          <p className="numeros flex items-center gap-1.5">
                            <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                            {m.contato}
                          </p>
                        </div>
                        {d !== 'entregador' && (
                        <div className="flex flex-wrap gap-2">
                          <Button variant="outline" size="sm" aria-label={`Redefinir Senha de ${m.nome}`} onClick={() => (salvar.reset(), setAberto(m))}>
                            Redefinir Senha
                          </Button>
                          {m.ativo ? (
                            <Button variant="outline" size="sm" aria-label={`Desativar ${m.nome}`} onClick={() => (ativar.reset(), setADesativar(m))}>
                              Desativar
                            </Button>
                          ) : (
                            <Button variant="outline" size="sm" aria-label={`Reativar ${m.nome}`} disabled={ativar.isPending} onClick={() => ativar.mutate({ membro: m, ativo: true })}>
                              Reativar
                            </Button>
                          )}
                        </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={aberto !== null} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader className="pr-6">
            <DialogTitle>{emEdicao ? 'Editar Acesso' : 'Novo Acesso'}</DialogTitle>
          </DialogHeader>
          {aberto && (
            <FormularioDoMembro
              inicial={emEdicao}
              outros={membros}
              salvando={salvar.isPending}
              erro={salvar.isError ? mensagemDoErro(salvar.error) : undefined}
              aoCancelar={() => setAberto(null)}
              aoSalvar={(d) => salvar.mutate(d, { onSuccess: () => setAberto(null) })}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!aDesativar} onOpenChange={(o) => !o && setADesativar(null)}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Desativar {aDesativar?.nome}?</DialogTitle>
            <DialogDescription>A Pessoa Não Entra Mais no Sistema. Dá para Reativar Depois.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setADesativar(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={ativar.isPending} onClick={() => aDesativar && ativar.mutate({ membro: aDesativar, ativo: false }, { onSuccess: () => setADesativar(null) })}>
              Desativar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
