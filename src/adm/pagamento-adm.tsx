import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import { linkDoWhatsApp } from '@/dominio/pagamentos';

/** `/adm/pagamento`: a chave PIX e o WhatsApp que os clientes veem. */
export function PagamentoAdm() {
  const { configuracao } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useConfiguracao();
  const [chavePix, setChavePix] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (atual.data) {
      setChavePix(atual.data.chavePix);
      setWhatsapp(atual.data.whatsapp ? mascararTelefone(atual.data.whatsapp) : '');
    }
  }, [atual.data]);

  const salvar = useMutation({
    mutationFn: () => configuracao.salvar({ chavePix: chavePix.trim(), whatsapp }),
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
      <Cabecalho titulo="Pagamento" />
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
