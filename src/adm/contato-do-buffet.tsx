import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PhoneCall, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useContatoDoBuffet } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { MAXIMO_DE_TELEFONES_DO_BUFFET } from '@/dominio/atribuicao';
import { mascararTelefone } from '@/dominio/contas';

/** "Telefone Principal", "Telefone Reserva 1", "Telefone Reserva 2"… */
const rotuloDoTelefone = (i: number) => (i === 0 ? 'Telefone Principal' : `Telefone Reserva ${i}`);
const digitos = (t: string) => t.replace(/\D/g, '').length;

/**
 * Parte de Configurações: o "Contato do Responsável pelo Buffet" que o entregador vê para chamar quando não encontra o
 * cliente. Aceita mais de um telefone: o primeiro é o Principal e os outros, Reserva (a ordem fica). Tem o próprio
 * Salvar e fica guardado à parte (não mexe nos outros campos de Configurações). Vazio: a tela do entregador avisa que o
 * contato não está configurado.
 */
export function ContatoDoResponsavelPeloBuffet() {
  const { contatoDoBuffet } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useContatoDoBuffet();
  const [nome, setNome] = useState('');
  const [telefones, setTelefones] = useState<string[]>(['']);
  const [erros, setErros] = useState<{ nome?: string; telefones?: (string | undefined)[] }>({});
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (atual.data === undefined) return;
    setNome(atual.data?.nome ?? '');
    setTelefones(atual.data?.telefones.length ? atual.data.telefones : ['']);
  }, [atual.data]);

  const salvar = useMutation({
    mutationFn: (preenchidos: string[]) => contatoDoBuffet.salvar({ nome: nome.trim(), telefones: preenchidos }),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['contato-do-buffet'] });
      void consultas.invalidateQueries({ queryKey: ['entregador'] });
    },
  });

  function mudar(lista: string[]) {
    setTelefones(lista);
    setErros({});
    setSalvo(false);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // um telefone de reserva em branco não conta; o principal em branco, só se tudo estiver vazio
    const preenchidos = telefones.filter((t, i) => i === 0 || digitos(t) > 0);
    const vazio = !nome.trim() && preenchidos.every((t) => digitos(t) === 0);
    const novos = vazio
      ? {}
      : {
          nome: nome.trim() ? undefined : 'Informe o Nome.',
          telefones: preenchidos.map((t) => ([10, 11].includes(digitos(t)) ? undefined : 'Telefone com DDD.')),
        };
    if (preenchidos.length !== telefones.length) setTelefones(preenchidos.length ? preenchidos : ['']);
    setErros(novos);
    if (novos.nome || novos.telefones?.some(Boolean)) return;
    salvar.mutate(vazio ? [] : preenchidos);
  }

  return (
    <SecaoDeConfiguracao
      titulo="Contato do Responsável pelo Buffet"
      icone={PhoneCall}
      descricao="O Entregador Vê Este Contato para Chamar quando Não Encontra o Cliente. O Primeiro Telefone É o Principal."
    >
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao>
            {atual.isError && <Alerta className="mb-0">Não Foi Possível Carregar o Contato.</Alerta>}
            <div className="sm:max-w-[calc(50%-0.5rem)]">
              <Campo
                rotulo="Nome do Responsável"
                value={nome}
                erro={erros.nome}
                disabled={atual.isLoading}
                onChange={(e) => {
                  setNome(e.target.value);
                  setSalvo(false);
                }}
              />
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {telefones.map((telefone, i) => (
                <li key={i} className="flex min-w-0 items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Campo
                      rotulo={rotuloDoTelefone(i)}
                      type="tel"
                      inputMode="tel"
                      className="numeros"
                      value={telefone}
                      erro={erros.telefones?.[i]}
                      disabled={atual.isLoading}
                      onChange={(e) => mudar(telefones.map((t, j) => (j === i ? mascararTelefone(e.target.value) : t)))}
                    />
                  </div>
                  {telefones.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-[26px] h-11 w-11 shrink-0"
                      aria-label={`Remover o ${rotuloDoTelefone(i)}`}
                      title="Remover"
                      onClick={() => mudar(telefones.filter((_, j) => j !== i))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {telefones.length < MAXIMO_DE_TELEFONES_DO_BUFFET && (
              <div>
                <Button type="button" variant="outline" size="sm" disabled={atual.isLoading} onClick={() => mudar([...telefones, ''])}>
                  <Plus aria-hidden />
                  Adicionar Telefone
                </Button>
              </div>
            )}
            {salvar.isError && <Alerta className="mb-0">Não Foi Possível Salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar Contato" textoSalvo="Contato Salvo" salvo={salvo} desabilitado={salvar.isPending || atual.isLoading} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
