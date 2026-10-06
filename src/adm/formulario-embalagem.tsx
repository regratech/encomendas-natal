import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import type { Embalagem } from '@/dominio/produtos';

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

/** Formulário de embalagem (nova ou existente): Nome, Custo, Unidade e Descrição. */
export function FormularioEmbalagem(props: { inicial?: Embalagem; aoSalvar(e: Embalagem): void; aoCancelar(): void }) {
  const { inicial, aoSalvar, aoCancelar } = props;
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [custo, setCusto] = useState(inicial ? String(inicial.custo).replace('.', ',') : '');
  const [unidade, setUnidade] = useState(inicial?.unidade ?? 'unidade');
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '');
  const [erros, setErros] = useState<{ nome?: string; custo?: string }>({});

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    const valor = lerCusto(custo);
    const novos = {
      nome: nome.trim() ? undefined : 'Informe o nome',
      custo: valor === null ? 'Informe o custo, por exemplo 12,50' : undefined,
    };
    setErros(novos);
    if (novos.nome || valor === null) return;
    aoSalvar({
      id: inicial?.id ?? `${slug(nome) || 'embalagem'}-${crypto.randomUUID().slice(0, 6)}`,
      nome: nome.trim(),
      custo: valor,
      unidade: unidade.trim() || 'unidade',
      ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
    });
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
      <Campo rotulo="Custo (R$)" inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} erro={erros.custo} />
      <Campo rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} />
      <Campo rotulo="Descrição (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit">Salvar</Button>
      </div>
    </form>
  );
}
