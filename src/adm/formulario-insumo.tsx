import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Campo } from '@/componentes/campo';
import { Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarEstoque, useMovimentacoes } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import type { TipoDeMovimentacao } from '@/dominio/estoque';
import {
  custoLiquido,
  dadosComPrecoDeCompra,
  dadosComUnidade,
  gruposDeInsumos,
  mesmaGrandeza,
  precoPorUnidade,
  rendimentoPercentual,
  situacaoDoEstoque,
  situacaoDoPreco,
  temFC,
  UNIDADES,
  validarInsumo,
  type DadosDoInsumo,
  type Insumo,
  type SituacaoDoPreco,
  type Unidade,
} from '@/dominio/insumos';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { CampoSeletor, Dado, Janela, ListaDeErros, ListaDeMovimentacoes, mensagemDoErro, quantidadeComUnidade, RodapeDaJanela, ROTULO_DA_ACAO, SeloDoEstoque, textoDoNumero } from './estoque-comum';

export const ROTULO_DO_PRECO: Record<SituacaoDoPreco, string> = { sem: 'Sem Preço', base: 'Preço de Base', ajustado: 'Preço Ajustado' };
/** Os lançamentos que a dona faz à mão num insumo (o consumo fica para a baixa da cozinha). */
const LANCAMENTOS: readonly TipoDeMovimentacao[] = ['compra', 'perda', 'ajuste'];

/** O nome da categoria como a tela mostra: "HORTIFRUTI" → "Hortifruti"; sem nome → "Sem Categoria". */
export const rotuloDaCategoria = (nome: string | undefined) => ((nome ?? '').trim() ? emTitulo((nome ?? '').trim().toLocaleLowerCase('pt-BR')) : 'Sem Categoria');

/** O preço num campo: "6,98"; valores muito pequenos (preço por grama) aparecem com as casas que têm. */
export const textoDoPreco = (valor: number): string => (valor > 0 && valor < 0.1 ? numeroBR(valor, 5, 2) : numeroBR(valor, 2, 2));
export const reais = (valor: number): string => (valor > 0 && valor < 0.1 ? `R$ ${numeroBR(valor, 5, 2)}` : formatarReais(valor));

/** "2026-10-13" → "13/10/2026"; outro formato aparece como veio. */
const dataBR = (data: string) => {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(data);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : data;
};

/** Campo opcional: vazio não é guardado; texto que não é número vira `NaN` (as regras recusam). */
const opcional = (texto: string) => (texto.trim() === '' ? undefined : (lerNumero(texto) ?? Number.NaN));

/**
 * "Novo Insumo": Descrição, Unidade, Preço De Compra Por Unidade (sem ele o item nasce "Sem Preço"), a Categoria
 * escolhida entre as que já existem (só organiza a lista) e o Fator De Correção, que só é perguntado aqui, na criação
 * (depois ele não é editado na tela). As regras são as do domínio (`validarInsumo`) e valem de novo no servidor.
 */
