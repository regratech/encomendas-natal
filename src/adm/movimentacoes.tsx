import { Search } from 'lucide-react';
import { useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { useInsumos, useMovimentacoes, usePreparos } from '@/dados/consultas-estoque';
import { TIPOS_DE_MOVIMENTACAO, type AlvoDoEstoque, type Movimentacao, type TipoDeMovimentacao } from '@/dominio/estoque';
import { ListaDeMovimentacoes, ROTULO_DO_TIPO, rotuloDaOrigem, semAcento } from './estoque-comum';

/**
 * `/adm/movimentacoes`: o histórico completo do estoque (insumos e preparos prontos), a mais nova primeiro, com filtros
 * por insumo ou preparo, por tipo e por texto (item, origem, responsável ou observação).
 */
export function Movimentacoes() {
  const movimentacoes = useMovimentacoes();
  const insumos = useInsumos();
  const preparos = usePreparos();
  const [busca, setBusca] = useState('');
  const [alvo, setAlvo] = useState<AlvoDoEstoque | ''>('');
  const [tipo, setTipo] = useState<TipoDeMovimentacao | ''>('');

  const nomeDoAlvo = (m: Movimentacao) => (m.alvo === 'insumo' ? insumos.data : preparos.data)?.find((x) => x.id === m.alvoId)?.nome ?? m.alvoId;
  const termo = semAcento(busca.trim());
  const todas = movimentacoes.data ?? [];
  const visiveis = todas.filter(
    (m) =>
      (!alvo || m.alvo === alvo) &&
      (!tipo || m.tipo === tipo) &&
      (!termo || semAcento(`${nomeDoAlvo(m)} ${rotuloDaOrigem(m.origem)} ${m.origem} ${m.responsavel} ${m.observacao ?? ''}`).includes(termo)),
  );
  const carregando = movimentacoes.isLoading || insumos.isLoading || preparos.isLoading;
  const comErro = movimentacoes.isError || insumos.isError || preparos.isError;

  return (
    <>
      <Cabecalho titulo="Movimentações" />
      {comErro && <Alerta>Não Foi Possível Carregar As Movimentações.</Alerta>}
      {carregando && <Carregando />}
      {!carregando && !comErro && (
        <>
          <div className="mb-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_13rem_13rem]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input
                type="search"
                aria-label="Buscar Movimentação"
                placeholder="Item, Origem Ou Responsável"
                className="pl-10"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            <Seletor aria-label="Insumo Ou Preparo" value={alvo} onChange={(e) => setAlvo(e.target.value as AlvoDoEstoque | '')}>
              <option value="">Insumos E Preparos</option>
              <option value="insumo">Insumos</option>
              <option value="preparo">Preparos Prontos</option>
            </Seletor>
            <Seletor aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoDeMovimentacao | '')}>
              <option value="">Todos Os Tipos</option>
              {TIPOS_DE_MOVIMENTACAO.map((t) => (
                <option key={t} value={t}>
                  {ROTULO_DO_TIPO[t]}
                </option>
              ))}
            </Seletor>
          </div>
          {!todas.length ? (
            <p className="cartao p-5 text-muted-foreground">Nenhuma Movimentação.</p>
          ) : !visiveis.length ? (
            <p className="py-10 text-center text-muted-foreground">Nenhuma Movimentação Encontrada.</p>
          ) : (
            <section className="cartao px-4 py-1 sm:px-5">
              <ListaDeMovimentacoes movimentacoes={visiveis} nomeDoAlvo={nomeDoAlvo} />
            </section>
          )}
        </>
      )}
    </>
  );
}
