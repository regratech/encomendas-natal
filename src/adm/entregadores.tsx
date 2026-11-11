import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AtSign, Bike, Car, KeyRound, Pencil, Phone, Plus, Trash2, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useEntregadores, useUsuarios } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import {
  errosDoEntregador,
  MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR,
  MAXIMO_DE_TELEFONES_DO_ENTREGADOR,
  NOME_DO_TIPO_DE_VEICULO,
  NOME_DO_VINCULO,
  temErros,
  TIPOS_DE_VEICULO,
  VINCULOS,
  type DadosDoEntregador,
  type EntregadorNaTela,
  type ErrosDoEntregador,
  type TipoDeVeiculo,
  type VinculoDoEntregador,
} from '@/dominio/entregadores';
import { ErroDeAcesso } from '@/dominio/erros';
import { MINIMO_DA_SENHA } from '@/dominio/usuarios';
import { cn } from '@/lib/utils';

/** "Telefone Principal", "Telefone 2", "Telefone 3"… */
const rotuloDoTelefone = (i: number) => (i === 0 ? 'Telefone principal' : `Telefone ${i + 1}`);
const mensagemDoErro = (erro: unknown) => (erro instanceof ErroDeAcesso ? erro.message : 'Não foi possível salvar.');

const SELO = 'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold';

/**
 * O cadastro (ou a edição) de um entregador: os dados dele e, embaixo, o acesso à tela do entregador. `novoAcesso`
 * (rodada 5, "Novo Acesso › Entregador"): o e-mail e a senha são obrigatórios e dá para marcar se já começa ativo.
 * `focarSenha`: aberto pelo "Redefinir Senha", o cursor já fica na senha nova.
 */