export function JanelaDoNovoInsumo({ insumos, aoFechar, aoSalvar }: { insumos: readonly Insumo[]; aoFechar(): void; aoSalvar(salvo: Insumo): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [nome, setNome] = useState('');
  const [unidade, setUnidade] = useState<Unidade | ''>('');
  const [preco, setPreco] = useState('');
  const [categoria, setCategoria] = useState('');
  const [fc, setFc] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => repos.insumos.salvar(dados),
    onSuccess: async (salvo) => {
      await invalidarEstoque(consultas);
      aoSalvar(salvo);
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const precoDeCompra = opcional(preco);
    const fator = opcional(fc);
    const dados: DadosDoInsumo = {
      nome,
      categoria,
      unidade: unidade as Unidade,
      quantidadeNaEmbalagem: 1,
      ...(precoDeCompra === undefined ? { precoPorEmbalagem: 0, semPreco: true } : { precoPorEmbalagem: precoDeCompra }),
      ...(fator !== undefined ? { fc: fator } : {}),
      alertaQuando: 'atingir',
    };
    const recusas = validarInsumo(dados, insumos).map((m) => emTitulo(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não Foi Possível Salvar o Insumo.')] : [];
  return (
    <Janela titulo="Novo Insumo" aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo="Descrição" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <CampoSeletor rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade | '')}>
          <option value="">Escolha</option>
          {UNIDADES.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </CampoSeletor>
        <Campo rotulo="Preço de Compra por Unidade (R$) (Opcional)" inputMode="decimal" autoComplete="off" value={preco} onChange={(e) => setPreco(e.target.value)} />
        <CampoSeletor rotulo="Categoria (Opcional)" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Sem Categoria</option>
          {gruposDeInsumos(insumos)
            .filter((g) => g.chave)
            .map((g) => (
              <option key={g.chave} value={g.nome}>
                {rotuloDaCategoria(g.nome)}
              </option>
            ))}
        </CampoSeletor>
        <Campo rotulo="Fator de Correção (Opcional)" inputMode="decimal" autoComplete="off" value={fc} onChange={(e) => setFc(e.target.value)} />
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}

interface PropsDoDetalhe {
  insumo: Insumo;
  /** id do painel (o botão da linha aponta para ele com `aria-controls`). */
  id: string;
  /** Aviso de sucesso ao voltar de um lançamento ("Movimentação Lançada."). */
  aviso?: string;
  aoLancar(tipo: TipoDeMovimentacao): void;
}

/** Uma casa da ficha: o rótulo pequeno em cima e o valor; as contas do sistema vêm sombreadas. */
function Casa({ rotulo, titulo, calculada, children }: { rotulo: string; titulo?: string; calculada?: boolean; children: ReactNode }) {
  return (
    <div data-calculada={calculada || undefined} className={cn('min-w-0 px-3 py-2.5', calculada ? 'bg-muted/70' : 'bg-card')}>
      <dt title={titulo} className="sobretitulo">
        {rotulo}
      </dt>
      <dd className="numeros mt-1 min-h-8 break-words text-[13.5px] leading-8">{children}</dd>
    </div>
  );
}

type Gravacao = { estado: 'parado' } | { estado: 'salvando' } | { estado: 'salvo' } | { estado: 'erro'; mensagem: string };

/**
 * O que abre ao clicar num insumo da lista: a ficha inteira, como a tabela modelo da dona (Código, Unidade, Preço De
 * Compra, Fator De Correção, Rendimento e Custo Líquido; só a Unidade e o Preço são campos, gravados ao sair do campo,
 * e as três contas vêm sombreadas), a categoria, de onde veio o preço de base, e o Estoque: saldo, Entrada, Perda,
 * Ajuste, o aviso de quando estiver acabando e o histórico das movimentações do item.
 */
export function DetalheDoInsumo({ insumo: i, id, aviso, aoLancar }: PropsDoDetalhe) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const situacao = situacaoDoPreco(i);
  const porUnidade = precoPorUnidade(i);
  const guardado = situacao === 'sem' ? '' : textoDoPreco(porUnidade);
  const [texto, setTexto] = useState(guardado);
  const [gravacao, setGravacao] = useState<Gravacao>({ estado: 'parado' });
  const [sucesso, setSucesso] = useState('');
  // o preço mudou por fora (a troca da unidade, outra tela): o campo acompanha
  useEffect(() => setTexto(guardado), [guardado]);

  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => repos.insumos.salvar(dados),
    onMutate: () => setGravacao({ estado: 'salvando' }),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      setGravacao({ estado: 'salvo' });
    },
    onError: (erro) => setGravacao({ estado: 'erro', mensagem: mensagemDoErro(erro, 'Não Foi Possível Salvar.') }),
  });

  function gravarPreco() {
    if (salvar.isPending || texto.trim() === guardado) return;
    if (texto.trim() === '') return setTexto(guardado); // apagar o campo não apaga o preço
    // aceita "6,98", "6.98", "R$ 6,98" e "1.234,56"
    const numero = lerNumero(
      texto
        .replace(/^\s*R\$\s*/i, '')
        .replace(/\.(?=\d{3}(\D|$))/g, '')
        .trim(),
    );
    if (numero === null || numero < 0) return setGravacao({ estado: 'erro', mensagem: 'Informe um Preço Válido, como 6,98.' });
    setSucesso('');
    salvar.mutate(dadosComPrecoDeCompra(i, numero));
  }
  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') e.currentTarget.blur();
    if (e.key === 'Escape') {
      setTexto(guardado);
      setGravacao({ estado: 'parado' });
    }
  }
  function confirmarPreco() {
    if (salvar.isPending) return;
    setSucesso('');
    salvar.mutate({ ...i, precoDefinido: true }, { onSuccess: () => setSucesso('Preço Confirmado.') });
  }
  // com movimentações no estoque, a unidade só troca dentro da mesma medida (g e kg, ml e L)
  const unidades = UNIDADES.filter((u) => i.ultimaMovimentacaoEm === undefined || mesmaGrandeza(u, i.unidade));
  const historico = useMovimentacoes({ alvo: 'insumo', alvoId: i.id });
  const mensagem = sucesso || aviso;

  return (
    <div id={id} role="region" aria-label={`Detalhes: ${i.nome}`} className="grid gap-5 border-t border-border/60 bg-muted/25 px-4 pb-5 pt-4 sm:px-5">
      {mensagem && (
        <p role="status" className="rounded-md border border-success/20 bg-success-suave px-3 py-2 text-[13px] font-medium text-success">
          {mensagem}
        </p>
      )}
      <dl aria-label="Ficha do Insumo" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-3 2xl:grid-cols-6">
        <Casa rotulo="Código">{i.codigo ?? <span className="text-fraca">Sem Código</span>}</Casa>
        <Casa rotulo="Unidade">
          <Seletor
            compacto
            aria-label={`Unidade: ${i.nome}`}
            value={i.unidade}
            disabled={salvar.isPending}
            className="h-8 text-[13px]"
            onChange={(e) => {
              setSucesso('');
              if (e.target.value !== i.unidade) salvar.mutate(dadosComUnidade(i, e.target.value as Unidade));
            }}
          >
            {unidades.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Seletor>
        </Casa>
        <Casa rotulo="Preço de Compra" titulo="Preço de Compra por Unidade (R$)">
          <div className="relative">
            {/* o preço de base é só um ponto discreto dentro do campo (o nome inteiro fica para o leitor de tela e no mouse) */}
            {situacao === 'base' && (
              <span data-preco-de-base title="Preço de Base" className="pointer-events-none absolute left-2 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-primary">
                <span className="sr-only">Preço de Base</span>
              </span>
            )}
            <Input
              inputMode="decimal"
              autoComplete="off"
              aria-label={`Preço de Compra por Unidade: ${i.nome}`}
              aria-invalid={gravacao.estado === 'erro' ? true : undefined}
              placeholder="Sem Preço"
              title={situacao === 'base' ? 'Preço de Base' : undefined}
              className={cn('numeros h-8 px-2 text-right text-[13px]', situacao === 'base' && 'pl-5', gravacao.estado === 'salvo' && 'pr-6')}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                if (gravacao.estado !== 'salvando') setGravacao({ estado: 'parado' });
              }}
              onBlur={gravarPreco}
              onKeyDown={aoTeclar}
            />
            {gravacao.estado === 'salvando' && (
              <span role="status" className="sr-only">
                Salvando…
              </span>
            )}
            {gravacao.estado === 'salvo' && (
              <span role="status" title="Salvo" className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-success">
                <Check className="h-3.5 w-3.5" aria-hidden />
                <span className="sr-only">Salvo</span>
              </span>
            )}
          </div>
          {gravacao.estado === 'erro' && (
            <p role="alert" className="mt-1 break-words text-[11.5px] leading-tight text-destructive">
              {gravacao.mensagem}
            </p>
          )}
        </Casa>
        <Casa rotulo="Fator de Correção" calculada>
          {temFC(i) ? numeroBR(i.fc, 2, 2) : <span className="text-fraca">Sem FC</span>}
        </Casa>
        <Casa rotulo="Rendimento" titulo="Rendimento (%)" calculada>
          {temFC(i) ? `${rendimentoPercentual(i.fc)}%` : <span className="text-fraca">Sem FC</span>}
        </Casa>
        <Casa rotulo="Custo Líquido" calculada>
          {situacao === 'sem' ? <span className="text-fraca">Sem Preço</span> : temFC(i) ? <span className="font-semibold">{reais(custoLiquido(porUnidade, i.fc))}</span> : <span className="text-fraca">Sem FC</span>}
        </Casa>
      </dl>

      <div className="grid gap-2 text-[13px] text-muted-foreground">
        <p className="break-words">
          <span className="font-medium text-foreground">Categoria:</span> {[rotuloDaCategoria(i.categoria), i.subcategoria ? rotuloDaCategoria(i.subcategoria) : ''].filter(Boolean).join(' · ')}
          {i.tipoDeEmbalagem && (
            <>
              <span aria-hidden> · </span>
              <span className="font-medium text-foreground">Tipo de Embalagem:</span> {i.tipoDeEmbalagem}
            </>
          )}
        </p>
        {i.precoDeBase && situacao === 'base' && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="break-words">
              Preço de Base. Fonte: {i.precoDeBase.fonte || 'Não Informada'}. Pesquisa de {dataBR(i.precoDeBase.data) || 'Data Não Informada'}.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={confirmarPreco} disabled={salvar.isPending}>
              Confirmar Este Preço
            </Button>
          </div>
        )}
        {situacao === 'ajustado' && i.precoDefinido !== true && <p>Preço das Receitas da Planilha.</p>}
      </div>

      <section aria-label="Estoque" className="grid gap-4 border-t border-border/60 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-[16px] font-semibold leading-snug">Estoque</h3>
          <SeloDoEstoque situacao={situacaoDoEstoque(i)} />
        </div>
        <dl>
          <Dado rotulo="Saldo">
            <span className="text-base font-semibold">{quantidadeComUnidade(i.saldo, i.unidade)}</span>
          </Dado>
        </dl>
        <div className="flex flex-wrap gap-1.5">
          {LANCAMENTOS.map((t) => (
            <Button key={t} type="button" variant="outline" size="sm" onClick={() => aoLancar(t)}>
              {ROTULO_DA_ACAO[t]}
            </Button>
          ))}
        </div>
        <AvisoDoEstoque insumo={i} />
        <section aria-label="Histórico" className="grid gap-1">
          <h4 className="sobretitulo">Histórico</h4>
          {historico.isLoading && <Carregando />}
          {historico.isError && <p className="text-[13px] text-destructive">Não Foi Possível Carregar o Histórico.</p>}
          {historico.data &&
            (historico.data.length ? (
              <div className="max-h-80 overflow-y-auto pr-1 [scrollbar-width:thin]">
                <ListaDeMovimentacoes movimentacoes={historico.data} />
              </div>
            ) : (
              <p className="py-2 text-[13px] text-muted-foreground">Nenhuma Movimentação.</p>
            ))}
        </section>
      </section>
    </div>
  );
}

