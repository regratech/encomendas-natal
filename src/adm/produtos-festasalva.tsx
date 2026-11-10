import { Library } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/componentes/ui/button';

/**
 * O que sobrou de "Produtos Festa salva" (pedido da dona de 05/11/2026). Desde 10/11/2026 (proposta 12) copiar do Festa
 * salva é só em Nossos modelos (pelas mesmas rotas de importar e excluir): as abas "Produtos Festa salva" e "Receitas
 * Festa salva" listam o que a loja já copiou, como as outras abas, com "Ver em Nossos modelos" para copiar outros. O
 * painel de importar que ficava nas abas saiu. Ficam aqui as peças que Nossos modelos usa.
 */

/** O aviso antes de excluir (texto da dona, 05/11/2026). */
export const AVISO_DE_EXCLUIR = 'Excluir os produtos marcados do seu cardápio? As receitas e os insumos que só eles usam também saem.';
/** Quando algum dos marcados tem encomenda em aberto e fica (05/11/2026). */
export const AVISO_DE_ENCOMENDAS_EM_ABERTO = 'Alguns produtos têm encomendas em aberto e continuam no cardápio até serem entregues.';

/** Minúsculas e sem acento, para a busca ignorar os dois. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export const MARCA_DA_COPIA = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-success-suave px-2.5 py-1 text-[12px] font-medium text-success';

/** "Ver em Nossos modelos" nas abas "Produtos Festa salva" e "Receitas Festa salva": o caminho para copiar outros itens. */
export function VerEmNossosModelos({ aba }: { aba: 'produtos' | 'receitas' }) {
  return (
    <div className="mb-4 flex justify-end">
      <Button asChild variant="outline" size="sm">
        <Link to={`/adm/nossos-modelos?aba=${aba}`}>
          <Library aria-hidden />
          {/* padrão-dos-textos: manter (o nome da página, "Nossos modelos") */}
          Ver em Nossos modelos
        </Link>
      </Button>
    </div>
  );
}
