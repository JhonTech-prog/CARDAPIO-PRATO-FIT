export interface OfertaPrato {
  id: string;
  nome: string;
  descricao: string;
  preco: number;
  ativo: boolean;
}

export interface OfertaKitFixo {
  id: string;
  nome: string;
  descricao: string;
  preco: number;
  ativo: boolean;
  composicao: string[];
}

// Edite aqui os preços, a composição dos kits e os pratos do dia.
// Para pausar um item inicialmente, altere ativo para false.
export const KIT_5: OfertaKitFixo = {
  id: 'oferta-kit-5',
  nome: 'Kit 5 Marmitas',
  descricao: 'Kit fechado com 5 marmitas. Não é possível trocar os pratos.',
  preco: 89.9,
  ativo: true,
  composicao: [
    '1x Chilli de Feijão',
    '1x Mexido à Mineira',
    '1x Escondidinho de Frango (Batata Doce)',
    '1x Escondidinho de Frango (Batata Inglesa)',
    '1x Escondidinho de Carne (Batata Inglesa)',
  ],
};

export const KIT_20 = {
  id: 'oferta-kit-20',
  nome: 'Kit 20 Marmitas',
  descricao: 'Escolha livremente 20 marmitas. Pode repetir opções.',
  preco: 329.9,
  ativo: true,
  entregaGratis: true,
};

export const PRATOS_PARA_KIT_20: OfertaPrato[] = [
  { id: 'chilli-feijao', nome: 'Chilli de Feijão', descricao: 'Marmita individual', preco: 0, ativo: true },
  { id: 'mexido-mineira', nome: 'Mexido à Mineira', descricao: 'Marmita individual', preco: 0, ativo: true },
  { id: 'escondidinho-frango-doce', nome: 'Escondidinho de Frango (Batata Doce)', descricao: 'Marmita individual', preco: 0, ativo: true },
  { id: 'escondidinho-frango-inglesa', nome: 'Escondidinho de Frango (Batata Inglesa)', descricao: 'Marmita individual', preco: 0, ativo: true },
  { id: 'escondidinho-carne-inglesa', nome: 'Escondidinho de Carne (Batata Inglesa)', descricao: 'Marmita individual', preco: 0, ativo: true },
];

export const PRATOS_QUENTES: OfertaPrato[] = [
  // Edite nomes, descrições e preços dos pratos quentes de cada dia.
  { id: 'prato-quente-1', nome: 'Prato quente do dia 1', descricao: 'Almoço preparado na hora', preco: 24.9, ativo: true },
  { id: 'prato-quente-2', nome: 'Prato quente do dia 2', descricao: 'Almoço preparado na hora', preco: 24.9, ativo: true },
  { id: 'prato-quente-3', nome: 'Prato quente do dia 3', descricao: 'Almoço preparado na hora', preco: 24.9, ativo: true },
];

export const HORARIO_ALMOCO = {
  inicio: 10,
  fim: 14,
  fusoHorario: 'America/Sao_Paulo',
};

export const AVISO_DISPONIBILIDADE_KIT_20 =
  'A disponibilidade pode variar. Se você pedir 20 marmitas de uma só opção, pode ser que não tenhamos todas em estoque. Nesse caso, entraremos em contato para combinar a substituição.';

export const ALERTA_MESMA_OPCAO_KIT_20 =
  '⚠️ 20x da mesma opção - verificar disponibilidade';
