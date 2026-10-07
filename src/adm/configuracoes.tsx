import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import { linkDoWhatsApp } from '@/dominio/pagamentos';

/** `/adm/configuracoes`: a chave PIX, o WhatsApp e o endereço de retirada que os clientes veem. */
export function Configuracoes() {
  const { configuracao } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useConfiguracao();
  const [chavePix, setChavePix] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [enderecoRetirada, setEnderecoRetirada] = useState('');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const idRetirada = useId();

  useEffect(() => {
    if (atual.data) {
      setChavePix(atual.data.chavePix);
      setWhatsapp(atual.data.whatsapp ? mascararTelefone(atual.data.whatsapp) : '');
      setEnderecoRetirada(atual.data.enderecoRetirada);
    }
  }, [atual.data]);

  const salvar = useMutation({
    mutationFn: () => configuracao.salvar({ chavePix: chavePix.trim(), whatsapp, enderecoRetirada: enderecoRetirada.trim() }),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['configuracao'] });
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // Vazio é permitido (não configurado); preenchido precisa ser um número com DDD.
    if (whatsapp && linkDoWhatsApp(whatsapp, '') === null) {
      setErro('WhatsApp com DDD');
      return;
    }
    setErro(undefined);
    salvar.mutate();
  }

  return (
    <>
      <Cabecalho titulo="Configurações" />
      {atual.isLoading ? (
        <Carregando />
      ) : (
        <form onSubmit={enviar} className="cartao grid max-w-lg gap-4 p-5" noValidate>
          <Campo
            rotulo="Chave PIX"
            value={chavePix}
            onChange={(e) => {
              setChavePix(e.target.value);
              setSalvo(false);
            }}
          />
          <Campo
            rotulo="WhatsApp para contato"
            type="tel"
            inputMode="tel"
            value={whatsapp}
            onChange={(e) => {
              setWhatsapp(mascararTelefone(e.target.value));
              setSalvo(false);
            }}
            erro={erro}
          />
          <div className="space-y-1.5">
            <Label htmlFor={idRetirada}>Endereço de retirada</Label>
            <textarea
              id={idRetirada}
              rows={2}
              className="campo-caixa h-auto min-h-[4.5rem] resize-y py-2.5"
              value={enderecoRetirada}
              onChange={(e) => {
                setEnderecoRetirada(e.target.value);
                setSalvo(false);
              }}
            />
            <p className="text-[13px] text-muted-foreground">Vazio: sem retirada no local.</p>
          </div>
          {salvar.isError && <Alerta>Não foi possível salvar.</Alerta>}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={salvar.isPending}>
              Salvar
            </Button>
            {salvo && (
              <span role="status" className="text-sm text-muted-foreground">
                Salvo
              </span>
            )}
          </div>
        </form>
      )}
      <p className="mt-4 max-w-lg text-[13px] text-muted-foreground">
        {/* REGRA PENDENTE: formas de pagamento além do PIX. */}
        Formas de pagamento: PIX ativo. Cartão e transferência ainda não ligados.
      </p>
    </>
  );
}