/** A frase que confirma o aviso: "Você Será Avisada quando Restarem 2 kg." */
export const fraseDoAviso = (quantidade: number, unidade: string) => `Você Será Avisada quando Restarem ${quantidadeComUnidade(quantidade, unidade)}.`;

/**
 * O aviso do estoque, sempre opcional (desligado de início): a chave "Avisar quando Estiver Acabando" e, ligada, a
 * quantidade que pode restar, na unidade do insumo. O aviso vale quando o saldo fica nessa quantidade ou menos (é o
 * `estoqueMinimo`, no modo 'atingir'). Desligar um aviso guardado grava na hora; ligar só grava em "Salvar Aviso".
 */
export function AvisoDoEstoque({ insumo: i }: { insumo: Insumo }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const guardado = i.estoqueMinimo !== undefined;
  const [ligado, setLigado] = useState(guardado);
  const [quantidade, setQuantidade] = useState(textoDoNumero(i.estoqueMinimo));
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => repos.insumos.salvar(dados),
    onSuccess: () => invalidarEstoque(consultas),
    onError: (e) => setErro(mensagemDoErro(e, 'Não Foi Possível Salvar o Aviso.')),
  });

  function gravar(estoqueMinimo: number | undefined) {
    const { estoqueMinimo: _antigo, ...resto } = i;
    setErro('');
    setSucesso('');
    salvar.mutate(
      { ...resto, ...(estoqueMinimo !== undefined ? { estoqueMinimo } : {}), alertaQuando: 'atingir' },
      { onSuccess: () => setSucesso(estoqueMinimo === undefined ? 'Aviso Desligado.' : 'Aviso Salvo.') },
    );
  }
  function alternar() {
    if (salvar.isPending) return;
    setErro('');
    setSucesso('');
    if (!ligado) return setLigado(true);
    setLigado(false);
    if (guardado) gravar(undefined);
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const n = lerNumero(quantidade);
    if (n === null || !(n > 0)) return setErro('Informe Quanto Pode Restar, como 2.');
    gravar(n);
  }
  const previa = lerNumero(quantidade);

  return (
    <div data-aviso-do-estoque className="grid gap-3 rounded-lg border border-border/70 bg-muted/30 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p id={`${id}-titulo`} className="text-[14px] font-semibold leading-snug">
          Avisar quando Estiver Acabando
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={ligado}
          aria-labelledby={`${id}-titulo`}
          onClick={alternar}
          disabled={salvar.isPending}
          className={cn(
            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60',
            ligado ? 'bg-primary' : 'bg-input',
          )}
        >
          <span aria-hidden className={cn('h-5 w-5 rounded-full bg-card shadow-sm transition-transform', ligado ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
        </button>
      </div>
      {ligado && (
        <form onSubmit={enviar} noValidate className="grid gap-2">
          <label htmlFor={`${id}-quantidade`} className="text-[13px] font-medium text-muted-foreground">
            Avisar quando Restarem
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={`${id}-quantidade`}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={erro ? true : undefined}
              className="numeros h-10 w-28 text-right"
              value={quantidade}
              onChange={(e) => {
                setQuantidade(e.target.value);
                setErro('');
                setSucesso('');
              }}
            />
            <span className="text-[14px] text-muted-foreground">{i.unidade}</span>
            <Button type="submit" variant="outline" size="sm" className="ml-auto" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando…' : 'Salvar Aviso'}
            </Button>
          </div>
          {previa !== null && previa > 0 && <p className="numeros text-[13px] text-muted-foreground">{fraseDoAviso(previa, i.unidade)}</p>}
        </form>
      )}
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
      {sucesso && (
        <p role="status" className="text-[13px] font-medium text-success">
          {sucesso}
        </p>
      )}
    </div>
  );
}
