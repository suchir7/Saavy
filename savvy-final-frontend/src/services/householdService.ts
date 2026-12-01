import api from './api';

export interface HouseholdMember {
  id: string;
  name: string;
  role: string;
}

export interface ShoppingListItem {
  id: string;
  item_name: string;
  quantity: number;
  unit: string | null;
  assigned_user_id: string | null;
  assigned_to_name: string | null;
  added_by: string;
  added_by_name: string;
  status: 'needed' | 'purchased';
  created_at: string;
  purchased_at: string | null;
}

export interface ShoppingListPayload {
  name: string;
  quantity?: number;
  unit?: string | null;
  assigned_user_id?: string | null;
}

export async function getHouseholdMembers(): Promise<HouseholdMember[]> {
  const { data } = await api.get('/household');
  return data.members || [];
}

export async function getShoppingList(): Promise<ShoppingListItem[]> {
  const { data } = await api.get('/household/shopping-list');
  return data.items;
}

export async function addShoppingItem(item: ShoppingListPayload): Promise<void> {
  await api.post('/household/shopping-list', item);
}

export async function addShoppingItems(items: ShoppingListPayload[]): Promise<{ added: number; skipped: number }> {
  const { data } = await api.post('/household/shopping-list/bulk', { items });
  return data;
}

export async function updateShoppingItem(
  id: string,
  updates: { status?: ShoppingListItem['status']; assigned_user_id?: string | null }
): Promise<void> {
  await api.patch(`/household/shopping-list/${id}`, updates);
}

export async function removeShoppingItem(id: string): Promise<void> {
  await api.delete(`/household/shopping-list/${id}`);
}
