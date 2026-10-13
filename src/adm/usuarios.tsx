import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AtSign, Pencil, Phone, UserRound, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useUsuarios } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import { errosDaConta, MINIMO_DA_SENHA, NOME_DO_PERFIL, PERFIS_DA_EQUIPE, type DadosDaConta, type ErrosDaConta, type ContaDaEquipe, type PerfilDaEquipe } from '@/dominio/usuarios';
import { ErroDeAcesso } from '@/dominio/erros';
import { cn } from '@/lib/utils';

function FormularioDoMembro(props: { inicial?: ContaDaEquipe; outros: ContaDaEquipe[]; salvando: boolean; erro?: string; aoSalvar(d: DadosDaConta): void; aoCancelar(): void }) {
  const { inicial, outros, salvando, erro, aoSalvar, aoCancelar } = props;
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [contato, setContato] = useState(inicial?.contato ?? '');
  const [login, setLogin] = useState(inicial?.login ?? '');
  const [perfil, setPerfil] = useState<PerfilDaEquipe>(inicial?.perfil ?? 'entregador');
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
      <div className="space-y-1.5">
        <Label htmlFor="perfil-do-membro">Perfil</Label>
        <Seletor id="perfil-do-membro" value={perfil} onChange={(e) => setPerfil(e.target.value as PerfilDaEquipe)}>
          {PERFIS_DA_EQUIPE.map((p) => (
            <option key={p} value={p}>
              {NOME_DO_PERFIL[p]}
            </option>
          ))}
        </Seletor>
      </div>
      <Campo rotulo="E-mail Ou Usuário" value={login} erro={erros.login} autoCapitalize="none" autoComplete="off" onChange={(e) => setLogin(e.target.value)} />
      <Campo
        rotulo={inicial ? 'Nova Senha' : 'Senha'}
        type="password"
        value={senha}
        erro={erros.senha}
        autoComplete="new-password"
        placeholder={inicial ? 'Em Branco, A Senha Continua A Mesma' : `Use Pelo Menos ${MINIMO_DA_SENHA} Caracteres`}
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

/**
 * `/adm/usuarios`: as contas de quem trabalha no buffet (Entregador e Cozinha). O administrador cadastra, edita, redefine
 * a senha e desativa; conta desativada não entra mais. As contas não são apagadas, para os pedidos já atribuídos
 * continuarem mostrando o nome de quem levou.
 */
export function Usuarios() {
  const { usuarios } = useRepositorios();
  const consultas = useQueryClient();
  const lista = useUsuarios();
  // `null` = fechado; `'novo'` = cadastro; senão, a conta em edição.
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

  return (
    <>
      <Cabecalho
        titulo="Usuários E Acessos"
        texto="Quem Entra No Sistema Com O Próprio Acesso: Entregadores E Cozinha."
        acao={<Button onClick={() => (salvar.reset(), setAberto('novo'))}>Novo Usuário</Button>}
      />
      {ativar.isError && <Alerta>{mensagemDoErro(ativar.error)}</Alerta>}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta>Não Foi Possível Carregar Os Usuários.</Alerta>
      ) : membros.length === 0 ? (
        <div className="cartao grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
          <Users className="h-6 w-6 text-primary-forte" aria-hidden />
          Nenhum Usuário Ainda.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {membros.map((m) => (
            <li key={m.id} aria-label={m.nome} className={cn('cartao grid gap-3 p-4 text-sm', !m.ativo && 'opacity-75')}>
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent/60 text-primary-forte">
                  <UserRound className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{m.nome}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">{NOME_DO_PERFIL[m.perfil]}</span>
                    {!m.ativo && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Desativado</span>}
                  </p>
                </div>
                <Button variant="ghost" size="icon" aria-label={`Editar ${m.nome}`} onClick={() => (salvar.reset(), setAberto(m))}>
                  <Pencil aria-hidden />
                </Button>
              </div>
              <div className="grid gap-1 text-muted-foreground">
                <p className="numeros flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {m.contato}
                </p>
                <p className="flex min-w-0 items-center gap-1.5">
                  <AtSign className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 break-all">{m.login}</span>
                </p>
              </div>
              {m.ativo ? (
                <Button variant="outline" size="sm" className="w-fit" aria-label={`Desativar ${m.nome}`} onClick={() => (ativar.reset(), setADesativar(m))}>
                  Desativar
                </Button>
              ) : (
                <Button variant="outline" size="sm" className="w-fit" aria-label={`Reativar ${m.nome}`} disabled={ativar.isPending} onClick={() => ativar.mutate({ membro: m, ativo: true })}>
                  Reativar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={aberto !== null} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader className="pr-6">
            <DialogTitle>{aberto === 'novo' ? 'Novo Usuário' : 'Editar Usuário'}</DialogTitle>
          </DialogHeader>
          {aberto && (
            <FormularioDoMembro
              inicial={aberto === 'novo' ? undefined : aberto}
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
            <DialogDescription>A Pessoa Não Entra Mais No Sistema. Dá Para Reativar Depois.</DialogDescription>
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
