import { LayoutGrid, LayoutList, Monitor, Smartphone, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { useSalvarConfiguracao } from '@/adm/usar-salvar-configuracao';
import { Alerta } from '@/componentes/pagina';
import { useConfiguracao } from '@/dados/consultas';
import { MODO_DA_VITRINE_PADRAO, MODOS_DE_EXIBICAO, modoDaVitrineDe, type ModoDaVitrine, type ModoDeExibicao } from '@/dominio/vitrine-publica';
import { cn } from '@/lib/utils';

const ICONES: Record<ModoDeExibicao, LucideIcon> = { lista: LayoutList, cartoes: LayoutGrid };
const TELAS: { id: keyof ModoDaVitrine; nome: string; icone: LucideIcon }[] = [
  { id: 'computador', nome: 'No computador', icone: Monitor },
  { id: 'celular', nome: 'No celular', icone: Smartphone },
];

/**
 * Parte de Identidade visual (26/10/2026): como a loja mostra os produtos, à parte no computador e no celular: "Lista"
 * (as linhas de sempre) ou "Cartões" (a grade com foto). Fica na configuração do buffet e vale para a loja na hora.
 */
export function SecaoProdutosNaLoja() {
  const atual = useConfiguracao();
  const id = useId();
  const [modo, setModo] = useState<ModoDaVitrine>(MODO_DA_VITRINE_PADRAO);
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setModo(modoDaVitrineDe(atual.data.modoDaVitrine));
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    salvar.mutate({ modoDaVitrine: modo });
  }

  return (
    <SecaoDeConfiguracao titulo="Produtos na loja" icone={LayoutGrid}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao className="sm:grid-cols-2">
            {TELAS.map((tela) => (
              <fieldset key={tela.id} className="grid min-w-0 gap-2">
                <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <tela.icone className="h-4 w-4 text-fraca" aria-hidden />
                  {tela.nome}
                </legend>
                <div role="radiogroup" aria-label={tela.nome} className="grid grid-cols-2 gap-2">
                  {MODOS_DE_EXIBICAO.map((m) => {
                    const Icone = ICONES[m.id];
                    const escolhido = modo[tela.id] === m.id;
                    return (
                      <label
                        key={m.id}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-1.5 rounded-md border bg-card px-3 py-3 text-center transition-colors focus-within:outline-none focus-within:ring-2 focus-within:ring-ring',
                          escolhido ? 'border-primary ring-[3px] ring-accent' : 'border-input hover:border-primary/50',
                        )}
                      >
                        <input
                          type="radio"
                          name={`${id}-${tela.id}`}
                          className="sr-only"
                          checked={escolhido}
                          onChange={() => {
                            setModo((atualModo) => ({ ...atualModo, [tela.id]: m.id }));
                            setSalvo(false);
                          }}
                        />
                        <Icone className={cn('h-6 w-6', escolhido ? 'text-primary-forte' : 'text-fraca')} aria-hidden />
                        <span className="text-[14px] font-semibold">{m.nome}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar produtos na loja" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
