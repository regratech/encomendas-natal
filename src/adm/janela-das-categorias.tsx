import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCategorias, useCategorias } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { mesmaCategoria } from '@/dominio/categorias';
import { ErroDeAcesso } from '@/dominio/erros';
import type { Produto } from '@/dominio/produtos';
import { Janela } from './estoque-comum';

/** O que está aberto na janela: o campo da nova categoria, o de renomear uma, ou a pergunta de excluir uma. */
type Modo = { tipo: 'nova' } | { tipo: 'renomear'; nome: string } | { tipo: 'excluir'; nome: string };

/**
 * A janela "Categorias da vitrine" de Produtos (pedido da dona de 04/11/2026): a lista na ordem das abas da vitrine, com
 * setas, renomear, excluir (escolhendo para onde vão os produtos, se houver) e a nova categoria. As recusas do
 * repositório aparecem junto da ação.
 */
export function JanelaDasCategorias({ produtos, aoFechar }: { produtos: Produto[]; aoFechar(): void }) {
  const { categorias: repo } = useRepositorios();
  const consultas = useQueryClient();
  const lista = useCategorias().data ?? [];
  const [modo, setModo] = useState<Modo | null>(null);
  const [texto, setTexto] = useState('');
  const [destino, setDestino] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const executar = useMutation({
    mutationFn: ({ acao }: { acao: () => Promise<unknown>; fecha: boolean }) => acao(),
    onSuccess: async (_, { fecha }) => {
      await invalidarCategorias(consultas);
      // as setas não mexem no painel aberto (renomear / nova), nem no que foi digitado nele
      if (fecha) {
        setModo(null);
        setErro(null);
      }
    },
    onError: (e) => setErro(e instanceof ErroDeAcesso ? e.message : 'Não foi possível salvar.'),
  });
  const rodar = (acao: () => Promise<unknown>, fecha = true) => executar.mutate({ acao, fecha });

  const abrir = (m: Modo, valor = '') => {
    setModo(m);
    setTexto(valor);
    setDestino('');
    setErro(null);
  };
  const emUso = (nome: string) => produtos.filter((p) => mesmaCategoria(p.categoria, nome)).length;
  const fechar = () => {
    setModo(null);
    setErro(null);
  };

  return (
    <Janela titulo="Categorias da vitrine" aoFechar={aoFechar}>
      <div className="space-y-4 p-6">
        <ul className="cartao overflow-hidden">
          {lista.map((nome, i) => (
            <li key={nome} className="border-t border-border/60 first:border-t-0">
              <div className="flex items-center gap-1 py-2 pl-4 pr-2">
                <span className="min-w-0 flex-1 break-words font-medium">{nome}</span>
                <Button variant="ghost" size="icon" aria-label={`Subir ${nome}`} disabled={i === 0 || executar.isPending} onClick={() => rodar(() => repo.mover(nome, 'acima'), false)}>
                  <ChevronUp aria-hidden />
                </Button>
                <Button variant="ghost" size="icon" aria-label={`Descer ${nome}`} disabled={i === lista.length - 1 || executar.isPending} onClick={() => rodar(() => repo.mover(nome, 'abaixo'), false)}>
                  <ChevronDown aria-hidden />
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Renomear ${nome}`} onClick={() => abrir({ tipo: 'renomear', nome }, nome)}>
                  Renomear
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Excluir ${nome}`} onClick={() => abrir({ tipo: 'excluir', nome })}>
                  Excluir
                </Button>
              </div>
              {modo?.tipo === 'renomear' && modo.nome === nome && (
                <CampoDoNome texto={texto} aoMudar={setTexto} erro={erro} ocupado={executar.isPending} aoCancelar={fechar} aoSalvar={() => rodar(() => repo.renomear(nome, texto))} />
              )}
              {modo?.tipo === 'excluir' && modo.nome === nome && (
                <PerguntaDeExcluir
                  nome={nome}
                  quantos={emUso(nome)}
                  outras={lista.filter((c) => !mesmaCategoria(c, nome))}
                  destino={destino}
                  aoEscolher={setDestino}
                  erro={erro}
                  ocupado={executar.isPending}
                  aoCancelar={fechar}
                  aoExcluir={() => rodar(() => repo.excluir(nome, emUso(nome) > 0 ? destino : undefined))}
                />
              )}
            </li>
          ))}
        </ul>
        {modo?.tipo === 'nova' ? (
          <CampoDoNome texto={texto} aoMudar={setTexto} erro={erro} ocupado={executar.isPending} aoCancelar={fechar} aoSalvar={() => rodar(() => repo.criar(texto))} />
        ) : (
          <Button onClick={() => abrir({ tipo: 'nova' })}>
            <Plus aria-hidden /> Nova categoria
          </Button>
        )}
        {erro && !modo && <Alerta>{erro}</Alerta>}
      </div>
    </Janela>
  );
}

/** O campo "Nome da categoria" com Salvar (para a nova e para renomear). */
function CampoDoNome({ texto, aoMudar, erro, ocupado, aoCancelar, aoSalvar }: { texto: string; aoMudar(t: string): void; erro: string | null; ocupado: boolean; aoCancelar(): void; aoSalvar(): void }) {
  const id = useId();
  return (
    <form
      className="space-y-2 bg-muted/40 px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        aoSalvar();
      }}
    >
      <Label htmlFor={id}>Nome da categoria</Label>
      <Input id={id} value={texto} onChange={(e) => aoMudar(e.target.value)} autoFocus />
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={ocupado}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

/** Excluir: a confirmação simples, ou, se há produtos, a escolha da categoria para onde eles vão. */
function PerguntaDeExcluir({
  nome,
  quantos,
  outras,
  destino,
  aoEscolher,
  erro,
  ocupado,
  aoCancelar,
  aoExcluir,
}: {
  nome: string;
  quantos: number;
  outras: string[];
  destino: string;
  aoEscolher(d: string): void;
  erro: string | null;
  ocupado: boolean;
  aoCancelar(): void;
  aoExcluir(): void;
}) {
  const id = useId();
  return (
    <div className="space-y-2 bg-muted/40 px-4 py-3">
      <p className="font-medium">{`Excluir a categoria ${nome}?`}</p>
      {quantos > 0 && (
        <>
          <p id={id}>{`${quantos} produtos estão nela. Para qual categoria eles vão?`}</p>
          <Seletor aria-labelledby={id} value={destino} onChange={(e) => aoEscolher(e.target.value)}>
            <option value="" />
            {outras.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Seletor>
        </>
      )}
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button disabled={ocupado} onClick={aoExcluir}>
          {quantos > 0 ? 'Mover e excluir' : 'Excluir'}
        </Button>
      </div>
    </div>
  );
}
