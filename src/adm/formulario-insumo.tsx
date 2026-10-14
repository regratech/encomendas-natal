import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { invalidarEstoque } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import type { TipoDeMovimentacao } from '@/dominio/estoque';
import {
  custoLiquido,
  gruposDeInsumos,
  precoPorUnidade,
  rendimentoPercentual,
  situacaoDoEstoque,
  situacaoDoPreco,
  temFC,
  UNIDADES,
  validarInsumo,
  type AlertaQuando,
  type DadosDoInsumo,
  type Insumo,
  type SituacaoDoPreco,
  type Unidade,
} from '@/dominio/insumos';
import { emTitulo } from '@/lib/titulo';
import { AvisoDeSucesso, CampoSeletor, Dado, Janela, ListaDeErros, mensagemDoErro, quantidadeComUnidade, RodapeDaJanela, ROTULO_DA_ACAO, SeloDoEstoque, textoDoNumero } from './estoque-comum';

export const ROTULO_DO_ALERTA: Record<AlertaQuando, string> = { atingir: 'Ao Atingir', abaixo: 'Ao Ficar Abaixo' };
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

interface PropsDoItem {
  insumo: Insumo;
  /** Aviso de sucesso ao voltar de um lançamento ("Movimentação Lançada."). */
  aviso?: string;
  aoFechar(): void;
  aoLancar(tipo: TipoDeMovimentacao): void;
  aoVerHistorico(): void;
}

/**
 * A janela do item: os mesmos campos da tabela (só para leitura: a Unidade e o Preço De Compra são editados na linha),
 * de onde veio o preço de base, o tipo de embalagem quando há, e a parte de Estoque: saldo, Entrada, Perda, Ajuste,
 * Histórico e a quantidade mínima para alerta.
 */
export function JanelaDoItem({ insumo: i, aviso, aoFechar, aoLancar, aoVerHistorico }: PropsDoItem) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [minimo, setMinimo] = useState(textoDoNumero(i.estoqueMinimo));
  const [alertaQuando, setAlertaQuando] = useState<AlertaQuando>(i.alertaQuando ?? 'atingir');
  const [erros, setErros] = useState<string[]>([]);
  const [sucesso, setSucesso] = useState(aviso ?? '');
  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => repos.insumos.salvar(dados),
    onSuccess: () => invalidarEstoque(consultas),
  });
  const situacao = situacaoDoPreco(i);
  const porUnidade = precoPorUnidade(i);

  function salvarMinimo(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    setSucesso('');
    const { estoqueMinimo: _antigo, ...resto } = i;
    const estoqueMinimo = opcional(minimo);
    const dados: DadosDoInsumo = { ...resto, ...(estoqueMinimo !== undefined ? { estoqueMinimo } : {}), alertaQuando };
    const recusas = validarInsumo(dados).map((m) => emTitulo(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados, { onSuccess: () => setSucesso('Estoque Mínimo Salvo.') });
  }
  function confirmarPreco() {
    if (salvar.isPending) return;
    setSucesso('');
    setErros([]);
    salvar.mutate({ ...i, precoDefinido: true }, { onSuccess: () => setSucesso('Preço Confirmado.') });
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não Foi Possível Salvar.')] : [];
  return (
    <Janela titulo={i.nome} aoFechar={aoFechar} larga>
      <div className="grid gap-5 px-6 py-4">
        {sucesso && <AvisoDeSucesso>{sucesso}</AvisoDeSucesso>}
        <dl aria-label="Ficha do Insumo" className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          <Dado rotulo="Código">{i.codigo ?? 'Sem Código'}</Dado>
          <Dado rotulo="Descrição" className="sm:col-span-2">
            {i.nome}
          </Dado>
          <Dado rotulo="Unidade">{i.unidade}</Dado>
          <Dado rotulo="Preço de Compra por Unidade (R$)" className="sm:col-span-2">
            {situacao === 'sem' ? 'Sem Preço' : reais(porUnidade)}
            {situacao === 'base' && <span className="ml-2 rounded-full bg-accent px-2 py-px text-[12px] font-semibold text-accent-foreground">Preço de Base</span>}
          </Dado>
          <Dado rotulo="Fator de Correção">{temFC(i) ? numeroBR(i.fc, 2, 2) : 'Sem FC'}</Dado>
          <Dado rotulo="Rendimento (%)">{temFC(i) ? `${rendimentoPercentual(i.fc)}%` : 'Sem FC'}</Dado>
          <Dado rotulo="Custo Líquido">{situacao === 'sem' ? 'Sem Preço' : temFC(i) ? reais(custoLiquido(porUnidade, i.fc)) : 'Sem FC'}</Dado>
          <Dado rotulo="Categoria" className={i.tipoDeEmbalagem ? '' : 'col-span-2 sm:col-span-3'}>
            {[rotuloDaCategoria(i.categoria), i.subcategoria ? rotuloDaCategoria(i.subcategoria) : ''].filter(Boolean).join(' · ')}
          </Dado>
          {i.tipoDeEmbalagem && (
            <Dado rotulo="Tipo de Embalagem" className="sm:col-span-2">
              {i.tipoDeEmbalagem}
            </Dado>
          )}
        </dl>
        {i.precoDeBase && situacao === 'base' && (
          <div className="grid gap-2 rounded-md bg-muted/50 px-4 py-3 text-[13px] text-muted-foreground">
            <p className="break-words">
              Preço de Base. Fonte: {i.precoDeBase.fonte || 'Não Informada'}. Pesquisa de {dataBR(i.precoDeBase.data) || 'Data Não Informada'}.
            </p>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={confirmarPreco} disabled={salvar.isPending}>
                Confirmar Este Preço
              </Button>
            </div>
          </div>
        )}
        {situacao === 'ajustado' && i.precoDefinido !== true && <p className="text-[13px] text-muted-foreground">Preço das Receitas da Planilha.</p>}

        <section aria-label="Estoque" className="grid gap-4 border-t border-border/60 pt-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[17px] font-semibold leading-snug">Estoque</h3>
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
            <Button type="button" variant="ghost" size="sm" onClick={aoVerHistorico}>
              Histórico
            </Button>
          </div>
          <form onSubmit={salvarMinimo} noValidate className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <Campo rotulo={`Quantidade Mínima para Alerta (${i.unidade})`} inputMode="decimal" autoComplete="off" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
            <CampoSeletor rotulo="Alertar" value={alertaQuando} onChange={(e) => setAlertaQuando(e.target.value as AlertaQuando)}>
              {(Object.keys(ROTULO_DO_ALERTA) as AlertaQuando[]).map((a) => (
                <option key={a} value={a}>
                  {ROTULO_DO_ALERTA[a]}
                </option>
              ))}
            </CampoSeletor>
            <Button type="submit" variant="outline" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando…' : 'Salvar Mínimo'}
            </Button>
          </form>
        </section>
        <ListaDeErros erros={mensagens} />
      </div>
    </Janela>
  );
}
