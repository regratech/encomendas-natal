import { PanelBottom, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { useSalvarConfiguracao } from '@/adm/usar-salvar-configuracao';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { useConfiguracao } from '@/dados/consultas';
import { mascararTelefone } from '@/dominio/contas';
import {
  lerContatoPublico,
  lerLinksDoRodape,
  MAXIMO_DE_LINKS_DO_RODAPE,
  MAXIMO_DO_ENDERECO_PUBLICO,
  MAXIMO_DO_NOME_DO_LINK,
  type CampoDoContato,
  type ContatoPublico,
  type LinkDoRodape,
} from '@/dominio/vitrine-publica';

type Digitado = Record<CampoDoContato, string>;
const VAZIO: Digitado = { telefone: '', email: '', endereco: '', instagram: '' };

/** O contato guardado como a dona lê nos campos (o Instagram com o @). Facebook, TikTok e Site guardados antes ficam de fora. */
function digitadoDe(c: ContatoPublico | undefined): Digitado {
  return {
    telefone: c?.telefone ?? '',
    email: c?.email ?? '',
    endereco: c?.endereco ?? '',
    instagram: c?.instagram ? `@${c.instagram}` : '',
  };
}

/**
 * Parte de Informações do buffet (26/10/2026): os contatos que a loja mostra no rodapé, todos opcionais (só os
 * preenchidos aparecem): telefone, e-mail, endereço e Instagram (com ou sem o @, ou o link do perfil). O nome do buffet e
 * o WhatsApp são os do Pagamento. O contato do responsável (o do entregador) continua interno: não aparece na loja.
 *
 * 06/11/2026: Facebook, TikTok e Site saíram (para todos os buffets) e entram até 3 links próprios (o nome e o endereço,
 * aceito sem o https://), que aparecem em "Fale conosco" depois dos outros contatos.
 */
export function SecaoContatosDaLoja() {
  const atual = useConfiguracao();
  const id = useId();
  const [campos, setCampos] = useState<Digitado>(VAZIO);
  const [links, setLinks] = useState<LinkDoRodape[]>([]);
  const [erros, setErros] = useState<Partial<Record<CampoDoContato, string>>>({});
  const [errosDosLinks, setErrosDosLinks] = useState<{ nome?: string; endereco?: string }[]>([]);
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // vem do que está guardado uma vez só: salvar outra parte não apaga o que está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setCampos(digitadoDe(atual.data.contatoPublico));
    setLinks(atual.data.contatoPublico?.links ?? []);
  }, [atual.data]);

  const mudar = (campo: CampoDoContato) => (valor: string) => {
    setCampos((c) => ({ ...c, [campo]: campo === 'telefone' ? mascararTelefone(valor) : valor }));
    setErros((e) => ({ ...e, [campo]: undefined }));
    setSalvo(false);
  };

  const mudarLinks = (novos: LinkDoRodape[]) => {
    setLinks(novos);
    setErrosDosLinks([]);
    setSalvo(false);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    const lido = lerContatoPublico({ ...campos, links });
    const lidos = lerLinksDoRodape(links);
    setErros(lido.erros);
    setErrosDosLinks(lidos.erros);
    if (Object.keys(lido.erros).length > 0 || lidos.erros.some((l) => l.nome || l.endereco)) return;
    salvar.mutate(
      { contatoPublico: lido.contato },
      {
        onSuccess: () => {
          setCampos(digitadoDe(lido.contato));
          setLinks(lido.contato.links ?? []);
        },
      },
    );
  }

  const campo = (nome: CampoDoContato, rotulo: string, extra: Partial<Parameters<typeof Campo>[0]> = {}) => (
    <Campo rotulo={rotulo} value={campos[nome]} onChange={(e) => mudar(nome)(e.target.value)} erro={erros[nome]} {...extra} />
  );

  return (
    <SecaoDeConfiguracao titulo="Rodapé da loja" icone={PanelBottom}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao className="sm:grid-cols-2">
            {campo('telefone', 'Telefone público', { type: 'tel', inputMode: 'tel', className: 'numeros', autoComplete: 'off' })}
            {campo('email', 'E-mail público', { type: 'email', inputMode: 'email', maxLength: 120, autoComplete: 'off' })}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-endereco`}>Endereço público</Label>
              <textarea
                id={`${id}-endereco`}
                rows={2}
                maxLength={MAXIMO_DO_ENDERECO_PUBLICO}
                value={campos.endereco}
                onChange={(e) => mudar('endereco')(e.target.value)}
                aria-invalid={erros.endereco ? true : undefined}
                aria-describedby={erros.endereco ? `${id}-endereco-erro` : undefined}
                className="campo-caixa h-auto min-h-[4.5rem] resize-y py-2.5 text-[15px] leading-snug"
              />
              {erros.endereco && (
                <p id={`${id}-endereco-erro`} className="text-[13px] text-destructive">
                  {erros.endereco}
                </p>
              )}
            </div>
            {campo('instagram', 'Instagram', { placeholder: '@minhaloja', autoComplete: 'off', maxLength: 200 })}
            {/* os links próprios (06/11/2026): até 3, cada um com o nome e o endereço */}
            <div className="grid gap-3 sm:col-span-2">
              {links.length > 0 && (
                <ul className="grid gap-4">
                  {links.map((l, i) => (
                    <li key={i} aria-label={`Link ${i + 1}`} className="flex min-w-0 items-start gap-2">
                      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                        <Campo
                          rotulo="Nome do link"
                          value={l.nome}
                          maxLength={MAXIMO_DO_NOME_DO_LINK}
                          autoComplete="off"
                          erro={errosDosLinks[i]?.nome}
                          onChange={(e) => mudarLinks(links.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))}
                        />
                        <Campo
                          rotulo="Endereço do link"
                          type="url"
                          inputMode="url"
                          placeholder="minhaloja.com.br"
                          maxLength={300}
                          autoComplete="off"
                          value={l.endereco}
                          erro={errosDosLinks[i]?.endereco}
                          onChange={(e) => mudarLinks(links.map((x, j) => (j === i ? { ...x, endereco: e.target.value } : x)))}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mt-[26px] h-11 w-11 shrink-0"
                        aria-label={`Remover o link ${i + 1}`}
                        title="Remover"
                        onClick={() => mudarLinks(links.filter((_, j) => j !== i))}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-3">
                {links.length < MAXIMO_DE_LINKS_DO_RODAPE && (
                  <Button type="button" variant="outline" size="sm" disabled={!atual.data} onClick={() => mudarLinks([...links, { nome: '', endereco: '' }])}>
                    <Plus aria-hidden />
                    Adicionar link
                  </Button>
                )}
                <p className="text-[13px] text-muted-foreground">Até 3 links.</p>
              </div>
            </div>
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar rodapé" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
