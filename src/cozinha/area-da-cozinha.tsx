import { LogOut } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useSessaoDaEquipe } from '@/autenticacao/sessao';
import { useGuardaDaEquipe } from '@/cliente/entrar-da-equipe';
import { BotaoDoTema } from '@/componentes/botao-do-tema';
import { Carregando } from '@/componentes/pagina';
import { LogoDoInicio } from '@/componentes/topo';
import { Button } from '@/componentes/ui/button';
import { podeAcessar } from '@/dominio/permissoes';
import { QuadroDeComandas } from './comandas';

/**
 * `/cozinha`: a tela própria da cozinha (pedido da dona de 14/10/2026), como a do entregador: fora do ADM e da loja,
 * pensada para o tablet da cozinha, com letras e botões grandes. Sem conta, mostra a página de entrar própria da
 * cozinha ali mesmo (06/11/2026; antes, a página única de entrar); com a conta de outro perfil, ao início da tela dela (quem decide é `permissoes.ts`); com a conta
 * da Cozinha, mostra as comandas. Nada do ADM, de cliente além do primeiro nome, de preço ou de pagamento aparece aqui.
 * A equipe da cozinha é cadastrada no ADM.
 */
export function AreaDaCozinha() {
  const { membro, carregando, sair } = useSessaoDaEquipe();
  const podeVer = !!membro && podeAcessar(membro.perfil, 'comandas-da-cozinha');
  const { guarda, propria } = useGuardaDaEquipe(podeVer, 'cozinha');
  // com uma comanda aberta, o título é o dela
  const comandaAberta = useSearchParams()[0].has('pedido');
  // sem a conta da cozinha: a página de entrar própria, sozinha (06/11/2026)
  if (propria) return guarda;
  return (
    <>
      <header className="sticky top-0 z-30 h-16 border-b border-border/80 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-full w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
          <LogoDoInicio />
          <span className="min-w-0 truncate rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background">Cozinha</span>
          <BotaoDoTema className="ml-auto h-11 w-11" />
          {membro && (
            <Button variant="ghost" className="h-11" onClick={sair} aria-label="Sair">
              <LogOut aria-hidden />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
        {carregando && !podeVer ? (
          <Carregando />
        ) : !podeVer || !membro ? (
          guarda
        ) : (
          <>
            {comandaAberta ? (
              <div className="mt-4" />
            ) : (
              <div className="mb-5 mt-6">
                <h1 className="text-[28px] font-semibold leading-tight">Comandas</h1>
                <p className="mt-1 break-words text-muted-foreground">{membro.nome}</p>
              </div>
            )}
            <QuadroDeComandas modo="cozinha" responsavel={membro.nome} />
          </>
        )}
      </main>
    </>
  );
}
