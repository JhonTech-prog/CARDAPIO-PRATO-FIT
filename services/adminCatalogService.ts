import { MenuItem } from '../types';
import { MenuHighlight } from '../data/adminSettings';
import { getApiUrl } from './apiUrl';

export interface SharedMenuSnapshot {
  initialized: boolean;
  items: MenuItem[];
  excludedMenuIds: string[];
}

export interface SharedHighlightsSnapshot {
  initialized: boolean;
  highlights: MenuHighlight[];
}

interface ApiError {
  error?: string;
}

const readResponse = async <T,>(response: Response): Promise<T> => {
  let payload: T & ApiError;
  try {
    payload = await response.json() as T & ApiError;
  } catch {
    throw new Error('O servidor retornou uma resposta inválida.');
  }
  if (!response.ok) {
    throw new Error(payload.error || `A solicitação falhou (${response.status}).`);
  }
  return payload;
};

const apiRequest = (path: string, init?: RequestInit) =>
  fetch(`${getApiUrl()}${path}`, init);

export const fetchSharedMenu = async (): Promise<SharedMenuSnapshot> => {
  const response = await apiRequest('/api/menu');
  const result = await readResponse<Partial<SharedMenuSnapshot>>(response);
  if (!Array.isArray(result.items) || !Array.isArray(result.excludedMenuIds)) {
    throw new Error('O servidor retornou um cardápio inválido.');
  }
  return {
    initialized: result.initialized === true,
    items: result.items,
    excludedMenuIds: result.excludedMenuIds,
  };
};

export const fetchSharedHighlights = async (): Promise<SharedHighlightsSnapshot> => {
  const response = await apiRequest('/api/highlights');
  const result = await readResponse<Partial<SharedHighlightsSnapshot>>(response);
  if (!Array.isArray(result.highlights)) {
    throw new Error('O servidor retornou destaques inválidos.');
  }
  return {
    initialized: result.initialized === true,
    highlights: result.highlights,
  };
};

export const saveSharedMenu = async (
  items: MenuItem[],
  excludedMenuIds: string[],
  adminToken: string,
): Promise<void> => {
  const response = await apiRequest('/api/admin/menu', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ items, excludedMenuIds }),
  });
  await readResponse<{ success: boolean }>(response);
};

export const saveSharedHighlights = async (
  highlights: MenuHighlight[],
  adminToken: string,
): Promise<void> => {
  const response = await apiRequest('/api/admin/highlights', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ highlights }),
  });
  await readResponse<{ success: boolean }>(response);
};
