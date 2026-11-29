import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATEGORIES } from '@/constants/categories';

export const DEFAULT_CATEGORY_STORAGE_KEY = '@quickbiz_default_category';
export const FALLBACK_CATEGORY = 'Other';

export async function getDefaultCategory() {
  try {
    const saved = await AsyncStorage.getItem(DEFAULT_CATEGORY_STORAGE_KEY);
    if (saved && CATEGORIES.includes(saved)) {
      return saved;
    }
  } catch {
    // Fall back to default category on storage errors
  }
  return FALLBACK_CATEGORY;
}

export async function saveDefaultCategory(category) {
  if (!CATEGORIES.includes(category)) return;
  try {
    await AsyncStorage.setItem(DEFAULT_CATEGORY_STORAGE_KEY, category);
  } catch (err) {
    console.warn('Failed to save default category:', err);
  }
}

export function useDefaultCategory() {
  const [defaultCategory, setDefaultCategoryState] = useState(FALLBACK_CATEGORY);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getDefaultCategory().then(cat => {
        if (active) setDefaultCategoryState(cat);
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const setDefaultCategory = useCallback(async cat => {
    setDefaultCategoryState(cat);
    await saveDefaultCategory(cat);
  }, []);

  return {
    defaultCategory,
    setDefaultCategory
  };
}
