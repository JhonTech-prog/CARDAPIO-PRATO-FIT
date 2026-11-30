import { MENU_ITEMS } from '../constants';
import { MenuItem } from '../types';
import {
  KIT_5,
  KIT_20,
  OfertaKitFixo,
  OfertaPrato,
  PRATOS_PARA_KIT_20,
  PRATOS_QUENTES,
} from './ofertas';

const ADMIN_SETTINGS_KEY = 'pratofit-admin-settings';
const STORE_STATUS_KEY = 'pratofit-store-status';

export interface MenuCategory {
  id: string;
  nome: string;
  descricao: string;
  ordem: number;
  ativa: boolean;
  foto: string;
}

export interface MenuHighlight {
  id: string;
  menuItemId: string;
  titulo: string;
  subtitulo: string;
  ativo: boolean;
  foto?: string;
  usarFotoPrato?: boolean;
  precoNormal?: number | null;
  precoDesconto?: number | null;
  ordem?: number;
}

export interface AdminCombo {
  id: string;
  nome: string;
  descricao: string;
  preco: number;
  tipo: 'fechado' | 'aberto';
  composicao: string[];
  totalItens: number;
  pratosIds: string[];
  permiteRepetir: boolean;
  entregaGratis: boolean;
  origem?: 'kit5' | 'kit20';
}

export interface PratoQuente extends OfertaPrato {
  menuItemId?: string;
}

export interface AdminSettings {
  categories: MenuCategory[];
  highlights: MenuHighlight[];
  menuItems: MenuItem[];
  excludedMenuIds: string[];
  deletedComboIds: string[];
  kit5: OfertaKitFixo;
  kit20: {
    id: string;
    nome: string;
    descricao: string;
    preco: number;
    entregaGratis: true;
    pratosIds: string[];
  };
  pratosKit20: OfertaPrato[];
  pratosQuentes: PratoQuente[];
  horario: { inicio: string; fim: string };
  combos: AdminCombo[];
}

export interface StoreStatus {
  pausada: boolean;
  motivo: string;
  voltarAs: string;
}

const menuComoOferta = (item: MenuItem): OfertaPrato => ({
  id: item.id,
  nome: item.title,
  descricao: item.description,
  preco: item.price,
  ativo: item.available,
});

export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  categories: [
    { id: 'kits', nome: 'Kits', descricao: 'Planos e combos disponíveis.', ordem: 0, ativa: true, foto: '' },
    { id: 'marmitas-avulsas', nome: 'Marmitas Avulsas', descricao: 'Marmitas individuais.', ordem: 1, ativa: true, foto: '' },
    { id: 'pratos-quentes', nome: 'Pratos Quentes', descricao: 'Pratos quentes do dia.', ordem: 2, ativa: true, foto: '' },
    { id: 'sobremesas', nome: 'Sobremesas', descricao: 'Doces e sobremesas.', ordem: 3, ativa: true, foto: '' },
    { id: 'bebidas', nome: 'Bebidas', descricao: 'Bebidas disponíveis.', ordem: 4, ativa: true, foto: '' },
    { id: 'marmitas-pratofit', nome: 'Marmitas PratoFit', descricao: 'Cardápio PratoFit.', ordem: 5, ativa: true, foto: '' },
  ],
  highlights: [],
  menuItems: [],
  excludedMenuIds: [],
  deletedComboIds: [],
  kit5: { ...KIT_5, composicao: [...KIT_5.composicao] },
  kit20: {
    ...KIT_20,
    entregaGratis: true,
    pratosIds: PRATOS_PARA_KIT_20.map((prato) => prato.id),
  },
  pratosKit20: [
    ...PRATOS_PARA_KIT_20.map((prato) => ({ ...prato })),
    ...MENU_ITEMS.map(menuComoOferta).filter(
      (prato) => !PRATOS_PARA_KIT_20.some((opcao) => opcao.id === prato.id),
    ),
  ],
  pratosQuentes: PRATOS_QUENTES.map((prato) => ({ ...prato })),
  horario: { inicio: '10:00', fim: '14:00' },
  combos: [],
};

const clonarPadroes = (): AdminSettings => ({
  ...DEFAULT_ADMIN_SETTINGS,
  categories: DEFAULT_ADMIN_SETTINGS.categories.map((category) => ({ ...category })),
  highlights: [],
  menuItems: [],
  excludedMenuIds: [],
  deletedComboIds: [],
  kit5: { ...DEFAULT_ADMIN_SETTINGS.kit5, composicao: [...DEFAULT_ADMIN_SETTINGS.kit5.composicao] },
  kit20: { ...DEFAULT_ADMIN_SETTINGS.kit20, pratosIds: [...DEFAULT_ADMIN_SETTINGS.kit20.pratosIds] },
  pratosKit20: DEFAULT_ADMIN_SETTINGS.pratosKit20.map((prato) => ({ ...prato })),
  pratosQuentes: DEFAULT_ADMIN_SETTINGS.pratosQuentes.map((prato) => ({ ...prato })),
  horario: { ...DEFAULT_ADMIN_SETTINGS.horario },
  combos: [],
});

