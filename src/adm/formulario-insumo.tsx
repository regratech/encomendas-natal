import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarEstoque } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import {
  avisoNaUnidade,
  estoqueMinimoPeloAviso,
  gruposDeInsumos,
  mesmaGrandeza,
  UNIDADES,
  unidadesDoAviso,
  validarInsumo,
  type DadosDoInsumo,
  type Insumo,
  type SituacaoDoPreco,
  type Unidade,
} from '@/dominio/insumos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { CampoSeletor, Janela, ListaDeErros, mensagemDoErro, quantidadeComUnidade, RodapeDaJanela, textoDoNumero } from './estoque-comum';

/** O preço da pesquisa de mercado é uma estimativa: a tela o chama de "Preço de Referência", nunca de preço garantido. */
export const ROTULO_DO_PRECO: Record<SituacaoDoPreco, string> = { sem: 'Sem preço', base: 'Preço de referência', ajustado: 'Preço ajustado' };

/** O nome da categoria como a tela mostra: "HORTIFRUTI" → "Hortifruti"; sem nome → "Sem Categoria". */
export const rotuloDaCategoria = (nome: string | undefined) => ((nome ?? '').trim() ? emFrase((nome ?? '').trim().toLocaleLowerCase('pt-BR')) : 'Sem categoria');

/** O preço num campo: "6,98"; valores muito pequenos (preço por grama) aparecem com as casas que têm. */
export const textoDoPreco = (valor: number): string => (valor > 0 && valor < 0.1 ? numeroBR(valor, 5, 2) : numeroBR(valor, 2, 2));
export const reais = (valor: number): string => (valor > 0 && valor < 0.1 ? `R$ ${numeroBR(valor, 5, 2)}` : formatarReais(valor));

/** "2026-10-13" → "13/10/2026"; outro formato aparece como veio. */
export const dataBR = (data: string) => {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(data);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : data;
};

/** O preço digitado: aceita "6,98", "6.98", "R$ 6,98" e "1.234,56"; `null` quando não é um número. */
export const lerPreco = (texto: string): number | null =>
  lerNumero(
    texto
      .replace(/^\s*R\$\s*/i, '')
      .replace(/\.(?=\d{3}(\D|$))/g, '')
      .trim(),
  );

/** Campo opcional: vazio não é guardado; texto que não é número vira `NaN` (as regras recusam). */
const opcional = (texto: string) => (texto.trim() === '' ? undefined : (lerNumero(texto) ?? Number.NaN));

/**
 * "Novo Insumo": Descrição, Unidade, Preço De Compra Por Unidade (sem ele o item nasce "Sem Preço"), a Categoria
 * escolhida entre as que já existem (só organiza a lista) e o Fator De Correção, que só é perguntado aqui, na criação
 * (depois ele não é editado na tela). As regras são as do domínio (`validarInsumo`) e valem de novo no servidor.
 */
export function JanelaDoNovoInsumo({
  insumos,
  aoFechar,
  aoSalvar,
  comQuantidade = false,
}: {
  insumos: readonly Insumo[];
  aoFechar(): void;
  aoSalvar(salvo: Insumo): void;
  /** Na biblioteca dos modelos (12/11/2026, decisão 6.5 da dona): a quantidade da compra e o preço dela; sem "Não uso". */
  comQuantidade?: boolean;
}) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [nome, setNome] = useState('');
  const [unidade, setUnidade] = useState<Unidade | ''>('');
  const [preco, setPreco] = useState('');
  const [quantidade, setQuantidade] = useState('1');
  const [categoria, setCategoria] = useState('');
  const [fc, setFc] = useState('');
  const [naoUso, setNaoUso] = useState(false);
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
    const precoDeCompra = comQuantidade ? (preco.trim() === '' ? undefined : (lerPreco(preco) ?? Number.NaN)) : opcional(preco);
    const fator = opcional(fc);
    const dados: DadosDoInsumo = {
      nome,
      categoria,
      unidade: unidade as Unidade,
      // a quantidade da compra (só na biblioteca); nas lojas, o preço é sempre o de 1 unidade
      quantidadeNaEmbalagem: comQuantidade ? (lerNumero(quantidade) ?? Number.NaN) : 1,
      ...(precoDeCompra === undefined ? { precoPorEmbalagem: 0, semPreco: true } : { precoPorEmbalagem: precoDeCompra }),
      ...(fator !== undefined ? { fc: fator } : {}),
      alertaQuando: 'atingir',
      ...(naoUso ? { naoUso: true as const } : {}),
    };
    // na biblioteca (13/11/2026), o campo se chama "Quantidade da compra": a mensagem usa o mesmo nome
    const doCampo = (m: string) => (comQuantidade ? m.replace('quantidade na embalagem', 'quantidade da compra') : m);
    const recusas = validarInsumo(dados, insumos).map((m) => emFrase(doCampo(m)));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não foi possível salvar o insumo.')] : [];
  return (
    <Janela titulo="Novo insumo" aoFechar={aoFechar}>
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
        {comQuantidade ? (
          <>
            <Campo rotulo={`Quantidade da compra${unidade ? ` (${unidade})` : ''}`} inputMode="decimal" autoComplete="off" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
            <Campo rotulo="Preço da compra (R$) (opcional)" inputMode="decimal" autoComplete="off" value={preco} onChange={(e) => setPreco(e.target.value)} />
            <PorUnidade quantidade={quantidade} preco={preco} unidade={unidade} />
          </>
        ) : (
          <Campo rotulo="Preço de compra por unidade (R$) (opcional)" inputMode="decimal" autoComplete="off" value={preco} onChange={(e) => setPreco(e.target.value)} />
        )}
        <CampoSeletor rotulo="Categoria (opcional)" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Sem categoria</option>
          {gruposDeInsumos(insumos)
            .filter((g) => g.chave)
            .map((g) => (
              <option key={g.chave} value={g.nome}>
                {rotuloDaCategoria(g.nome)}
              </option>
            ))}
        </CampoSeletor>
        <Campo rotulo="Fator de correção (opcional)" inputMode="decimal" autoComplete="off" value={fc} onChange={(e) => setFc(e.target.value)} />
        {/* "Não uso" (pedido da dona de 03/11/2026): o item não entra sozinho na lista de compras (na biblioteca não há compras) */}
        {!comQuantidade && <CaixaDeSelecao rotulo="Não uso" checked={naoUso} onChange={(e) => setNaoUso(e.target.checked)} />}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}

