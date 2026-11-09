import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import type { Plataforma } from '@/dados/plataforma';
import { plataformaPadrao } from './outros-buffets';

/**
 * O endereço do buffet em "Outros buffets" (09/11/2026, decisão da dona: "quando eu abro como regra3 é para funcionar da
 * mesma forma como se fosse um usuario adm daquele buffet"): a aba nova entra no buffet (a mesma entrada do botão
 * "Entrar no buffet", só nesta aba) e abre a vitrine dele, onde a conta do Regra 3 é o administrador.
 */
export function AbrirVitrineDoBuffet({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const { id = '' } = useParams();
  const { outrosBuffets, carregando } = useSessaoAdm();
  const [erro, setErro] = useState('');
  const pedido = useRef(false);
  useEffect(() => {
    if (!outrosBuffets || pedido.current) return;
    pedido.current = true;
    plataforma
      .entrar(id)
      // o servidor diz o ADM do buffet (/<nome>/adm/pedidos): a vitrine é o começo do mesmo endereço, sem a barra no fim
      // ("/<nome>/" não abre no site)
      .then(({ endereco }) => window.location.replace(endereco.replace(/\/adm\/pedidos$/, '') || '/'))
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : String(e)));
  }, [outrosBuffets, plataforma, id]);
  if (erro) return <Alerta className="mt-8">{erro}</Alerta>;
  if (!outrosBuffets && !carregando) return <Alerta className="mt-8">Você não tem acesso a esta área.</Alerta>;
  return <Carregando />;
}
