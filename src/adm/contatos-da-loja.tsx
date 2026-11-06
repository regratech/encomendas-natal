import { PanelBottom } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { useSalvarConfiguracao } from '@/adm/usar-salvar-configuracao';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Label } from '@/componentes/ui/label';
import { useConfiguracao } from '@/dados/consultas';
import { mascararTelefone } from '@/dominio/contas';
import { lerContatoPublico, MAXIMO_DO_ENDERECO_PUBLICO, type CampoDoContato, type ContatoPublico } from '@/dominio/vitrine-publica';

type Digitado = Record<CampoDoContato, string>;
const VAZIO: Digitado = { telefone: '', email: '', endereco: '', instagram: '', facebook: '', tiktok: '', site: '' };

/** O contato guardado como a dona lê nos campos (os perfis com o @). */
function digitadoDe(c: ContatoPublico | undefined): Digitado {
  return {
    ...VAZIO,
    ...Object.fromEntries(Object.entries(c ?? {}).filter(([, v]) => typeof v === 'string')),
    instagram: c?.instagram ? `@${c.instagram}` : '',
    tiktok: c?.tiktok ? `@${c.tiktok}` : '',
  };
}

/**
 * Parte de Informações do buffet (26/10/2026): os contatos que a loja mostra no rodapé, todos opcionais (só os
 * preenchidos aparecem): telefone, e-mail, endereço, Instagram, Facebook, TikTok e site. O nome do buffet e o WhatsApp
 * são os do Pagamento. O Instagram e o TikTok aceitam o @ ou o link; o site, com ou sem o https://. O contato do
 * responsável (o do entregador) continua interno: não aparece na loja.
 *
 * Rodapé dos buffets (05/11/2026): os buffets que não são o Regra 3 só têm Telefone, E-mail, Endereço e Instagram aqui (e o
 * WhatsApp, em Pagamento); Facebook, TikTok e Site ficam só no Regra 3. Quem diz que o ADM é de outro buffet é o servidor
 * (`produtosFestasalva` na sessão: só o administrador de outro buffet, nunca o Regra 3).
 */
export function SecaoContatosDaLoja() {
  const atual = useConfiguracao();
  const { produtosFestasalva: outroBuffet } = useSessaoAdm();
  const id = useId();
  const [campos, setCampos] = useState<Digitado>(VAZIO);
  const [erros, setErros] = useState<Partial<Record<CampoDoContato, string>>>({});
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // vem do que está guardado uma vez só: salvar outra parte não apaga o que está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setCampos(digitadoDe(atual.data.contatoPublico));
  }, [atual.data]);

  const mudar = (campo: CampoDoContato) => (valor: string) => {
    setCampos((c) => ({ ...c, [campo]: campo === 'telefone' ? mascararTelefone(valor) : valor }));
    setErros((e) => ({ ...e, [campo]: undefined }));
    setSalvo(false);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    const lido = lerContatoPublico(campos);
    setErros(lido.erros);
    if (Object.keys(lido.erros).length > 0) return;
    salvar.mutate({ contatoPublico: lido.contato }, { onSuccess: () => setCampos(digitadoDe(lido.contato)) });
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
            {campo('instagram', 'Instagram', { placeholder: '@meubuffet', autoComplete: 'off', maxLength: 200 })}
            {!outroBuffet && campo('facebook', 'Facebook', { placeholder: 'facebook.com/meubuffet', autoComplete: 'off', maxLength: 300 })}
            {!outroBuffet && campo('tiktok', 'TikTok', { placeholder: '@meubuffet', autoComplete: 'off', maxLength: 200 })}
            {!outroBuffet && campo('site', 'Site', { type: 'url', inputMode: 'url', placeholder: 'meubuffet.com.br', autoComplete: 'off', maxLength: 300 })}
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar rodapé" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
