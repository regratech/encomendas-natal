import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BotaoDoTema, useTema } from '@/componentes/botao-do-tema';
import { useLogosDoBuffet } from '@/componentes/identidade-visual';
import { Logo, QuadroImportarLogo, useImportarLogoNaVitrine, useLogoDoSistemaNaTela } from '@/componentes/logo';
import { areaDoCaminho, inicioDaTela } from '@/dominio/destinos';
import { logoParaOFundo } from '@/dominio/identidade-visual';
import { cn } from '@/lib/utils';

/**
 * O logo que leva ao início da INTERFACE ABERTA (correção da dona de 16/10/2026): a loja na área do cliente (e nas
 * páginas de entrar), o painel no ADM, `/cozinha` na cozinha e `/entregador` no entregador. Vale o caminho da tela,
 * nunca as sessões abertas no navegador (com o ADM aberto em outra aba, o logo do entregador continua levando ao
 * `/entregador`). É um link comum: numa tela com mudanças não salvas, o aviso "Deseja Sair sem Salvar?" de sempre pergunta antes.
 */
export function LogoDoInicio(props: { altura?: number; className?: string; classeDoLink?: string; aoClicar?(): void; rotulo?: string; children?: ReactNode }) {
  const { altura = 22, className, classeDoLink, aoClicar, rotulo, children } = props;
  const inicio = inicioDaTela(useLocation().pathname);
  const comLogoDoSistema = useLogoDoSistemaNaTela();
  const { logo, logoEscuro } = useLogosDoBuffet();
  const tema = useTema();
  // fora do Regra 3, no ADM, sem logo próprio (05/11/2026): o "Importar logo" no lugar do link (nunca link dentro de link)
  const semLogoProprio = !logoParaOFundo(tema, logo ? 'claro' : undefined, logoEscuro ? 'escuro' : undefined);
  // na vitrine, o mesmo para o administrador deste buffet entrado (09/11/2026); os clientes continuam vendo o nome
  const importarNaVitrine = useImportarLogoNaVitrine();
  if (!children && (importarNaVitrine || (!comLogoDoSistema && semLogoProprio && areaDoCaminho(globalThis.location?.pathname ?? '/') === 'adm'))) return <QuadroImportarLogo altura={altura} />;
  return (
    <Link
      to={inicio}
      title="Início"
      aria-label={rotulo}
      onClick={aoClicar}
      className={cn('shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', classeDoLink)}
    >
      {/* dentro do link, nunca o "Importar logo" (um logo que não carregou mostra o nome) */}
      {children ?? <Logo altura={altura} className={className} decorativa={!!rotulo} semLogo="nome" />}
    </Link>
  );
}

/**
 * Barra do topo das duas áreas: na loja (cliente), só a logo; na administração, o ☰ (`esquerda`) e a logo, sem selo
 * nenhum ao lado (decisão da dona). A logo sempre leva ao início da tela de quem está usando (`LogoDoInicio`).
 * No cliente, a logo fica colada à esquerda e as ações (`direita`) coladas à direita, em qualquer largura, nas mesmas
 * bordas do conteúdo da página (mesmo recuo lateral e mesma largura máxima do `main`). No ADM, o botão do sol/lua
 * (Modo Claro e Modo Escuro) vem antes das ações; na loja, ele fica nas ações, ao lado da sacola. No ADM, o sino da
 * caixa de entrada (`sino`, 09/11/2026) vem logo antes do sol/lua.
 */
export function Topo(props: { area: 'cliente' | 'adm'; direita?: ReactNode; esquerda?: ReactNode; sino?: ReactNode; selo?: ReactNode; menu?: ReactNode; destaque?: boolean }) {
  const { area, direita, esquerda, sino, selo, menu, destaque } = props;
  return (
    // `destaque`: a linha de baixo na cor da Administração geral; `selo`: o rótulo ao lado do logo (11/11/2026); `menu`: o
    // menu da Administração geral na mesma linha do logo (13/11/2026); no celular, onde não cabe, ele desce para uma
    // segunda linha dentro do próprio topo
    <header className={cn('print:hidden sticky top-0 z-30 border-b border-border/80 bg-card/95 backdrop-blur', menu ? 'sm:h-16' : 'h-16', destaque && 'border-b-2 border-b-geral/50')}>
      <div
        className={cn(
          'flex h-full w-full min-w-0 items-center gap-2 px-4 sm:gap-3 sm:px-6',
          area === 'cliente' && 'justify-between lg:px-8',
          menu && 'flex-wrap gap-y-1 py-2.5 sm:flex-nowrap sm:py-0',
        )}
      >
        {esquerda}
        {/* um pouco menor no celular, para ☰ + logo + Sair caberem em 360 px */}
        <LogoDoInicio className="sm:!h-6 sm:[--altura-do-logo:24px]" />
        {selo}
        {menu}
        {/* o sol/lua (Modo Claro e Modo Escuro) fica sempre, antes das outras ações */}
        {/* na loja, a lupa da busca fica junto das ações, com espaço entre elas (12/11/2026) */}
        <div data-acoes-do-topo className={cn('ml-auto flex shrink-0 items-center justify-end', area === 'cliente' ? 'min-w-0 gap-1.5 sm:gap-2.5' : 'gap-1')}>
          {/* na loja, o sol/lua vem de `direita`, ao lado da sacola (pedido da dona de 04/11/2026) */}
          {area === 'adm' && sino}
          {(area === 'adm' || !direita) && <BotaoDoTema />}
          {direita}
        </div>
      </div>
    </header>
  );
}
