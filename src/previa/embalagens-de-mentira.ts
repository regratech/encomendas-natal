/**
 * As embalagens de exemplo da prévia local (13/11/2026, `&embalagens=1`): mais duas, com imagem e medidas, e alguns
 * produtos já usando uma delas (para a escolha no produto e o "Hoje usa" da janela da embalagem). Só na memória da
 * prévia: nada é gravado e nada vai para o build.
 */
import type { Repositorios } from '@/dados/repositorios';
import foto2 from './amostras/foto-2.svg?raw';
import foto3 from './amostras/foto-3.svg?raw';

// a imagem guardada como as telas mandam (um dataURL; um endereço seria tomado pela imagem já guardada)
const imagem = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export async function embalagensDeMentira(repos: Repositorios) {
  await repos.embalagens.salvar({ id: 'caixa-kraft', nome: 'Caixa kraft com visor', custo: 4.9, tamanho: '20 x 20 x 8 cm', descricao: 'Com tampa de visor', imagem: imagem(foto2) });
  await repos.embalagens.salvar({ id: 'pote-redondo', nome: 'Pote redondo 500 ml', custo: 2.35, tamanho: '500 ml, 12 cm', imagem: imagem(foto3) });
  const produtos = await repos.produtos.listar();
  for (const p of produtos.slice(0, 3)) await repos.produtos.salvar({ ...p, embalagemId: 'caixa-kraft' });
}
