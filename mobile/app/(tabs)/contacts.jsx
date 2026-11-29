import { ContactRow, } from '@/components/ui/ContactRow';
import { EmptyState, } from '@/components/ui/EmptyState';
import { IconSymbol, } from '@/components/ui/icon-symbol';
import { SearchInput, } from '@/components/ui/SearchInput';
import { CATEGORIES, } from '@/constants/categories';
import { Palette, Typography, } from '@/constants/theme';
import { useDefaultCategory, } from '@/hooks/use-default-category';
import { useTheme, } from '@/hooks/use-theme';
import { apiService, } from '@/services/api.service';
import { contactStore, } from '@/services/contact.store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter, } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState, } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, } from 'react-native';
import { SafeAreaView, } from 'react-native-safe-area-context';
const SORT_STORAGE_KEY = '@quickbiz_contacts_sort';
const SORT_OPTIONS = [{
  key: 'recent',
  label: 'Recent'
}, {
  key: 'az',
  label: 'A-Z'
}, {
  key: 'company',
  label: 'Company'
}, {
  key: 'quality',
  label: 'Quality score'
}];
export default function ContactsScreen() {
  const router = useRouter();
  const {
    colors,
    isDark
  } = useTheme();
  const {
    defaultCategory
  } = useDefaultCategory();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedTag, setSelectedTag] = useState(null);
  const [sortBy, setSortBy] = useState('recent');
  const [isSortModalVisible, setIsSortModalVisible] = useState(false);
  const [allContacts, setAllContacts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(false);
  const categories = ['All', 'Favorites', ...CATEGORIES];
  useEffect(() => {
    AsyncStorage.getItem(SORT_STORAGE_KEY).then(saved => {
      if (saved && SORT_OPTIONS.some(opt => opt.key === saved)) {
        setSortBy(saved);
      }
    }).catch(() => {});
  }, []);
  const handleSelectSort = async key => {
    setSortBy(key);
    setIsSortModalVisible(false);
    try {
      await AsyncStorage.setItem(SORT_STORAGE_KEY, key);
    } catch (err) {
      console.warn('Failed to save sort preference:', err);
    }
  };
  const fetchContacts = useCallback(async () => {
    setLoading(true);
    try {
      await contactStore.initialize();
      if (apiService.isAuthenticated()) {
        try {
          await contactStore.syncPendingContacts();
        } catch (err) {
          console.warn('Sync pending contacts failed:', err);
        }
      }
      const storedContacts = contactStore.getContacts();
      setAllContacts(storedContacts);
    } catch (err) {
      console.warn('Failed to load contacts:', err.message || err);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 150);
    return () => clearTimeout(handler);
  }, [searchQuery]);
  const availableTags = useMemo(() => {
    const tagSet = new Set();
    for (const contact of allContacts) {
      for (const tag of contact.tags || []) {
        if (typeof tag === 'string' && tag.trim()) {
          tagSet.add(tag.trim().toLowerCase());
        }
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  }, [allContacts]);
  useEffect(() => {
    if (selectedTag && !availableTags.includes(selectedTag)) {
      setSelectedTag(null);
    }
  }, [availableTags, selectedTag]);
  useEffect(() => {
    const query = debouncedSearchQuery.toLowerCase().trim();
    const filtered = allContacts.filter(contact => {
      const matchesSearch = !query || contact.name.toLowerCase().includes(query) || contact.company && contact.company.toLowerCase().includes(query) || contact.designation && contact.designation.toLowerCase().includes(query) || contact.notes && contact.notes.toLowerCase().includes(query) || contact.metAt && contact.metAt.toLowerCase().includes(query) || (contact.tags || []).some(t => t.toLowerCase().includes(query)) || (contact.emails || []).some(e => e.value.toLowerCase().includes(query)) || (contact.phones || []).some(p => p.value.toLowerCase().includes(query));
      const matchesCategory = selectedCategory === 'All' || (selectedCategory === 'Favorites' ? Boolean(contact.isFavorite) : contact.category === selectedCategory);
      const matchesTag = !selectedTag || (contact.tags || []).includes(selectedTag);
      return matchesSearch && matchesCategory && matchesTag;
    });
    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'az') {
        return (a.name || '').localeCompare(b.name || '', undefined, {
          sensitivity: 'base'
        });
      }
      if (sortBy === 'company') {
        const compA = (a.company || '').trim();
        const compB = (b.company || '').trim();
        if (compA && !compB) return -1;
        if (!compA && compB) return 1;
        const cmp = compA.localeCompare(compB, undefined, {
          sensitivity: 'base'
        });
        return cmp !== 0 ? cmp : (a.name || '').localeCompare(b.name || '', undefined, {
          sensitivity: 'base'
        });
      }
      if (sortBy === 'quality') {
        const scoreDiff = (b.extractionQualityScore ?? -1) - (a.extractionQualityScore ?? -1);
        return scoreDiff !== 0 ? scoreDiff : (a.name || '').localeCompare(b.name || '', undefined, {
          sensitivity: 'base'
        });
      }
      const timeA = new Date(a.localUpdatedAt || a.createdAt || 0).getTime() || 0;
      const timeB = new Date(b.localUpdatedAt || b.createdAt || 0).getTime() || 0;
      return timeB - timeA;
    });
    setContacts(sorted);
  }, [allContacts, selectedCategory, selectedTag, debouncedSearchQuery, sortBy]);
  useFocusEffect(useCallback(() => {
    fetchContacts();
  }, [fetchContacts]));
  return <SafeAreaView style={[styles.safeArea, {
    backgroundColor: colors.background
  }]} edges={['top', 'left', 'right']}>
    {/* Editorial Header */}
    <View style={styles.header}>
      <View>
        <Text style={[styles.headerTitle, {
          color: colors.textPrimary
        }]}>Contacts</Text>
        <Text style={[styles.countBadge, {
          color: colors.textMuted
        }]}>
          {contacts.length} {contacts.length === 1 ? 'record' : 'records'}
        </Text>
      </View>

      <TouchableOpacity style={styles.newContactBtn} onPress={() => router.push({
        pathname: '/review',
        params: {
          category: selectedCategory !== 'All' && selectedCategory !== 'Favorites' ? selectedCategory : defaultCategory
        }
      })} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel="Add new contact">
        <IconSymbol name="plus" size={14} color="#FFFFFF" />
        <Text style={styles.newContactBtnText}>New Contact</Text>
      </TouchableOpacity>
    </View>

    {/* Search Bar + Sort Trigger */}
    <View style={styles.searchContainer}>
      <View style={styles.searchRow}>
        <View style={{
        flex: 1
      }}>
          <SearchInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Search name, company, email..." />
        </View>
        <TouchableOpacity onPress={() => setIsSortModalVisible(true)} activeOpacity={0.75} style={[styles.sortButton, {
        backgroundColor: colors.surface,
        borderColor: colors.border
      }]} accessibilityRole="button" accessibilityLabel="Sort contacts">
          <IconSymbol name="arrow.up.arrow.down" size={15} color={colors.textPrimary} />
          <Text style={[styles.sortButtonText, {
          color: colors.textPrimary
        }]}>
            {SORT_OPTIONS.find(opt => opt.key === sortBy)?.label || 'Recent'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>

    {/* Mistral Category Filter Pills */}
    <View style={[styles.categoryContainer, {
      borderBottomColor: colors.borderSoft
    }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
        {categories.map(category => {
          const isSelected = selectedCategory === category;
          return <TouchableOpacity key={category} onPress={() => setSelectedCategory(category)} activeOpacity={0.8} style={[styles.categoryPill, isSelected ? {
            backgroundColor: isDark ? colors.card : colors.textPrimary,
            borderColor: isDark ? colors.primary : colors.textPrimary
          } : {
            backgroundColor: colors.surface,
            borderColor: colors.border
          }]}>
            <Text style={[styles.categoryText, isSelected ? {
              color: isDark ? colors.primary : '#FFFFFF',
              fontWeight: '600'
            } : {
              color: colors.textSecondary
            }]}>
              {category}
            </Text>
          </TouchableOpacity>;
        })}
      </ScrollView>
    </View>

    {/* Custom Tag Filter Strip */}
    {availableTags.length > 0 && <View style={[styles.tagFilterContainer, {
      borderBottomColor: colors.borderSoft
    }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
          <TouchableOpacity onPress={() => setSelectedTag(null)} activeOpacity={0.8} style={[styles.tagFilterPill, !selectedTag ? {
          backgroundColor: Palette.primary,
          borderColor: Palette.primary
        } : {
          backgroundColor: colors.surface,
          borderColor: colors.border
        }]}>
            <Text style={[styles.tagFilterText, !selectedTag ? {
            color: '#FFFFFF',
            fontWeight: '600'
          } : {
            color: colors.textSecondary
          }]}>
              All Tags
            </Text>
          </TouchableOpacity>
          {availableTags.map(tag => {
          const isSelected = selectedTag === tag;
          return <TouchableOpacity key={tag} onPress={() => setSelectedTag(isSelected ? null : tag)} activeOpacity={0.8} style={[styles.tagFilterPill, isSelected ? {
            backgroundColor: Palette.primary,
            borderColor: Palette.primary
          } : {
            backgroundColor: colors.surface,
            borderColor: colors.border
          }]}>
                <Text style={[styles.tagFilterText, isSelected ? {
              color: '#FFFFFF',
              fontWeight: '600'
            } : {
              color: colors.textSecondary
            }]}>
                  #{tag}
                </Text>
              </TouchableOpacity>;
        })}
        </ScrollView>
      </View>}

    {/* Contact List */}
    {loading ? <View style={styles.loadingContainer}>
      <ActivityIndicator color={Palette.primary} size="small" />
      <Text style={[styles.loadingText, {
        color: colors.textMuted
      }]}>
        Refreshing directory...
      </Text>
    </View> : contacts.length === 0 ? <EmptyState title={searchQuery ? 'No Matching Contacts' : 'No Contacts Yet'} description={searchQuery ? `No contacts found matching "${searchQuery}". Try searching with a different term or category.` : 'Your contact library is empty. Scan a business card or enter details manually to start building your directory.'} actionTitle={searchQuery ? 'Clear Search' : 'Scan Business Card'} onAction={searchQuery ? () => setSearchQuery('') : () => router.push('/(tabs)/scan')} secondaryActionTitle={searchQuery ? undefined : 'Enter Manually'} onSecondaryAction={searchQuery ? undefined : () => router.push({
      pathname: '/review',
      params: {
        category: defaultCategory
      }
    })} /> : <FlatList data={contacts} keyExtractor={(item, index) => item.id || index.toString()} contentContainerStyle={styles.listContent} renderItem={({
      item,
      index
    }) => <ContactRow contact={item} onPress={() => router.push({
      pathname: '/contact-details',
      params: {
        id: item.id
      }
    })} showDivider={index < contacts.length - 1} />} />}

    {/* Sort Menu Modal */}
    <Modal visible={isSortModalVisible} transparent animationType="fade" onRequestClose={() => setIsSortModalVisible(false)}>
      <Pressable style={styles.modalBackdrop} onPress={() => setIsSortModalVisible(false)}>
        <Pressable style={[styles.modalContent, {
        backgroundColor: colors.card,
        borderColor: colors.border
      }]} onPress={e => e.stopPropagation()}>
          <View style={[styles.modalHeader, {
          borderBottomColor: colors.borderSoft
        }]}>
            <Text style={[styles.modalTitle, {
            color: colors.textPrimary
          }]}>Sort Contacts</Text>
            <TouchableOpacity onPress={() => setIsSortModalVisible(false)} style={[styles.modalCloseBtn, {
            backgroundColor: colors.surface
          }]} accessibilityRole="button" accessibilityLabel="Close sort menu">
              <IconSymbol name="xmark" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <View style={styles.sortOptionsList}>
            {SORT_OPTIONS.map(opt => {
            const isSelected = sortBy === opt.key;
            return <TouchableOpacity key={opt.key} style={[styles.sortOption, isSelected && {
              backgroundColor: isDark ? colors.surface : '#FFF8E0',
              borderColor: isDark ? colors.primary : '#E6D5A8'
            }]} onPress={() => handleSelectSort(opt.key)} activeOpacity={0.7}>
                  <Text style={[styles.sortOptionText, {
                color: colors.textPrimary
              }, isSelected && styles.sortOptionTextSelected]}>
                    {opt.label}
                  </Text>
                  {isSelected && <IconSymbol name="checkmark" size={16} color={Palette.primary} />}
                </TouchableOpacity>;
          })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  safeArea: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12
  },
  headerTitle: {
    fontFamily: Typography.fontFamily.serif,
    fontSize: 28,
    fontWeight: '400',
    letterSpacing: -0.6
  },
  countBadge: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2
  },
  newContactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    gap: 5
  },
  newContactBtnText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF'
  },
  searchContainer: {
    paddingHorizontal: 20,
    marginBottom: 12
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  sortButton: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  sortButtonText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600'
  },
  categoryContainer: {
    borderBottomWidth: 1,
    paddingBottom: 10,
    marginBottom: 4
  },
  categoryScroll: {
    paddingHorizontal: 20,
    gap: 8
  },
  categoryPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  categoryText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12
  },
  tagFilterContainer: {
    borderBottomWidth: 1,
    paddingVertical: 8,
    marginBottom: 4
  },
  tagFilterPill: {
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tagFilterText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11.5
  },
  listContent: {
    paddingBottom: 40
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loadingText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 13,
    marginTop: 10
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24
  },
  modalContent: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 12,
    borderWidth: 1,
    padding: 20
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  modalTitle: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 16,
    fontWeight: '600'
  },
  modalCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sortOptionsList: {
    gap: 6
  },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  sortOptionText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14
  },
  sortOptionTextSelected: {
    fontWeight: '600',
    color: Palette.primary
  }
});