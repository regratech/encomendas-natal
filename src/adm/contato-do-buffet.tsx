import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useContatoDoBuffet } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';

/**
 * Parte de Configurações: o "Contato Do Responsável Pelo Buffet" que o entregador vê para chamar quando não encontra o
 * cliente. Tem o próprio Salvar e fica guardado à parte (não mexe nos outros campos de Configurações). Vazio: a tela do
 * entregador avisa que o contato não está configurado.
 */
export function ContatoDoResponsavelPeloBuffet() {
  const { contatoDoBuffet } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useContatoDoBuffet();
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [erros, setErros] = useState<{ nome?: string; telefone?: string }>({});
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (atual.data === undefined) return;
    setNome(atual.data?.nome ?? '');
    setTelefone(atual.data?.telefone ?? '');
  }, [atual.data]);

  const salvar = useMutation({
    mutationFn: () => contatoDoBuffet.salvar({ nome: nome.trim(), telefone }),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['contato-do-buffet'] });
      void consultas.invalidateQueries({ queryKey: ['entregador'] });
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    const digitos = telefone.replace(/\D/g, '').length;
    // os dois vazios é permitido (não configurado); preenchido, precisa do nome e do telefone com DDD
    const vazio = !nome.trim() && digitos === 0;
    const novos = vazio ? {} : { nome: nome.trim() ? undefined : 'Informe o Nome', telefone: digitos === 10 || digitos === 11 ? undefined : 'Telefone com DDD' };
    setErros(novos);
    if (novos.nome || novos.telefone) return;
    salvar.mutate();
  }

  return (
    <form onSubmit={enviar} noValidate aria-labelledby="titulo-contato-do-buffet" className="cartao mt-6 grid max-w-lg gap-4 p-5">
      <div>
        <h2 id="titulo-contato-do-buffet" className="sobretitulo">
          Contato do Responsável pelo Buffet
        </h2>
        <p className="mt-1 text-[13px] text-muted-foreground">O Entregador Vê Este Contato para Chamar quando Não Encontra o Cliente.</p>
      </div>
      {atual.isError && <Alerta className="mb-0">Não Foi Possível Carregar o Contato.</Alerta>}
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
      <Campo
        rotulo="Telefone do Responsável"
        type="tel"
        inputMode="tel"
        className="numeros"
        value={telefone}
        erro={erros.telefone}
        disabled={atual.isLoading}
        onChange={(e) => {
          setTelefone(mascararTelefone(e.target.value));
          setSalvo(false);
        }}
      />
      {salvar.isError && <Alerta className="mb-0">Não Foi Possível Salvar.</Alerta>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={salvar.isPending || atual.isLoading}>
          Salvar Contato
        </Button>
        {salvo && (
          <span role="status" className="text-sm text-muted-foreground">
            Contato Salvo
          </span>
        )}
      </div>
    </form>
  );
}
