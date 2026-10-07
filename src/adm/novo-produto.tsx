import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { useReceitas } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { normalizarNome } from '@/dominio/custos';
import { lerNumero } from '@/dominio/dinheiro';
import { CATEGORIAS, slugDoNome, type Categoria, type Embalagem, type Produto } from '@/dominio/produtos';
import { lerCampoDePreco, SeletorDeEmbalagem } from './campo-de-preco';
import { JanelaDaEmbalagem, lerCusto } from './formulario-embalagem';

type Erros = Partial<Record<'nome' | 'categoria' | 'unidade' | 'porPax' | 'pesoUnitario' | 'pesoReceita' | 'custo' | 'percentualVenda', string>>;

/** Grava um produto novo e atualiza a lista do ADM e a loja. */
function useCriarProduto() {
  const { produtos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: (p: Produto) => produtos.salvar(p),
    onSuccess: () => void consultas.invalidateQueries({ queryKey: ['produtos'] }),
  });
}

/** Select com rótulo e mensagem, no visual dos campos (`campo-caixa`). */
function CampoDeEscolha({ rotulo, erro, children, ...props }: { rotulo: string; erro?: string; children: ReactNode } & ComponentProps<'select'>) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <select id={id} className="campo-caixa h-10 w-full px-3 text-sm" aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${id}-erro` : undefined} {...props}>
        {children}
      </select>
      {erro && (
        <p id={`${id}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

/**
 * Janela "Novo produto": os campos da planilha (Nome, Categoria, UND, Por pax, Peso unitário, Peso da receita, Custo,
 * % de venda, Embalagem e Receita). O custo digitado é o custo da planilha; o id é o slug do nome; nasce à venda.
 */
export function JanelaNovoProduto({ aberta, produtos, embalagens, aoFechar }: { aberta: boolean; produtos: Produto[]; embalagens: Embalagem[]; aoFechar(): void }) {
  return (
    <JanelaDaEmbalagem aberta={aberta} titulo="Novo produto" aoFechar={aoFechar}>
      {aberta && <FormularioNovoProduto produtos={produtos} embalagens={embalagens} aoFechar={aoFechar} />}
    </JanelaDaEmbalagem>
  );
}

function FormularioNovoProduto({ produtos, embalagens, aoFechar }: { produtos: Produto[]; embalagens: Embalagem[]; aoFechar(): void }) {
  const receitas = useReceitas();
  const criar = useCriarProduto();
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [unidade, setUnidade] = useState('');
  const [porPax, setPorPax] = useState('');
  const [pesoUnitario, setPesoUnitario] = useState('');
  const [pesoReceita, setPesoReceita] = useState('');
  const [custo, setCusto] = useState('');
  const [percentualVenda, setPercentualVenda] = useState('');
  const [embalagemId, setEmbalagemId] = useState(embalagens[0]?.id ?? '');
  const [receitaId, setReceitaId] = useState('');
  const [erros, setErros] = useState<Erros>({});

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    const nomeLimpo = nome.trim();
    const id = slugDoNome(nomeLimpo);
    const repetido = produtos.some((p) => normalizarNome(p.nome) === normalizarNome(nomeLimpo) || p.id === id);
    const pax = lerCampoDePreco('porPax', porPax);
    const peso = lerCampoDePreco('pesoUnitario', pesoUnitario);
    const venda = lerCampoDePreco('percentualVenda', percentualVenda);
    const receita = lerNumero(pesoReceita);
    const valorDoCusto = lerCusto(custo);
    const novos: Erros = {
      nome: !nomeLimpo ? 'Informe o nome' : !id ? 'Use letras ou números no nome' : repetido ? 'Já existe um produto com esse nome.' : undefined,
      categoria: categoria ? undefined : 'Escolha a categoria',
      unidade: unidade.trim() ? undefined : 'Informe a unidade',
      porPax: pax.erro,
      pesoUnitario: peso.erro,
      pesoReceita: receita !== null && receita > 0 ? undefined : 'Use um valor maior que zero',
      custo: valorDoCusto === null ? 'Informe o custo, por exemplo 12,50' : undefined,
      percentualVenda: venda.erro,
    };
    setErros(novos);
    if (Object.values(novos).some(Boolean) || pax.valor === undefined || peso.valor === undefined || venda.valor === undefined || receita === null || valorDoCusto === null) return;
    criar.mutate(
      {
        id,
        nome: nomeLimpo,
        categoria: categoria as Categoria,
        unidade: unidade.trim(),
        porPax: pax.valor,
        pesoUnitario: peso.valor,
        pesoReceita: receita,
        custo: valorDoCusto,
        percentualVenda: venda.valor,
        embalagemId,
        ...(receitaId ? { receitaId } : {}),
        ativo: true,
      },
      { onSuccess: aoFechar },
    );
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
      <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <CampoDeEscolha rotulo="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} erro={erros.categoria}>
          <option value="">Escolha</option>
          {CATEGORIAS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </CampoDeEscolha>
        <Campo rotulo="UND" value={unidade} onChange={(e) => setUnidade(e.target.value)} erro={erros.unidade} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Por pax" inputMode="decimal" className="numeros" value={porPax} onChange={(e) => setPorPax(e.target.value)} erro={erros.porPax} />
        <Campo rotulo="% de venda" inputMode="decimal" className="numeros" value={percentualVenda} onChange={(e) => setPercentualVenda(e.target.value)} erro={erros.percentualVenda} />
        <Campo rotulo="Peso unitário (g)" inputMode="decimal" className="numeros" value={pesoUnitario} onChange={(e) => setPesoUnitario(e.target.value)} erro={erros.pesoUnitario} />
        <Campo rotulo="Peso da receita (g)" inputMode="decimal" className="numeros" value={pesoReceita} onChange={(e) => setPesoReceita(e.target.value)} erro={erros.pesoReceita} />
      </div>
      <Campo rotulo="Custo (R$)" inputMode="decimal" className="numeros" value={custo} onChange={(e) => setCusto(e.target.value)} erro={erros.custo} />
      <div className="space-y-1.5">
        <Label htmlFor="embalagem-do-novo-produto">Embalagem</Label>
        <SeletorDeEmbalagem id="embalagem-do-novo-produto" className="campo-caixa h-10 w-full px-3 text-sm" embalagens={embalagens} valor={embalagemId} aoMudar={setEmbalagemId} />
      </div>
      <CampoDeEscolha rotulo="Receita" value={receitaId} onChange={(e) => setReceitaId(e.target.value)}>
        <option value="">Sem receita</option>
        {(receitas.data ?? []).map((r) => (
          <option key={r.id} value={r.id}>
            {r.titulo}
          </option>
        ))}
      </CampoDeEscolha>
      {criar.isError && <Alerta className="mb-0">{criar.error instanceof ErroDeAcesso ? criar.error.message : 'Não foi possível salvar o produto.'}</Alerta>}
      <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={criar.isPending}>
          Salvar
        </Button>
      </div>
    </form>
  );
}
