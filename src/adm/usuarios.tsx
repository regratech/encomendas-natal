import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CorpoDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { ArrowLeft, AtSign, Bike, ChefHat, Pencil, Phone, Plus, UserRound, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState, type FormEvent } from 'react';
import { CadastroDosEntregadores, FormularioDoEntregador } from '@/adm/entregadores';
import { Campo } from '@/componentes/campo';
import { ConectarGoogle } from '@/componentes/entrar-com-google';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Voltar } from '@/componentes/voltar';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useUsuarios } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import type { DadosDoEntregador } from '@/dominio/entregadores';
import { DEPARTAMENTOS, errosDaConta, MINIMO_DA_SENHA, NOME_DO_DEPARTAMENTO, type DadosDaConta, type ErrosDaConta, type ContaDaEquipe, type PerfilDaEquipe } from '@/dominio/usuarios';
import { ErroDeAcesso } from '@/dominio/erros';
import { AREAS } from '@/dominio/permissoes';
import { cn } from '@/lib/utils';

/** O cadastro (ou a edição) de uma conta da Cozinha: nome, contato e o acesso (e-mail e senha). */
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
      <Campo rotulo="E-mail" type="email" value={login} erro={erros.login} autoCapitalize="none" autoComplete="off" onChange={(e) => setLogin(e.target.value)} />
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

/** Onde fica o cadastro dos entregadores, com o acesso de cada um: em Configurações › Acessos da Equipe (14/10/2026). */
export const CAMINHO_DOS_ENTREGADORES = '/adm/configuracoes/acessos';

/** Onde ficam os acessos da equipe: dentro de Configurações. */
export const CAMINHO_DOS_ACESSOS = AREAS.usuarios;

const contagemDeAcessos = (n: number) => (n === 0 ? 'Nenhum Acesso' : n === 1 ? '1 Acesso' : `${n} Acessos`);

const TIPOS_DO_NOVO_ACESSO: { perfil: PerfilDaEquipe; nome: string; descricao: string; Icone: typeof ChefHat }[] = [
  { perfil: 'cozinha', nome: 'Cozinha', descricao: 'Vê as Comandas e Faz as Etapas.', Icone: ChefHat },
  { perfil: 'entregador', nome: 'Entregador', descricao: 'Vê as Próprias Entregas no Celular.', Icone: Bike },
];

/**
 * "Novo Acesso" (rodada 5, 15/10/2026): um botão só na página. A janela pergunta primeiro o tipo (Cozinha ou
 * Entregador) e depois mostra só os campos daquele perfil: na Cozinha, os da conta (nome, contato, e-mail e senha); no
 * Entregador, o cadastro inteiro dele (nome, telefones, do buffet ou particular, veículo de costume, observações, ativo)
 * com o e-mail e a senha obrigatórios. O servidor confere o e-mail (não pode ser de outra conta) e cria o acesso no
 * Supabase com o papel certo.
 */
