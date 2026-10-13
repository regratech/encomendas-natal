import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { invalidarEstoque } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { lerNumero } from '@/dominio/dinheiro';
import { ROTULOS_DA_IMPORTACAO as ROTULOS } from '@/dominio/importacao';
import { categoriasDosInsumos, UNIDADES, validarInsumo, type AlertaQuando, type DadosDoInsumo, type Insumo, type Unidade } from '@/dominio/insumos';
import { emTitulo } from '@/lib/titulo';
import { CampoSeletor, Dado, Janela, ListaDeErros, mensagemDoErro, quantidadeComUnidade, RodapeDaJanela, textoDoNumero } from './estoque-comum';

export const ROTULO_DO_ALERTA: Record<AlertaQuando, string> = { atingir: 'Ao Atingir', abaixo: 'Ao Ficar Abaixo' };

/** Campo opcional: vazio não é guardado; texto que não é número vira `NaN` (as regras recusam). */
const opcional = (texto: string) => (texto.trim() === '' ? undefined : (lerNumero(texto) ?? Number.NaN));
/** Campo obrigatório: sem número, as regras pedem o campo. */
const obrigatorio = (texto: string) => lerNumero(texto) ?? (undefined as unknown as number);

/**
 * Cadastro e edição de um insumo, com os campos que a dona listou. O saldo não é campo: aparece só para leitura (muda
 * por Entrada, Perda e Ajuste). As regras são as do domínio (`validarInsumo`) e valem de novo no servidor.
 */
export function JanelaDoInsumo({ inicial, insumos, aoFechar, aoSalvar }: { inicial?: Insumo; insumos: readonly Insumo[]; aoFechar(): void; aoSalvar(salvo: Insumo): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const idDasCategorias = useId();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? '');
  const [subcategoria, setSubcategoria] = useState(inicial?.subcategoria ?? '');
  const [peso, setPeso] = useState(textoDoNumero(inicial?.pesoPorEmbalagemG));
  const [preco, setPreco] = useState(textoDoNumero(inicial?.precoPorEmbalagem));
  const [unidade, setUnidade] = useState<Unidade | ''>(inicial?.unidade ?? '');
  const [quantidade, setQuantidade] = useState(textoDoNumero(inicial?.quantidadeNaEmbalagem));
  const [minimo, setMinimo] = useState(textoDoNumero(inicial?.estoqueMinimo));
  const [alertaQuando, setAlertaQuando] = useState<AlertaQuando>(inicial?.alertaQuando ?? 'atingir');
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
    const pesoPorEmbalagemG = opcional(peso);
    const estoqueMinimo = opcional(minimo);
    const dados: DadosDoInsumo = {
      ...(inicial ? { id: inicial.id } : {}),
      nome,
      categoria,
      ...(subcategoria.trim() ? { subcategoria } : {}),
      unidade: unidade as Unidade,
      ...(pesoPorEmbalagemG !== undefined ? { pesoPorEmbalagemG } : {}),
      precoPorEmbalagem: obrigatorio(preco),
      quantidadeNaEmbalagem: obrigatorio(quantidade),
      ...(estoqueMinimo !== undefined ? { estoqueMinimo } : {}),
      alertaQuando,
    };
    const recusas = validarInsumo(dados, insumos).map((m) => emTitulo(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não Foi Possível Salvar O Insumo.')] : [];
  return (
    <Janela titulo={inicial ? 'Editar Insumo' : 'Novo Insumo'} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo={ROTULOS.nome} autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo rotulo={ROTULOS.categoria} autoComplete="off" list={idDasCategorias} value={categoria} onChange={(e) => setCategoria(e.target.value)} />
        <datalist id={idDasCategorias}>
          {categoriasDosInsumos(insumos).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Campo rotulo={ROTULOS.subcategoria} autoComplete="off" value={subcategoria} onChange={(e) => setSubcategoria(e.target.value)} />
        <Campo rotulo={ROTULOS.pesoPorEmbalagemG} inputMode="decimal" autoComplete="off" value={peso} onChange={(e) => setPeso(e.target.value)} />
        <Campo rotulo={ROTULOS.precoPorEmbalagem} inputMode="decimal" autoComplete="off" value={preco} onChange={(e) => setPreco(e.target.value)} />
        <CampoSeletor rotulo={ROTULOS.unidade} value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade | '')}>
          <option value="">Escolha</option>
          {UNIDADES.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </CampoSeletor>
        <Campo rotulo={ROTULOS.quantidadeNaEmbalagem} inputMode="decimal" autoComplete="off" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
        <Campo rotulo={ROTULOS.estoqueMinimo} inputMode="decimal" autoComplete="off" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
        <CampoSeletor rotulo="Alertar" value={alertaQuando} onChange={(e) => setAlertaQuando(e.target.value as AlertaQuando)}>
          {(Object.keys(ROTULO_DO_ALERTA) as AlertaQuando[]).map((a) => (
            <option key={a} value={a}>
              {ROTULO_DO_ALERTA[a]}
            </option>
          ))}
        </CampoSeletor>
        {inicial && (
          <dl>
            <Dado rotulo="Saldo Em Estoque">{quantidadeComUnidade(inicial.saldo, inicial.unidade)}</Dado>
          </dl>
        )}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}
