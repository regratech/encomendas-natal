import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { CATEGORIAS, type Embalagem, type Produto } from '@/dominio/produtos';

/** "12" ou "12,50" viram número; vazio, texto ou negativo viram `null`. */
export function lerCusto(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

function slug(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface Props {
  inicial?: Embalagem;
  /** Com a lista, mostra "Usar nos produtos" (marcados os que já usam esta embalagem). */
  produtos?: Produto[];
  /** `usarEm`: ids dos produtos marcados (só quando há a lista de produtos). */
  aoSalvar(e: Embalagem, usarEm?: string[]): void;
  aoCancelar(): void;
}

/** Formulário de embalagem (nova ou existente): Nome, Custo, Unidade, Descrição e, se houver, os produtos que a usam. */
export function FormularioEmbalagem({ inicial, produtos, aoSalvar, aoCancelar }: Props) {
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [custo, setCusto] = useState(inicial ? String(inicial.custo).replace('.', ',') : '');
  const [unidade, setUnidade] = useState(inicial?.unidade ?? 'unidade');
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '');
  const [erros, setErros] = useState<{ nome?: string; custo?: string }>({});
  // `null` = ainda não mexeu: valem os que já usam esta embalagem.
  const [escolhidos, setEscolhidos] = useState<Set<string> | null>(null);
  const marcados = escolhidos ?? new Set((produtos ?? []).filter((p) => inicial && p.embalagemId === inicial.id).map((p) => p.id));

  function alternar(id: string) {
    const novo = new Set(marcados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    setEscolhidos(novo);
  }

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    const valor = lerCusto(custo);
    const novos = {
      nome: nome.trim() ? undefined : 'Informe o nome',
      custo: valor === null ? 'Informe o custo, por exemplo 12,50' : undefined,
    };
    setErros(novos);
    if (novos.nome || valor === null) return;
    aoSalvar(
      {
        id: inicial?.id ?? `${slug(nome) || 'embalagem'}-${crypto.randomUUID().slice(0, 6)}`,
        nome: nome.trim(),
        custo: valor,
        unidade: unidade.trim() || 'unidade',
        ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
      },
      produtos ? [...marcados] : undefined,
    );
  }

  const grupos = CATEGORIAS.map((categoria) => ({ categoria, itens: (produtos ?? []).filter((p) => p.categoria === categoria) })).filter((g) => g.itens.length > 0);

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
      <Campo rotulo="Custo (R$)" inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} erro={erros.custo} />
      <Campo rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} />
      <Campo rotulo="Descrição (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      {produtos && (
        <fieldset className="grid gap-3">
          <legend className="sobretitulo mb-2">Usar nos produtos</legend>
          <div className="grid max-h-60 gap-3 overflow-y-auto rounded-md border border-border/80 p-3">
            {grupos.map((g) => (
              <fieldset key={g.categoria} className="grid gap-1">
                <legend className="mb-1 text-[12px] font-semibold text-muted-foreground">{g.categoria}</legend>
                {g.itens.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-start gap-2 text-[13px] leading-snug">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} />
                    {p.nome}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit">Salvar</Button>
      </div>
    </form>
  );
}