/** A frase que confirma o aviso: "Você Será Avisada quando Restarem 2 kg." */
/** A conta da compra, enquanto a dona digita: "R$ 25,00 por 5 kg = R$ 5,00 o kg". */
export function PorUnidade({ quantidade, preco, unidade }: { quantidade: string; preco: string; unidade: string }) {
  const q = lerNumero(quantidade);
  const p = lerPreco(preco);
  if (!unidade || q === null || !(q > 0) || p === null || p < 0) return null;
  return (
    <p role="status" className="numeros -mt-2 text-[13px] text-muted-foreground">
      {`${reais(p)} por ${numeroBR(q, 3)} ${unidade} = ${reais(p / q)} o ${unidade}`}
    </p>
  );
}

export const fraseDoAviso = (quantidade: number, unidade: string) => `Você será avisada quando restarem ${quantidadeComUnidade(quantidade, unidade)}.`;

/**
 * O aviso do estoque, sempre opcional (desligado de início): a chave "Avisar quando Estiver Acabando" e, ligada, a
 * quantidade que pode restar, numa unidade da mesma medida do insumo (g ou kg, ml ou L, und). O aviso vale quando o
 * saldo fica nessa quantidade ou menos: ela é guardada já convertida para a unidade do insumo (`estoqueMinimo`, no modo
 * 'atingir'), e a unidade escolhida fica só para mostrar (`unidadeDoAviso`). Desligar um aviso guardado grava na hora;
 * ligar só grava em "Salvar Aviso".
 */
export function AvisoDoEstoque({ insumo: i }: { insumo: Insumo }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const atual = avisoNaUnidade(i);
  const [ligado, setLigado] = useState(atual !== null);
  const [quantidade, setQuantidade] = useState(textoDoNumero(atual?.quantidade));
  const [unidade, setUnidade] = useState<Unidade>(atual?.unidade ?? i.unidade);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => repos.insumos.salvar(dados),
    onSuccess: () => invalidarEstoque(consultas),
    onError: (e) => setErro(mensagemDoErro(e, 'Não foi possível salvar o aviso.')),
  });
  const unidades = unidadesDoAviso(i);
  // a unidade do insumo mudou de medida (kg por und): o aviso passa a ser escrito na unidade nova
  const unidadeDoCampo = mesmaGrandeza(unidade, i.unidade) ? unidade : i.unidade;

  function gravar(aviso: { quantidade: number; unidade: Unidade } | null) {
    const { estoqueMinimo: _antigo, unidadeDoAviso: _unidade, ...resto } = i;
    setErro('');
    setSucesso('');
    const novo = aviso ? { estoqueMinimo: estoqueMinimoPeloAviso(aviso.quantidade, aviso.unidade, i.unidade), unidadeDoAviso: aviso.unidade } : {};
    salvar.mutate({ ...resto, ...novo, alertaQuando: 'atingir' }, { onSuccess: () => setSucesso(aviso ? 'Aviso salvo.' : 'Aviso desligado.') });
  }
  function alternar() {
    if (salvar.isPending) return;
    setErro('');
    setSucesso('');
    if (!ligado) return setLigado(true);
    setLigado(false);
    if (atual) gravar(null);
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const n = lerNumero(quantidade);
    if (n === null || !(n > 0)) return setErro('Informe quanto pode restar, como 2.');
    gravar({ quantidade: n, unidade: unidadeDoCampo });
  }
  const previa = lerNumero(quantidade);

  return (
    <div data-aviso-do-estoque className="grid gap-3 rounded-lg border border-border/70 bg-muted/30 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p id={`${id}-titulo`} className="text-[14px] font-semibold leading-snug">
          Avisar quando estiver acabando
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
            Avisar quando restarem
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
            {unidades.length > 1 ? (
              <Seletor
                compacto
                aria-label="Unidade do aviso"
                classeDoContorno="w-[5.5rem]"
                className="h-10"
                value={unidadeDoCampo}
                onChange={(e) => {
                  setUnidade(e.target.value as Unidade);
                  setSucesso('');
                }}
              >
                {unidades.map(({ unidade: u, rotulo }) => (
                  <option key={u} value={u}>
                    {rotulo}
                  </option>
                ))}
              </Seletor>
            ) : (
              <span className="text-[14px] text-muted-foreground">{unidades[0]?.rotulo ?? i.unidade}</span>
            )}
            <Button type="submit" variant="outline" size="sm" className="ml-auto" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando…' : 'Salvar aviso'}
            </Button>
          </div>
          {previa !== null && previa > 0 && <p className="numeros text-[13px] text-muted-foreground">{fraseDoAviso(previa, unidadeDoCampo)}</p>}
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
