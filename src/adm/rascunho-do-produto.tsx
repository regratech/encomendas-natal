import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import type { ProdutoComCusto } from '@/dados/consultas';
import type { Produto } from '@/dominio/produtos';
import { lerCampoDePreco, type CampoEditavel } from './campo-de-preco';
import { useSalvarProduto } from './usar-salvar-produto';

type PedirParaSair = (acao: () => void) => void;
const GuardaDeSaida = createContext<{ registrar(pedir: PedirParaSair | null): void; sairCom: PedirParaSair } | null>(null);

/**
 * Guarda de saída do ADM: a tela com rascunho não salvo se registra aqui, e ações de fora dela (o Sair do topo)
 * passam por `useSairComGuarda`, que mostra o mesmo "Deseja sair sem salvar?" antes de agir.
 */
export function ProvedorDaGuardaDeSaida({ children }: { children: ReactNode }) {
  const pedir = useRef<PedirParaSair | null>(null);
  const valor = useMemo(
    () => ({
      registrar: (p: PedirParaSair | null) => {
        pedir.current = p;
      },
      sairCom: (acao: () => void) => (pedir.current ? pedir.current(acao) : acao()),
    }),
    [],
  );
  return <GuardaDeSaida.Provider value={valor}>{children}</GuardaDeSaida.Provider>;
}

/** Executa a ação já, ou pergunta antes se a tela aberta tem mudanças não salvas. */
export function useSairComGuarda(): PedirParaSair {
  const guarda = useContext(GuardaDeSaida);
  return useCallback((acao: () => void) => (guarda ? guarda.sairCom(acao) : acao()), [guarda]);
}

const CAMPOS: CampoEditavel[] = ['porPax', 'pesoUnitario', 'percentualVenda'];
const textosDe = (p: Produto) => ({ porPax: String(p.porPax), pesoUnitario: String(p.pesoUnitario), percentualVenda: String(p.percentualVenda) });

/**
 * O rascunho da janela e da página do produto: Por pax, Peso unitário, % de venda e embalagem ficam guardados aqui até
 * Salvar. `produto` é o rascunho aplicado ao produto (só os números válidos), para os valores calculados acompanharem.
 * Salvar grava só os campos mudados, relendo o produto guardado (o custo da planilha não é sobrescrito).
 */
export function useRascunhoDoProduto(guardado: ProdutoComCusto) {
  const { salvar, salvo } = useSalvarProduto(guardado.id);
  // `base`: os valores de quando a janela abriu (ou do último Salvar); mudança é o que difere dela.
  const [base, setBase] = useState<Pick<Produto, CampoEditavel | 'embalagemId'>>(() => ({
    porPax: guardado.porPax,
    pesoUnitario: guardado.pesoUnitario,
    percentualVenda: guardado.percentualVenda,
    embalagemId: guardado.embalagemId,
  }));
  const [textos, setTextos] = useState<Record<CampoEditavel, string>>(() => textosDe(guardado));
  const [embalagemId, setEmbalagemId] = useState(guardado.embalagemId);
  const [tentouSalvar, setTentouSalvar] = useState(false);

  const lidos = CAMPOS.map((campo) => ({ campo, ...lerCampoDePreco(campo, textos[campo]) }));
  const erros = Object.fromEntries(lidos.map((l) => [l.campo, l.erro])) as Partial<Record<CampoEditavel, string>>;
  const mudancas: Partial<Produto> = {};
  for (const l of lidos) if (l.valor !== undefined && l.valor !== base[l.campo]) mudancas[l.campo] = l.valor;
  if (embalagemId !== base.embalagemId) mudancas.embalagemId = embalagemId;
  const valido = lidos.every((l) => l.valor !== undefined);
  // Texto inválido também é mudança: sair descartaria o que foi digitado.
  const mudou = !valido || Object.keys(mudancas).length > 0;
  const produto: ProdutoComCusto = { ...guardado, ...Object.fromEntries(lidos.filter((l) => l.valor !== undefined).map((l) => [l.campo, l.valor])), embalagemId };

  function salvarRascunho() {
    setTentouSalvar(true);
    if (!valido || !mudou || salvar.isPending) return;
    salvar.mutate(mudancas, { onSuccess: () => setBase((b) => ({ ...b, ...mudancas })) });
  }

  return {
    produto,
    textos,
    erros,
    mostrarErros: tentouSalvar,
    mudar: (campo: CampoEditavel) => (texto: string) => setTextos((t) => ({ ...t, [campo]: texto })),
    embalagemId,
    mudarEmbalagem: setEmbalagemId,
    mudou,
    salvar: salvarRascunho,
    salvando: salvar.isPending,
    salvo,
    falhou: salvar.isError,
  };
}

/**
 * Pergunta antes de perder o rascunho. `pedirParaSair(acao)` executa a ação na hora se não há mudança; senão abre o aviso.
 * Com mudanças, também segura os links internos da tela (o app usa BrowserRouter, sem `useBlocker`) e o recarregar/fechar
 * do navegador (`beforeunload`). Também se registra na guarda de saída do ADM (o Sair do topo pergunta).
 * O Voltar do navegador (popstate) não é interceptado: com BrowserRouter não há como bloqueá-lo.
 */
export function useAvisoDeSair(mudou: boolean) {
  const navegar = useNavigate();
  const guarda = useContext(GuardaDeSaida);
  const [pendente, setPendente] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!mudou || !guarda) return;
    guarda.registrar((acao) => setPendente(() => acao));
    return () => guarda.registrar(null);
  }, [mudou, guarda]);

  const pedirParaSair = useCallback(
    (acao: () => void) => {
      if (mudou) setPendente(() => acao);
      else acao();
    },
    [mudou],
  );

  useEffect(() => {
    if (!mudou) return;
    const aoDescarregar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    // Na fase de captura, antes do React Router tratar o clique no <Link>.
    const aoClicar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const destino = new URL(link.href, window.location.href);
      if (destino.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      setPendente(() => () => navegar(destino.pathname + destino.search + destino.hash));
    };
    window.addEventListener('beforeunload', aoDescarregar);
    document.addEventListener('click', aoClicar, true);
    return () => {
      window.removeEventListener('beforeunload', aoDescarregar);
      document.removeEventListener('click', aoClicar, true);
    };
  }, [mudou, navegar]);

  const aviso = (
    <AvisoDeSairSemSalvar
      aberto={pendente !== null}
      aoContinuar={() => setPendente(null)}
      aoSair={() => {
        const acao = pendente;
        setPendente(null);
        acao?.();
      }}
    />
  );
  return { pedirParaSair, aviso };
}

/** "Deseja sair sem salvar?": Continuar editando (fecha o aviso) ou Sair sem salvar (descarta o rascunho). */
function AvisoDeSairSemSalvar({ aberto, aoContinuar, aoSair }: { aberto: boolean; aoContinuar(): void; aoSair(): void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && aoContinuar()}>
      <DialogContent role="alertdialog" className="max-w-sm [&>button:last-child]:hidden">
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl">Deseja sair sem salvar?</DialogTitle>
          <DialogDescription>As mudanças que não foram salvas serão perdidas.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={aoSair}>
            Sair sem salvar
          </Button>
          <Button onClick={aoContinuar} autoFocus>
            Continuar editando
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
