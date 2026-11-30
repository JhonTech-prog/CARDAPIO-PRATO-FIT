
export type MenuComplementType = 'adicional' | 'observacao' | 'obrigatorio';

export interface MenuComplement {
  id: string;
  nome: string;
  tipo: MenuComplementType;
  preco: number;
  ativo: boolean;
  grupo: string;
}

export interface MenuItem {
  id: string;
  externalProductId: string;
  title: string;
  description: string;
  price: number;
  originalPrice?: number;
  serving: string;
  imageUrl: string;
  category: string;
  complements?: MenuComplement[];
  tags?: string[];
  stock: number;
  available: boolean;
}

export interface CartItem extends MenuItem {
  quantity: number;
  isOffer?: boolean;
  orderAlert?: string;
  sourceItemId?: string;
  basePrice?: number;
  selectedComplements?: MenuComplement[];
  itemObservation?: string;
}

// Added KitDefinition here as it is being imported from this file by components
export interface KitDefinition {
  id: string;
  name: string;
  totalMeals: number;
  price: number;
  pricePerMeal: number;
  description?: string;
  highlight?: boolean;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  isThinking?: boolean;
}