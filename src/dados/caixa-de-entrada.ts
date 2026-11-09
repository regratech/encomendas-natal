/**
 * A caixa de entrada do ADM (09/11/2026): o que o sino e a página pedem ao servidor (`/api/caixa-de-entrada*`, só o
 * administrador do buffet; `/api/plataforma/avisos`, só a administradora da plataforma no Regra 3; conferido lá).
 */
import type { AvisoDaPlataforma, CaixaDeEntrada } from '@/dominio/caixa-de-entrada';
import { enderecoDaApi } from './base-da-api';
import { pedir } from './plataforma';
import type { Buscar } from './remotos';

const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);
const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function criarCaixaDeEntrada(buscar: Buscar = buscarPadrao) {
  const base = () => enderecoDaApi('/caixa-de-entrada');
  return {
    async ler(): Promise<CaixaDeEntrada> {
      const r = await pedir(buscar, base());
      return { festaSalva: lista(r.festaSalva), meuBuffet: lista(r.meuBuffet), naoLidas: typeof r.naoLidas === 'number' ? r.naoLidas : 0 };
    },
    async marcarComoLidas(ids: string[]): Promise<void> {
      await pedir(buscar, `${base()}/lidas`, { ids });
    },
    async marcarTodas(): Promise<void> {
      await pedir(buscar, `${base()}/lidas`, { todas: true });
    },
    /** "Atualizar com a versão do Regra 3": troca a cópia do buffet pelo item do aviso (o servidor confere). */
    async atualizarModelo(id: string): Promise<void> {
      await pedir(buscar, `${base()}/atualizar`, { id });
    },
    /** Os avisos que o Regra 3 já mandou (só a administradora da plataforma). */
    async avisosEnviados(): Promise<AvisoDaPlataforma[]> {
      return lista((await pedir(buscar, enderecoDaApi('/plataforma/avisos'))).avisos);
    },
    async enviarAviso(titulo: string, texto: string): Promise<AvisoDaPlataforma> {
      return (await pedir(buscar, enderecoDaApi('/plataforma/avisos'), { titulo, texto })).aviso as AvisoDaPlataforma;
    },
  };
}

export type ClienteDaCaixa = ReturnType<typeof criarCaixaDeEntrada>;
