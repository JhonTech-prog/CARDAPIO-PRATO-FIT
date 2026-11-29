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

// TODO: substituir o armazenamento local por uma API (Supabase/MongoDB) para sincronizar dispositivos.
export const loadAdminSettings = (): AdminSettings => {
  try {
    const saved = window.localStorage.getItem(ADMIN_SETTINGS_KEY);
    if (!saved) return clonarPadroes();

    const parsed = JSON.parse(saved) as Partial<AdminSettings>;
    const defaults = clonarPadroes();
    return {
      ...defaults,
      ...parsed,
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
    };
  });
  const existingIds = new Set(items.map((item) => item.id));
  const newItems = savedItems.filter(
    (item) => !existingIds.has(item.id) && !excluded.has(item.id) && !item.externalProductId,
  );
  return [...merged, ...newItems];
};
