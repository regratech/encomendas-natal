import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useInicio } from '@/autenticacao/sessao';
import { BotaoDoTema } from '@/componentes/botao-do-tema';
import { Logo } from '@/componentes/logo';
import { cn } from '@/lib/utils';

/**
 * O logo que leva ao início da tela de QUEM ESTÁ USANDO (rodada 5): a loja para o cliente e para quem não entrou, o
 * painel para o administrador, `/cozinha` para a cozinha e `/entregador` para o entregador, em todas as telas. É um
 * link comum: numa tela com mudanças não salvas, o aviso "Deseja Sair sem Salvar?" de sempre pergunta antes.
 */
export function LogoDoInicio(props: { altura?: number; className?: string; classeDoLink?: string; aoClicar?(): void; rotulo?: string; children?: ReactNode }) {
  const { altura = 22, className, classeDoLink, aoClicar, rotulo, children } = props;
  const inicio = useInicio();
  return (
    <Link
      to={inicio}
      title="Início"
      aria-label={rotulo}
      onClick={aoClicar}
      className={cn('shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', classeDoLink)}
    >
      {children ?? <Logo altura={altura} className={className} decorativa={!!rotulo} />}
    </Link>
  );
}

/**
 * Barra do topo das duas áreas: na loja (cliente), só a logo; na administração, o ☰ (`esquerda`) e a logo, sem selo
 * nenhum ao lado (decisão da dona). A logo sempre leva ao início da tela de quem está usando (`LogoDoInicio`).
 * No cliente, a logo fica colada à esquerda e as ações (`direita`) coladas à direita, em qualquer largura, nas mesmas
 * bordas do conteúdo da página (mesmo recuo lateral e mesma largura máxima do `main`). Nas duas, o botão do sol/lua
 * (Modo Claro e Modo Escuro) vem antes das ações.
 */
export function Topo(props: { area: 'cliente' | 'adm'; direita?: ReactNode; esquerda?: ReactNode }) {
  const { area, direita, esquerda } = props;
  return (
    <header className="print:hidden sticky top-0 z-30 h-16 border-b border-border/80 bg-card/95 backdrop-blur">
      <div className={cn('flex h-full w-full min-w-0 items-center gap-2 px-4 sm:gap-3 sm:px-6', area === 'cliente' && 'justify-between lg:px-8')}>
        {esquerda}
        {/* um pouco menor no celular, para ☰ + logo + Sair caberem em 360 px */}
        <LogoDoInicio className="sm:!h-6" />
        {/* o sol/lua (Modo Claro e Modo Escuro) fica sempre, antes das outras ações */}
        <div data-acoes-do-topo className="ml-auto flex shrink-0 items-center justify-end gap-1">
          <BotaoDoTema />
          {direita}
        </div>
      </div>
    </header>
  );
}
