/**
 * A rota da entrega (pedido da dona de 26/10/2026): os botões "Abrir no Google Maps" e "Abrir no Waze" da tela do
 * entregador levam ao endereço de entrega do pedido. O destino é montado com os campos do endereço (rua, número,
 * bairro, cidade, estado e CEP); o complemento fica fora da busca (atrapalha o mapa), mas continua na tela.
 *
 * Os endereços são os universais de cada um: no celular com o aplicativo instalado, abrem o aplicativo; sem ele, o site.
 * Sem rua e número, ou sem cidade, o endereço está incompleto e não há rota (a tela pede para falar com o buffet).
 */
import type { Endereco } from './contas';

/** O endereço como busca dos mapas: "Rua das Flores, 10, Centro, São Paulo, SP, 01234-567". `null` se incompleto. */
export function destinoDaRota(endereco: Partial<Endereco> | undefined | null): string | null {
  if (!endereco) return null;
  const t = (k: keyof Endereco) => (typeof endereco[k] === 'string' ? endereco[k]!.replace(/\s+/g, ' ').trim() : '');
  if (!t('logradouro') || !t('numero') || !t('cidade')) return null;
  return [t('logradouro'), t('numero'), t('bairro'), t('cidade'), t('uf'), t('cep')].filter(Boolean).join(', ');
}

/** O endereço tem o necessário para a rota (rua, número e cidade)? */
export const enderecoCompletoParaRota = (endereco: Partial<Endereco> | undefined | null) => destinoDaRota(endereco) !== null;

/** A rota no Google Maps até o endereço; `null` se incompleto. */
export function linkDoGoogleMaps(endereco: Partial<Endereco> | undefined | null): string | null {
  const destino = destinoDaRota(endereco);
  return destino && `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino)}`;
}

/** A navegação no Waze até o endereço; `null` se incompleto. */
export function linkDoWaze(endereco: Partial<Endereco> | undefined | null): string | null {
  const destino = destinoDaRota(endereco);
  return destino && `https://waze.com/ul?q=${encodeURIComponent(destino)}&navigate=yes`;
}

export const MENSAGEM_ENDERECO_INCOMPLETO = 'Endereço incompleto: fale com o buffet.';