const normalizarDestaques = (value: unknown): MenuHighlight[] => {
  if (!Array.isArray(value)) return [];
  const usedIds = new Set<string>();
  return value.flatMap((entry, index) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return [];
    const highlight = entry as Record<string, unknown>;
    const foto = typeof highlight.foto === 'string' ? highlight.foto : '';
    const savedId = typeof highlight.id === 'string' && highlight.id
      ? highlight.id
      : `destaque-legado-${index + 1}`;
    let id = savedId;
    let suffix = 1;
    while (usedIds.has(id)) {
      id = `${savedId}-${index + 1}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    return [{
      id,
      menuItemId: typeof highlight.menuItemId === 'string' ? highlight.menuItemId : '',
      titulo: typeof highlight.titulo === 'string' ? highlight.titulo : '',
      subtitulo: typeof highlight.subtitulo === 'string' ? highlight.subtitulo : '',
      ativo: highlight.ativo === true,
      foto,
      usarFotoPrato: typeof highlight.usarFotoPrato === 'boolean' ? highlight.usarFotoPrato : !foto,
      precoNormal: typeof highlight.precoNormal === 'number' && Number.isFinite(highlight.precoNormal)
        ? highlight.precoNormal
        : null,
      precoDesconto: typeof highlight.precoDesconto === 'number' && Number.isFinite(highlight.precoDesconto)
        ? highlight.precoDesconto
        : null,
      ordem: typeof highlight.ordem === 'number' && Number.isFinite(highlight.ordem)
        ? highlight.ordem
        : index + 1,
    }];
  });
};

// TODO: sincronizar pratos, categorias e complementos com uma API (Supabase/MongoDB).
export const loadAdminSettings = (): AdminSettings => {
  try {
    const saved = window.localStorage.getItem(ADMIN_SETTINGS_KEY);
    if (!saved) return clonarPadroes();

    const parsed = JSON.parse(saved) as Partial<AdminSettings>;
    const defaults = clonarPadroes();
    return {
      ...defaults,
      ...parsed,
      categories: Array.isArray(parsed.categories)
        ? parsed.categories
        : defaults.categories,
      highlights: normalizarDestaques(parsed.highlights),
      kit5: { ...defaults.kit5, ...parsed.kit5 },
      kit20: { ...defaults.kit20, ...parsed.kit20, entregaGratis: true },
      pratosKit20: Array.isArray(parsed.pratosKit20) ? parsed.pratosKit20 : defaults.pratosKit20,
      pratosQuentes: Array.isArray(parsed.pratosQuentes) ? parsed.pratosQuentes : defaults.pratosQuentes,
      horario: { ...defaults.horario, ...parsed.horario },
      menuItems: Array.isArray(parsed.menuItems) ? parsed.menuItems : [],
      excludedMenuIds: Array.isArray(parsed.excludedMenuIds) ? parsed.excludedMenuIds : [],
      deletedComboIds: Array.isArray(parsed.deletedComboIds) ? parsed.deletedComboIds : [],
      combos: Array.isArray(parsed.combos) ? parsed.combos : [],
    };
  } catch (error) {
    console.error('Não foi possível carregar as configurações administrativas:', error);
    return clonarPadroes();
  }
};

export const saveAdminSettings = (settings: AdminSettings): void => {
  window.localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(settings));
};

export const loadStoreStatus = (): StoreStatus => {
  const defaultStatus: StoreStatus = { pausada: false, motivo: '', voltarAs: '' };
  try {
    const saved = window.localStorage.getItem(STORE_STATUS_KEY);
    return saved ? { ...defaultStatus, ...JSON.parse(saved) } : defaultStatus;
  } catch (error) {
    console.error('Não foi possível carregar o status da loja:', error);
    return defaultStatus;
  }
};

export const saveStoreStatus = (status: StoreStatus): void => {
  window.localStorage.setItem(STORE_STATUS_KEY, JSON.stringify(status));
};

export const mergeSavedMenuItems = (
  items: MenuItem[],
  savedItems: MenuItem[],
  excludedIds: string[] = [],
): MenuItem[] => {
  const savedById = new Map(savedItems.map((item) => [item.id, item]));
  const excluded = new Set(excludedIds);
  const merged = items.filter((item) => !excluded.has(item.id)).map((item) => {
    const saved = savedById.get(item.id);
    if (!saved) return item;
    return {
      ...item,
      title: saved.title,
      description: saved.description,
      price: saved.price,
      imageUrl: saved.imageUrl,
      category: saved.category,
      available: saved.available,
      complements: saved.complements ?? item.complements,
    };
  });
  const existingIds = new Set(items.map((item) => item.id));
  const newItems = savedItems.filter(
    (item) => !existingIds.has(item.id) && !excluded.has(item.id) && !item.externalProductId,
  );
  return [...merged, ...newItems];
};