function JanelaNovoAcesso({ aberta, aoFechar, membros }: { aberta: boolean; aoFechar(): void; membros: ContaDaEquipe[] }) {
  const { usuarios, entregadores } = useRepositorios();
  const consultas = useQueryClient();
  const [tipo, setTipo] = useState<PerfilDaEquipe | null>(null);
  const atualizar = () => {
    for (const chave of ['usuarios', 'entregadores', 'entregador']) void consultas.invalidateQueries({ queryKey: [chave] });
  };
  const daCozinha = useMutation({ mutationFn: (d: DadosDaConta) => usuarios.salvar(d), onSuccess: atualizar });
  const doEntregador = useMutation({ mutationFn: (d: DadosDoEntregador) => entregadores.salvar(d), onSuccess: atualizar });
  const fechar = () => {
    setTipo(null);
    daCozinha.reset();
    doEntregador.reset();
    aoFechar();
  };
  const escolhido = TIPOS_DO_NOVO_ACESSO.find((t) => t.perfil === tipo);

  return (
    <Dialog open={aberta} onOpenChange={(o) => !o && fechar()}>
      <DialogContent aria-describedby={undefined} className={cn('max-h-[calc(100dvh-2rem)] overflow-y-auto', tipo === 'entregador' && 'max-w-xl')}>
        <DialogHeader className="pr-6">
          <DialogTitle>Novo Acesso</DialogTitle>
          {escolhido && <p className="text-sm text-muted-foreground">{escolhido.nome}</p>}
        </DialogHeader>
        {!tipo ? (
          <fieldset className="grid gap-3">
            <legend className="sobretitulo mb-3">Que Tipo de Acesso?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {TIPOS_DO_NOVO_ACESSO.map(({ perfil, nome, descricao, Icone }) => (
                <button
                  key={perfil}
                  type="button"
                  onClick={() => setTipo(perfil)}
                  className="cartao grid justify-items-start gap-1.5 p-4 text-left text-sm transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Icone className="h-5 w-5 text-primary-forte" aria-hidden />
                  <span className="font-semibold">{nome}</span>
                  <span className="text-muted-foreground">{descricao}</span>
                </button>
              ))}
            </div>
          </fieldset>
        ) : (
          <div className="grid gap-4">
            <Button type="button" variant="ghost" size="sm" className="-ml-2 w-fit" onClick={() => (daCozinha.reset(), doEntregador.reset(), setTipo(null))}>
              <ArrowLeft aria-hidden />
              Trocar o Tipo
            </Button>
            {tipo === 'cozinha' ? (
              <FormularioDoMembro
                outros={membros}
                salvando={daCozinha.isPending}
                erro={daCozinha.isError ? mensagemDoErro(daCozinha.error) : undefined}
                aoCancelar={fechar}
                aoSalvar={(d) => daCozinha.mutate(d, { onSuccess: fechar })}
              />
            ) : (
              <FormularioDoEntregador
                novoAcesso
                salvando={doEntregador.isPending}
                erro={doEntregador.isError ? mensagemDoErro(doEntregador.error) : undefined}
                aoCancelar={fechar}
                aoSalvar={(d) => doEntregador.mutate(d, { onSuccess: fechar })}
              />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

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
 * cria), edita, redefine a senha e desativa; conta desativada não entra mais. Na Entrega fica o cadastro dos
 * entregadores (os dados e o acesso de cada um; saiu de Entregas em 14/10/2026): uma conta só por pessoa.
 * As contas não são apagadas, para os pedidos já atribuídos continuarem mostrando o nome de quem levou.
 */
export function Usuarios() {
  const { usuarios } = useRepositorios();
  const consultas = useQueryClient();
  const lista = useUsuarios();
  // `null` = fechado; senão, a conta da Cozinha em edição. O cadastro novo é pelo "Novo Acesso" (rodada 5).
  const [aberto, setAberto] = useState<ContaDaEquipe | null>(null);
  const [novo, setNovo] = useState(false);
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
  const emEdicao = aberto ?? undefined;

  return (
    <>
      <Voltar destino="/adm/configuracoes" className="mt-8" />
      <h1 className="mt-3 text-[26px] font-semibold leading-tight sm:text-[30px]">Acessos da Equipe</h1>
      <p className="mb-4 mt-1.5 max-w-2xl text-sm text-muted-foreground">
        Os Responsáveis por Cada Departamento. O Administrador Cria o E-mail e a Senha de Cada Pessoa, e É com Eles que Ela Entra na Própria Tela.
      </p>
      <Button className="mb-6 w-fit" onClick={() => setNovo(true)}>
        <Plus aria-hidden />
        Novo Acesso
      </Button>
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
                </div>
                {d === 'entregador' ? (
                  // o cadastro dos entregadores (dados e acesso de cada um) fica aqui desde 14/10/2026
                  <div id="entregadores" className="grid gap-3">
                    <p className="-mt-1 text-[13px] text-muted-foreground">Quem Leva as Entregas, do Buffet ou Particular, com os Contatos e o Acesso à Tela do Entregador.</p>
                    <CadastroDosEntregadores />
                  </div>
                ) : doDepartamento.length === 0 ? (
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
                          <Button variant="ghost" size="icon" aria-label={`Editar ${m.nome}`} onClick={() => (salvar.reset(), setAberto(m))}>
                            <Pencil aria-hidden />
                          </Button>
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
            <DialogTitle>Editar Acesso</DialogTitle>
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

      <JanelaNovoAcesso aberta={novo} aoFechar={() => setNovo(false)} membros={membros} />

      {/* o acesso do próprio administrador: conectar a conta Google (rodada 5) */}
      <div className="mt-10">
        <h2 className="mb-3 border-b border-border/80 pb-2 font-titulo text-lg font-semibold">Seu Acesso</h2>
        <ConectarGoogle tipo="adm" />
      </div>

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