export function FormularioDoEntregador(props: {
  inicial?: EntregadorNaTela;
  salvando: boolean;
  erro?: string;
  novoAcesso?: boolean;
  focarSenha?: boolean;
  aoSalvar(d: DadosDoEntregador): void;
  aoCancelar(): void;
}) {
  const { inicial, salvando, erro, novoAcesso = false, focarSenha = false, aoSalvar, aoCancelar } = props;
  const contas = useUsuarios();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [telefones, setTelefones] = useState<string[]>(inicial?.telefones.length ? inicial.telefones : ['']);
  const [vinculo, setVinculo] = useState<VinculoDoEntregador>(inicial?.vinculo ?? 'buffet');
  const [tipo, setTipo] = useState<TipoDeVeiculo | ''>(inicial?.tipoDeVeiculo ?? '');
  const [observacoes, setObservacoes] = useState(inicial?.observacoes ?? '');
  const [login, setLogin] = useState(inicial?.login ?? '');
  const [senha, setSenha] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [erros, setErros] = useState<ErrosDoEntregador>({});
  const temAcesso = !!inicial?.contaId;

  function enviar(e: FormEvent) {
    e.preventDefault();
    const dados: DadosDoEntregador = {
      ...(inicial && { id: inicial.id }),
      nome: nome.trim(),
      telefones,
      vinculo,
      tipoDeVeiculo: tipo,
      observacoes: observacoes.trim(),
      login: login.trim(),
      ...(senha && { senha }),
      ...(!inicial && { ativo }),
    };
    const novos = errosDoEntregador(dados, contas.data ?? [], inicial?.contaId, novoAcesso);
    setErros(novos);
    if (!temErros(novos)) aoSalvar(dados);
  }

  const mudarTelefones = (lista: string[]) => (setTelefones(lista), setErros((e) => ({ ...e, telefones: undefined, porTelefone: undefined })));

  return (
    <form onSubmit={enviar} noValidate className="grid gap-5">
      <fieldset className="grid gap-4">
        <legend className="sobretitulo mb-3">Dados do entregador</legend>
        <Campo rotulo="Nome" value={nome} erro={erros.nome} autoComplete="off" onChange={(e) => setNome(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="vinculo-do-entregador">Da loja ou particular</Label>
            <Seletor id="vinculo-do-entregador" value={vinculo} onChange={(e) => setVinculo(e.target.value as VinculoDoEntregador)}>
              {VINCULOS.map((v) => (
                <option key={v} value={v}>
                  {NOME_DO_VINCULO[v]}
                </option>
              ))}
            </Seletor>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tipo-habitual-do-entregador">Veículo de costume</Label>
            <Seletor id="tipo-habitual-do-entregador" value={tipo} onChange={(e) => setTipo(e.target.value as TipoDeVeiculo | '')}>
              <option value="">Moto ou carro</option>
              {TIPOS_DE_VEICULO.map((t) => (
                <option key={t} value={t}>
                  {NOME_DO_TIPO_DE_VEICULO[t]}
                </option>
              ))}
            </Seletor>
          </div>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2">
          {telefones.map((telefone, i) => (
            <li key={i} className="flex min-w-0 items-start gap-2">
              <div className="min-w-0 flex-1">
                <Campo
                  rotulo={rotuloDoTelefone(i)}
                  type="tel"
                  inputMode="tel"
                  className="numeros"
                  placeholder="(11) 91234-5678"
                  value={telefone}
                  erro={erros.porTelefone?.[i] ?? (i === 0 ? erros.telefones : undefined)}
                  onChange={(e) => mudarTelefones(telefones.map((t, j) => (j === i ? mascararTelefone(e.target.value) : t)))}
                />
              </div>
              {telefones.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-[26px] h-11 w-11 shrink-0"
                  aria-label={`Remover o ${rotuloDoTelefone(i)}`}
                  title="Remover"
                  onClick={() => mudarTelefones(telefones.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {telefones.length < MAXIMO_DE_TELEFONES_DO_ENTREGADOR && (
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => mudarTelefones([...telefones, ''])}>
              <Plus aria-hidden />
              Adicionar telefone
            </Button>
          </div>
        )}
        <Campo
          rotulo="Observações (opcional)"
          value={observacoes}
          erro={erros.observacoes}
          maxLength={MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR}
          placeholder="Ex.: só à tarde, conhece a zona sul"
          onChange={(e) => setObservacoes(e.target.value)}
        />
      </fieldset>

      <fieldset className="grid gap-4 rounded-lg border border-border/80 bg-muted/30 p-4">
        <legend className="sobretitulo px-1">Acesso à tela do entregador</legend>
        <p className="-mt-1 text-[13px] text-muted-foreground">
          {temAcesso
            ? 'Com este e-mail e a senha, a pessoa vê as próprias entregas. Senha em branco continua a mesma.'
            : novoAcesso
              ? 'Com este e-mail e a senha, a pessoa entra e vê as próprias entregas no celular.'
              : 'Opcional. Preencha para a pessoa ver as próprias entregas no celular.'}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="E-mail" type="email" value={login} erro={erros.login} autoCapitalize="none" autoComplete="off" onChange={(e) => setLogin(e.target.value)} />
          <Campo
            rotulo={temAcesso ? 'Nova senha' : 'Senha'}
            type="password"
            autoFocus={focarSenha}
            value={senha}
            erro={erros.senha}
            autoComplete="new-password"
            placeholder={temAcesso ? 'Em branco, a senha continua a mesma' : `Pelo menos ${MINIMO_DA_SENHA} caracteres`}
            onChange={(e) => setSenha(e.target.value)}
          />
        </div>
      </fieldset>

      {!inicial && <CaixaDeSelecao rotulo="Ativo (pode receber entregas e entrar)" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />}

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

/** Os dados do entregador para salvar de novo, com outro "ativo" (o acesso fica como está). */
const comAtivo = (e: EntregadorNaTela, ativo: boolean): DadosDoEntregador => ({
  id: e.id,
  nome: e.nome,
  telefones: e.telefones,
  vinculo: e.vinculo,
  tipoDeVeiculo: e.tipoDeVeiculo ?? '',
  observacoes: e.observacoes ?? '',
  login: e.login ?? '',
  ativo,
});

/** Um entregador na lista: o nome, as marcas (do buffet ou particular, veículo de costume, acesso) e os contatos. */
function CartaoDoEntregador({ e, aoEditar, aoRedefinir, aoAtivar }: { e: EntregadorNaTela; aoEditar(): void; aoRedefinir(): void; aoAtivar(ativo: boolean): void }) {
  const Icone = e.tipoDeVeiculo === 'moto' ? Bike : e.tipoDeVeiculo === 'carro' ? Car : UserRound;
  return (
    <li aria-label={e.nome} className={cn('cartao grid gap-2.5 p-4 text-sm', !e.ativo && 'opacity-75')}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/60 text-primary-forte">
          <Icone className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{e.nome}</p>
          <p className="mt-1 flex flex-wrap gap-1.5">
            <span className={cn(SELO, 'bg-accent text-primary-forte')}>{NOME_DO_VINCULO[e.vinculo]}</span>
            {e.tipoDeVeiculo && <span className={cn(SELO, 'bg-muted text-muted-foreground')}>{NOME_DO_TIPO_DE_VEICULO[e.tipoDeVeiculo]}</span>}
            {!e.ativo && <span className={cn(SELO, 'bg-muted text-muted-foreground')}>Desativado</span>}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label={`Editar ${e.nome}`} onClick={aoEditar}>
          <Pencil aria-hidden />
        </Button>
      </div>
      <div className="grid gap-1 text-muted-foreground">
        {e.telefones.map((t, i) => (
          <p key={i} className="numeros flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {t}
            {i === 0 && e.telefones.length > 1 && <span className="text-[11px]">(Principal)</span>}
          </p>
        ))}
        <p className="flex min-w-0 items-center gap-1.5">
          {e.login ? <AtSign className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          <span className="min-w-0 break-all">{e.login ?? 'Sem acesso à tela do entregador'}</span>
        </p>
        {e.observacoes && <p className="break-words text-[13px]">{e.observacoes}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {/* a mesma ação da Cozinha (rodada 5: o entregador não tinha, e a senha só mudava escondida no Editar) */}
        {e.contaId && (
          <Button variant="outline" size="sm" aria-label={`Redefinir senha de ${e.nome}`} onClick={aoRedefinir}>
            Redefinir senha
          </Button>
        )}
        {e.ativo ? (
          <Button variant="outline" size="sm" aria-label={`Desativar ${e.nome}`} onClick={() => aoAtivar(false)}>
            Desativar
          </Button>
        ) : (
          <Button variant="outline" size="sm" aria-label={`Reativar ${e.nome}`} onClick={() => aoAtivar(true)}>
            Reativar
          </Button>
        )}
      </div>
    </li>
  );
}

/**
 * O cadastro dos entregadores: todos os dados de cada um (nome, telefones, do buffet ou particular, veículo de costume,
 * observações, ativo) e o acesso à tela do entregador. O cadastro novo é pelo "Novo Acesso" da página (rodada 5); aqui
 * ficam a edição, o "Redefinir Senha", desativar e reativar. Fica em Configurações › Acessos da
 * Equipe, na Entrega (14/10/2026: saiu de Entregas). Ninguém é apagado, para os pedidos já atribuídos continuarem com o nome.
 */
export function CadastroDosEntregadores() {
  const { entregadores } = useRepositorios();
  const consultas = useQueryClient();
  const lista = useEntregadores();
  // `null` = fechado; senão, o entregador em edição (`senha`: aberto pelo "Redefinir Senha"). O cadastro novo é pelo
  // "Novo Acesso" da página (rodada 5).
  const [aberto, setAberto] = useState<{ entregador: EntregadorNaTela; senha: boolean } | null>(null);
  const [aDesativar, setADesativar] = useState<EntregadorNaTela | null>(null);
  const atualizar = () => {
    for (const chave of ['entregadores', 'usuarios', 'entregador']) void consultas.invalidateQueries({ queryKey: [chave] });
  };
  const salvar = useMutation({ mutationFn: (d: DadosDoEntregador) => entregadores.salvar(d), onSuccess: atualizar });
  const ativar = useMutation({ mutationFn: ({ e, ativo }: { e: EntregadorNaTela; ativo: boolean }) => entregadores.salvar(comAtivo(e, ativo)), onSuccess: atualizar });
  const todos = lista.data ?? [];
  // os ativos primeiro, em ordem de nome
  const ordenados = [...todos].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR'));

  return (
    <>
      {ativar.isError && <Alerta className="mb-0">{mensagemDoErro(ativar.error)}</Alerta>}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta className="mb-0">Não foi possível carregar os entregadores.</Alerta>
      ) : ordenados.length ? (
        <ul aria-label="Lista de entregadores" className="grid gap-3 sm:grid-cols-2">
          {ordenados.map((e) => (
            <CartaoDoEntregador
              key={e.id}
              e={e}
              aoEditar={() => (salvar.reset(), setAberto({ entregador: e, senha: false }))}
              aoRedefinir={() => (salvar.reset(), setAberto({ entregador: e, senha: true }))}
              aoAtivar={(ativo) => (ativo ? ativar.mutate({ e, ativo }) : (ativar.reset(), setADesativar(e)))}
            />
          ))}
        </ul>
      ) : (
        <div className="cartao grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
          <Bike className="h-6 w-6 text-primary-forte" aria-hidden />
          Nenhum entregador cadastrado.
        </div>
      )}

      <Dialog open={aberto !== null} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto">
          <DialogHeader className="pr-6">
            <DialogTitle>{aberto?.senha ? 'Redefinir senha' : 'Editar entregador'}</DialogTitle>
          </DialogHeader>
          {aberto && (
            <FormularioDoEntregador
              inicial={aberto.entregador}
              focarSenha={aberto.senha}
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
            <DialogDescription>Ele sai da lista de entregadores e, se tiver acesso, não poderá mais entrar. É possível reativá-lo depois.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setADesativar(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={ativar.isPending} onClick={() => aDesativar && ativar.mutate({ e: aDesativar, ativo: false }, { onSuccess: () => setADesativar(null) })}>
              Desativar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
