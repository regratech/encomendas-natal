import { FileSpreadsheet, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { useInsumos } from '@/dados/consultas-estoque';
import { formatarReais } from '@/dominio/dinheiro';
import type { TipoDeMovimentacao } from '@/dominio/estoque';
import { categoriasDosInsumos, grandezaDe, precoBase, situacaoDoEstoque, type Grandeza, type Insumo, type SituacaoDoEstoque } from '@/dominio/insumos';
import { AcoesDoEstoque, AvisoDeSucesso, Dado, JanelaDeMovimentacao, JanelaDoHistorico, quantidadeComUnidade, SeloDoEstoque, semAcento } from './estoque-comum';
import { JanelaDoInsumo } from './formulario-insumo';

/** A unidade do custo de cada medida: por kg, por L ou por und. */
const UNIDADE_DO_CUSTO: Record<Grandeza, string> = { massa: 'kg', volume: 'L', unidade: 'und' };
const SITUACOES: readonly SituacaoDoEstoque[] = ['Normal', 'Baixo', 'Zerado'];
/** Os lançamentos que a dona faz à mão num insumo (o consumo fica para a baixa da cozinha). */
const LANCAMENTOS: readonly TipoDeMovimentacao[] = ['compra', 'perda', 'ajuste'];
const SEM_CATEGORIA = '__sem_categoria__';

type Aberta = { janela: 'novo' } | { janela: 'editar' | 'historico'; id: string } | { janela: 'lancar'; id: string; tipo: TipoDeMovimentacao } | null;

/**
 * `/adm/insumos`: o cadastro de insumos com o saldo de cada um. Busca, filtros por categoria e por situação do estoque,
 * cadastro e edição numa janela, lançamentos (Entrada, Perda, Ajuste) e o histórico de cada item. A importação por
 * planilha fica em "Importar Planilha".
 */
export function Insumos() {
  const lista = useInsumos();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [situacao, setSituacao] = useState<SituacaoDoEstoque | ''>('');
  const [aberta, setAberta] = useState<Aberta>(null);
  const [aviso, setAviso] = useState('');

  const insumos = lista.data ?? [];
  const termo = semAcento(busca.trim());
  const visiveis = insumos
    .filter(
      (i) =>
        (!termo || semAcento(`${i.nome} ${i.categoria} ${i.subcategoria ?? ''}`).includes(termo)) &&
        (!categoria || (categoria === SEM_CATEGORIA ? !i.categoria.trim() : i.categoria.trim() === categoria)) &&
        (!situacao || situacaoDoEstoque(i) === situacao),
    )
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const doItem = aberta && 'id' in aberta ? insumos.find((i) => i.id === aberta.id) : undefined;

  function abrir(janela: Aberta) {
    setAviso('');
    setAberta(janela);
  }
  function concluir(mensagem: string) {
    setAberta(null);
    setAviso(mensagem);
  }

  return (
    <>
      <Cabecalho
        titulo="Insumos"
        acao={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/adm/insumos/importar">
                <FileSpreadsheet aria-hidden />
                Importar Planilha
              </Link>
            </Button>
            <Button onClick={() => abrir({ janela: 'novo' })}>
              <Plus aria-hidden />
              Novo Insumo
            </Button>
          </div>
        }
      />
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não Foi Possível Carregar Os Insumos.</Alerta>}
      {lista.isLoading && <Carregando />}
      {lista.data && (
        <>
          <div className="mb-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_13rem_13rem]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input type="search" aria-label="Buscar Insumo" placeholder="Buscar Insumo" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <Seletor aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Todas As Categorias</option>
              {categoriasDosInsumos(insumos).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {insumos.some((i) => !i.categoria.trim()) && <option value={SEM_CATEGORIA}>Sem Categoria</option>}
            </Seletor>
            <Seletor aria-label="Situação Do Estoque" value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoDoEstoque | '')}>
              <option value="">Todas As Situações</option>
              {SITUACOES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Seletor>
          </div>
          {!insumos.length ? (
            <p className="cartao p-5 text-muted-foreground">Nenhum Insumo Cadastrado.</p>
          ) : !visiveis.length ? (
            <p className="py-10 text-center text-muted-foreground">Nenhum Insumo Encontrado.</p>
          ) : (
            <ul aria-label="Insumos" className="grid gap-3">
              {visiveis.map((i) => (
                <LinhaDoInsumo key={i.id} insumo={i} abrir={abrir} />
              ))}
            </ul>
          )}
        </>
      )}

      {aberta?.janela === 'novo' && <JanelaDoInsumo insumos={insumos} aoFechar={() => setAberta(null)} aoSalvar={() => concluir('Insumo Salvo.')} />}
      {aberta?.janela === 'editar' && doItem && (
        <JanelaDoInsumo inicial={doItem} insumos={insumos} aoFechar={() => setAberta(null)} aoSalvar={() => concluir('Insumo Salvo.')} />
      )}
      {aberta?.janela === 'lancar' && doItem && (
        <JanelaDeMovimentacao alvo="insumo" item={doItem} tipo={aberta.tipo} aoFechar={() => setAberta(null)} aoLancar={() => concluir('Movimentação Lançada.')} />
      )}
      {aberta?.janela === 'historico' && doItem && <JanelaDoHistorico alvo="insumo" item={doItem} aoFechar={() => setAberta(null)} />}
    </>
  );
}

function LinhaDoInsumo({ insumo: i, abrir }: { insumo: Insumo; abrir(janela: Aberta): void }) {
  const grupo = [i.categoria, i.subcategoria].filter((t) => t?.trim()).join(' · ');
  return (
    <li className="cartao p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-semibold">{i.nome}</p>
          {grupo && <p className="break-words text-[13px] text-muted-foreground">{grupo}</p>}
        </div>
        <SeloDoEstoque situacao={situacaoDoEstoque(i)} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Dado rotulo="Unidade">{i.unidade}</Dado>
        <Dado rotulo="Preço Por Embalagem">
          {formatarReais(i.precoPorEmbalagem)} / {quantidadeComUnidade(i.quantidadeNaEmbalagem, i.unidade)}
        </Dado>
        <Dado rotulo="Custo">
          {formatarReais(precoBase(i))} / {UNIDADE_DO_CUSTO[grandezaDe(i.unidade)]}
        </Dado>
        <Dado rotulo="Saldo">
          <span className="font-semibold">{quantidadeComUnidade(i.saldo, i.unidade)}</span>
        </Dado>
      </dl>
      <AcoesDoEstoque
        nome={i.nome}
        tipos={LANCAMENTOS}
        aoLancar={(tipo) => abrir({ janela: 'lancar', id: i.id, tipo })}
        aoVerHistorico={() => abrir({ janela: 'historico', id: i.id })}
        aoEditar={() => abrir({ janela: 'editar', id: i.id })}
      />
    </li>
  );
}
