import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import type { Plataforma } from '@/dados/plataforma';
import { plataformaPadrao } from './outros-buffets';

/**
 * A aba nova que entra numa loja (a entrada é só da aba, no cookie da vaga dela). Desde 12/11/2026 (pedido da dona, no
 * lugar da mesma aba de 11/11/2026) a administradora abre a loja em OUTRA aba, e é esta aba nova que pede a entrada ao
 * servidor: a Administração geral continua na aba de onde ela veio.
 *  - `vitrine` (o endereço da loja em Lojas, 09/11/2026, decisão da dona: "quando eu abro como regra3 é para funcionar
 *    da mesma forma como se fosse um usuario adm daquele buffet"): abre a vitrine dela, com a conta do Regra 3 como
 *    administrador;
 *  - `adm` ("Entrar na loja" e os dois cliques no cartão): abre o ADM dela, no endereço que o servidor diz.
 */
export function AbrirVitrineDoBuffet({ plataforma = plataformaPadrao, destino = 'vitrine' }: { plataforma?: Plataforma; destino?: 'vitrine' | 'adm' }) {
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
      .then(({ endereco }) => window.location.replace(destino === 'adm' ? endereco : endereco.replace(/\/adm\/pedidos$/, '') || '/'))
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : String(e)));
  }, [outrosBuffets, plataforma, id, destino]);
  if (erro) return <Alerta className="mt-8">{erro}</Alerta>;
  if (!outrosBuffets && !carregando) return <Alerta className="mt-8">Você não tem acesso a esta área.</Alerta>;
  return <Carregando />;
}

/** "Entrar na loja" na aba nova (12/11/2026): entra nela nesta aba e abre o ADM dela. */
export function EntrarNaLojaNestaAba() {
  return <AbrirVitrineDoBuffet destino="adm" />;
}
