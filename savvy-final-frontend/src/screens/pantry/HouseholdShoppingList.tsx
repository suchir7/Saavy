import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { isAxiosError } from 'axios';
import { Colors, Radius, Typography } from '../../constants/theme';
import * as HouseholdService from '../../services/householdService';

interface Props {
  onOpenHousehold: () => void;
  refreshToken: number;
}

function getErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const message = error.response?.data?.error;
    if (typeof message === 'string') return message;
  }
  return 'Could not reach the household service. Please try again.';
}

export default function HouseholdShoppingList({ onOpenHousehold, refreshToken }: Props) {
  const [items, setItems] = useState<HouseholdService.ShoppingListItem[]>([]);
  const [members, setMembers] = useState<HouseholdService.HouseholdMember[]>([]);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [list, householdMembers] = await Promise.all([
        HouseholdService.getShoppingList(),
        HouseholdService.getHouseholdMembers(),
      ]);
      setItems(list);
      setMembers(householdMembers);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh, refreshToken]);

  const handleAdd = async () => {
    const cleanName = name.trim();
    const parsedQuantity = Number(quantity);
    if (!cleanName || !Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
      Alert.alert('Check the item', 'Enter an item name and a quantity greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await HouseholdService.addShoppingItem({
        name: cleanName,
        quantity: parsedQuantity,
        unit: unit.trim() || null,
        assigned_user_id: assignee,
      });
      setName('');
      setQuantity('1');
      setUnit('');
      await refresh();
    } catch (requestError) {
      Alert.alert('Could not add item', getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const updateItem = async (
    item: HouseholdService.ShoppingListItem,
    updates: { status?: HouseholdService.ShoppingListItem['status']; assigned_user_id?: string | null }
  ) => {
    try {
      await HouseholdService.updateShoppingItem(item.id, updates);
      await refresh();
    } catch (requestError) {
      Alert.alert('Could not update item', getErrorMessage(requestError));
    }
  };

  const removeItem = (item: HouseholdService.ShoppingListItem) => {
    Alert.alert('Remove item?', `Remove ${item.item_name} from the shared list?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await HouseholdService.removeShoppingItem(item.id);
            await refresh();
          } catch (requestError) {
            Alert.alert('Could not remove item', getErrorMessage(requestError));
          }
        },
      },
    ]);
  };

  const chooseAssignee = (item: HouseholdService.ShoppingListItem) => {
    Alert.alert('Assign grocery', `Choose who will pick up ${item.item_name}.`, [
      { text: 'Anyone', onPress: () => void updateItem(item, { assigned_user_id: null }) },
      ...members.map(member => ({
        text: member.name,
        onPress: () => void updateItem(item, { assigned_user_id: member.id }),
      })),
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const activeItems = items.filter(item => item.status === 'needed');
  const purchasedItems = items.filter(item => item.status === 'purchased');

  return (
    <View>
      <View style={styles.intro}>
        <Text style={styles.title}>Shared shopping list</Text>
        <Text style={styles.subtitle}>Coordinate household groceries and avoid duplicate buys.</Text>
      </View>

      <View style={styles.form}>
        <TextInput
          style={styles.nameInput}
          value={name}
          onChangeText={setName}
          placeholder="Add a grocery item"
          placeholderTextColor={Colors.textTertiary}
          maxLength={120}
          returnKeyType="done"
          accessibilityLabel="Grocery item name"
        />
        <View style={styles.quantityRow}>
          <TextInput
            style={styles.quantityInput}
            value={quantity}
            onChangeText={setQuantity}
            placeholder="Qty"
            placeholderTextColor={Colors.textTertiary}
            keyboardType="decimal-pad"
            accessibilityLabel="Quantity"
          />
          <TextInput
            style={styles.unitInput}
            value={unit}
            onChangeText={setUnit}
            placeholder="Unit (optional)"
            placeholderTextColor={Colors.textTertiary}
            maxLength={20}
            accessibilityLabel="Unit"
          />
          <TouchableOpacity
            style={[styles.addButton, saving && styles.disabled]}
            onPress={handleAdd}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Add grocery to shared list"
          >
            <Text style={styles.addButtonText}>{saving ? '…' : 'Add'}</Text>
          </TouchableOpacity>
        </View>

        {members.length > 1 && (
          <View style={styles.assignRow}>
            <Text style={styles.assignLabel}>Assign:</Text>
            <TouchableOpacity
              style={[styles.memberChip, assignee === null && styles.memberChipSelected]}
              onPress={() => setAssignee(null)}
              accessibilityRole="button"
              accessibilityLabel="Assign to anyone"
            >
              <Text style={[styles.memberChipText, assignee === null && styles.memberChipTextSelected]}>Anyone</Text>
            </TouchableOpacity>
            {members.map(member => (
              <TouchableOpacity
                key={member.id}
                style={[styles.memberChip, assignee === member.id && styles.memberChipSelected]}
                onPress={() => setAssignee(member.id)}
                accessibilityRole="button"
                accessibilityLabel={`Assign to ${member.name}`}
              >
                <Text style={[styles.memberChipText, assignee === member.id && styles.memberChipTextSelected]}>
                  {member.name.split(' ')[0]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {loading ? (
        <Text style={styles.emptyText}>Loading shared list…</Text>
      ) : error ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity onPress={() => void refresh()} style={styles.retryButton} accessibilityRole="button">
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
          {error.toLowerCase().includes('household') && (
            <TouchableOpacity onPress={onOpenHousehold} style={styles.householdButton}>
              <Text style={styles.householdButtonText}>Set up a household</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : items.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Your shared list is clear</Text>
          <Text style={styles.emptyText}>Add groceries here, or send recipe ingredients to the list before shopping.</Text>
        </View>
      ) : (
        <>
          {activeItems.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>To buy · {activeItems.length}</Text>
              {activeItems.map(item => (
                <View key={item.id} style={styles.itemCard}>
                  <TouchableOpacity
                    style={styles.checkButton}
                    onPress={() => void updateItem(item, { status: 'purchased' })}
                    accessibilityRole="button"
                    accessibilityLabel={`Mark ${item.item_name} purchased`}
                  >
                    <Text style={styles.checkText}>○</Text>
                  </TouchableOpacity>
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemName}>{item.item_name}</Text>
                    <Text style={styles.itemMeta}>
                      {item.quantity} {item.unit || ''}
                      {item.assigned_to_name ? ` · ${item.assigned_to_name}` : ' · Anyone'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => chooseAssignee(item)}
                    accessibilityRole="button"
                    accessibilityLabel="Choose who will buy this item"
                  >
                    <Text style={styles.assignAction}>{item.assigned_to_name ? 'Change' : 'Assign'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => removeItem(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.item_name}`}
                    hitSlop={8}
                  >
                    <Text style={styles.removeAction}>×</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          {purchasedItems.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Purchased · {purchasedItems.length}</Text>
              {purchasedItems.map(item => (
                <View key={item.id} style={[styles.itemCard, styles.purchasedCard]}>
                  <TouchableOpacity
                    style={styles.checkButton}
                    onPress={() => void updateItem(item, { status: 'needed' })}
                    accessibilityRole="button"
                    accessibilityLabel={`Mark ${item.item_name} needed again`}
                  >
                    <Text style={styles.purchasedCheck}>✓</Text>
                  </TouchableOpacity>
                  <View style={styles.itemInfo}>
                    <Text style={styles.purchasedName}>{item.item_name}</Text>
                    <Text style={styles.itemMeta}>{item.quantity} {item.unit || ''}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => removeItem(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.item_name}`}
                    hitSlop={8}
                  >
                    <Text style={styles.removeAction}>×</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: 12 },
  title: { fontFamily: Typography.bold, fontSize: 18, color: Colors.ink },
  subtitle: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  form: { padding: 12, backgroundColor: Colors.white, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, marginBottom: 18 },
  nameInput: { height: 44, paddingHorizontal: 12, backgroundColor: Colors.offWhite, borderRadius: Radius.sm, fontFamily: Typography.regular, fontSize: 14, color: Colors.ink },
  quantityRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  quantityInput: { width: 68, height: 42, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 10, fontFamily: Typography.medium, color: Colors.ink },
  unitInput: { flex: 1, height: 42, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 10, fontFamily: Typography.regular, color: Colors.ink },
  addButton: { minWidth: 62, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.orange, borderRadius: Radius.sm, paddingHorizontal: 12 },
  addButtonText: { fontFamily: Typography.bold, fontSize: 13, color: Colors.white },
  disabled: { opacity: 0.6 },
  assignRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 10 },
  assignLabel: { fontFamily: Typography.medium, fontSize: 11, color: Colors.textSecondary },
  memberChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.offWhite },
  memberChipSelected: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  memberChipText: { fontFamily: Typography.medium, fontSize: 10, color: Colors.textSecondary },
  memberChipTextSelected: { color: Colors.white },
  emptyCard: { padding: 16, backgroundColor: Colors.white, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border },
  emptyTitle: { fontFamily: Typography.bold, fontSize: 14, color: Colors.ink, marginBottom: 4 },
  emptyText: { fontFamily: Typography.regular, fontSize: 12, lineHeight: 18, color: Colors.textSecondary },
  retryButton: { marginTop: 10, alignSelf: 'flex-start' },
  retryText: { fontFamily: Typography.bold, fontSize: 12, color: Colors.orange },
  householdButton: { marginTop: 12, alignSelf: 'flex-start', borderRadius: Radius.sm, backgroundColor: Colors.ink, paddingHorizontal: 12, paddingVertical: 8 },
  householdButtonText: { fontFamily: Typography.bold, fontSize: 12, color: Colors.white },
  section: { marginBottom: 16 },
  sectionTitle: { fontFamily: Typography.bold, fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 7 },
  itemCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 10, marginBottom: 6 },
  purchasedCard: { opacity: 0.72 },
  checkButton: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 22, color: Colors.textTertiary },
  purchasedCheck: { fontFamily: Typography.bold, fontSize: 17, color: Colors.green },
  itemInfo: { flex: 1, minWidth: 0 },
  itemName: { fontFamily: Typography.semiBold, fontSize: 13, color: Colors.ink },
  itemMeta: { fontFamily: Typography.regular, fontSize: 10.5, color: Colors.textSecondary, marginTop: 2 },
  purchasedName: { fontFamily: Typography.medium, fontSize: 13, textDecorationLine: 'line-through', color: Colors.textSecondary },
  assignAction: { fontFamily: Typography.medium, fontSize: 10, color: Colors.blue },
  removeAction: { fontFamily: Typography.regular, fontSize: 21, lineHeight: 22, color: Colors.red, paddingHorizontal: 3 },
});
