/**
 * O título e o ícone da aba do navegador (pedido da dona de 10/11/2026; a regra em `dominio/aba-do-navegador.ts`): em
 * todas as páginas de um buffet, o nome que a vitrine mostra (`useNomeDoBuffet`) e o logo do topo (o de fundo claro;
 * só com o de fundo escuro, ele). Sem logo, a primeira letra do nome na cor principal do buffet. Quando o nome ou o logo
 * mudam (a configuração e a identidade relidas), a aba troca sozinha. No Regra 3, nada muda ("Regra 3", sem ícone
 * próprio); na raiz sem buffet, "Festa salva".
 */
import { useEffect } from 'react';
import { comAbaNoEndereco } from '@/autenticacao/aba';
import { useEhORegra3, usePodeLerOBuffet } from '@/autenticacao/sessao';
import { useNomeDoBuffet } from '@/cliente/nome-do-buffet';
import { iconeComALetra, tituloDaAba } from '@/dominio/aba-do-navegador';
import { enderecoDoLogo, resolverConjunto, type IdentidadeVisual } from '@/dominio/identidade-visual';
import { definirTituloDaAba } from '@/lib/titulo-da-aba';

/** O `<link rel="icon">` posto por aqui (o Regra 3 e a raiz ficam sem ele, como sempre). */
const SELETOR_DO_ICONE = 'link[data-icone-do-buffet]';

function trocarIcone(endereco: string | undefined) {
  let link = document.head.querySelector<HTMLLinkElement>(SELETOR_DO_ICONE);
  if (!endereco) {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    link.dataset.iconeDoBuffet = '';
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') !== endereco) link.setAttribute('href', endereco);
}

type Identidade = Pick<IdentidadeVisual, 'conjunto' | 'proprios' | 'logo' | 'logoEscuro'> | undefined;

/** Dentro do provedor da identidade (que passa a identidade em uso). */
export function AbaDoNavegador({ identidade }: { identidade: Identidade }) {
  const ehRegra3 = useEhORegra3();
  const comBuffet = usePodeLerOBuffet();
  // o nome só é pedido onde há buffet (na raiz sem administrador, nada é pedido)
  if (ehRegra3 || !comBuffet) return <AbaSemBuffet ehRegra3={ehRegra3} />;
  return <AbaDoBuffet identidade={identidade} />;
}

function AbaSemBuffet({ ehRegra3 }: { ehRegra3: boolean }) {
  useEffect(() => {
    definirTituloDaAba(tituloDaAba({ ehRegra3, comBuffet: false, nome: '' }));
    trocarIcone(undefined);
  }, [ehRegra3]);
  return null;
}

function AbaDoBuffet({ identidade }: { identidade: Identidade }) {
  const nome = useNomeDoBuffet();
  const logo = identidade?.logo ? enderecoDoLogo(identidade.logo) : identidade?.logoEscuro ? enderecoDoLogo(identidade.logoEscuro, 'escuro') : undefined;
  const conjunto = identidade?.conjunto;
  const proprios = identidade?.proprios;
  useEffect(() => {
    definirTituloDaAba(tituloDaAba({ ehRegra3: false, comBuffet: true, nome }));
    trocarIcone(logo ? comAbaNoEndereco(logo) : iconeComALetra(nome, resolverConjunto(conjunto, proprios)));
  }, [nome, logo, conjunto, proprios]);
  return null;
}
