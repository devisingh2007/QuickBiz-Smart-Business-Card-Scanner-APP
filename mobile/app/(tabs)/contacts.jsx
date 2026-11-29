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
import { exportService, } from '@/services/export.service';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useLocalSearchParams, useRouter, } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState, } from 'react';
import { ActivityIndicator, Alert, BackHandler, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, } from 'react-native';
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
  const params = useLocalSearchParams();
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
  const [onlyLowQuality, setOnlyLowQuality] = useState(false);
  const [sortBy, setSortBy] = useState('recent');
  const [isSortModalVisible, setIsSortModalVisible] = useState(false);
  const [allContacts, setAllContacts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [isBulkCategoryModalVisible, setIsBulkCategoryModalVisible] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const categories = ['All', 'Favorites', ...CATEGORIES];
  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds([]);
    setIsBulkCategoryModalVisible(false);
  }, []);
  useEffect(() => {
    if (!selectionMode) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      exitSelectionMode();
      return true;
    });
    return () => subscription.remove();
  }, [selectionMode, exitSelectionMode]);
  const enterSelectionMode = id => {
    if (!id) return;
    setSelectionMode(true);
    setSelectedIds(prev => (prev.includes(id) ? prev : [...prev, id]));
  };
  const toggleSelectId = id => {
    if (!id) return;
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };
  const allVisibleSelected = contacts.length > 0 && contacts.every(c => selectedIds.includes(c.id));
  const handleSelectAllToggle = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(contacts.map(c => c.id).filter(Boolean));
    }
  };
  const handleBulkDelete = () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    const count = selectedIds.length;
    Alert.alert('Delete Contacts', `Delete ${count} selected ${count === 1 ? 'contact' : 'contacts'}? This removes them from QuickBiz and linked phonebook records.`, [{
      text: 'Cancel',
      style: 'cancel'
    }, {
      text: 'Delete',
      style: 'destructive',
      onPress: async () => {
        setBulkBusy(true);
        try {
          await contactStore.bulkDelete(selectedIds);
          setAllContacts([...contactStore.getContacts()]);
          exitSelectionMode();
        } catch (err) {
          Alert.alert('Delete Failed', err?.message || 'Unable to delete selected contacts.');
        } finally {
          setBulkBusy(false);
        }
      }
    }]);
  };
  const handleBulkUpdateCategory = async newCategory => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await contactStore.bulkUpdateCategory(selectedIds, newCategory);
      setAllContacts([...contactStore.getContacts()]);
      exitSelectionMode();
    } catch (err) {
      Alert.alert('Update Failed', err?.message || 'Unable to update category.');
    } finally {
      setBulkBusy(false);
    }
  };
  const handleBulkExport = () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    const idSet = new Set(selectedIds);
    const chosen = allContacts.filter(c => idSet.has(c.id));
    if (chosen.length === 0) return;
    Alert.alert(`Export ${chosen.length} Contacts`, 'Choose export format:', [{
      text: 'Cancel',
      style: 'cancel'
    }, {
      text: 'CSV',
      onPress: async () => {
        try {
          await exportService.shareAllContactsCsv(chosen);
          exitSelectionMode();
        } catch (err) {
          Alert.alert('Export Failed', err?.message || 'Unable to export selected contacts as CSV.');
        }
      }
    }, {
      text: 'vCard',
      onPress: async () => {
        try {
          await exportService.shareAllContactsVCard(chosen);
          exitSelectionMode();
        } catch (err) {
          Alert.alert('Export Failed', err?.message || 'Unable to export selected contacts as vCard.');
        }
      }
    }]);
  };
  useEffect(() => {
    AsyncStorage.getItem(SORT_STORAGE_KEY).then(saved => {
      if (saved && SORT_OPTIONS.some(opt => opt.key === saved)) {
        setSortBy(saved);
      }
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (typeof params.category === 'string' && ['All', 'Favorites', ...CATEGORIES].includes(params.category)) {
      setSelectedCategory(params.category);
    }
    if (typeof params.q === 'string') {
      setSearchQuery(params.q);
    }
    if (typeof params.sort === 'string' && SORT_OPTIONS.some(opt => opt.key === params.sort)) {
      setSortBy(params.sort);
    }
    if (params.quality === 'low') {
      setOnlyLowQuality(true);
    } else if (params.category || params.q) {
      setOnlyLowQuality(false);
    }
  }, [params.category, params.q, params.sort, params.quality]);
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
      if (contact?.deletedAt) return false;
      const matchesSearch = !query || contact.name.toLowerCase().includes(query) || contact.company && contact.company.toLowerCase().includes(query) || contact.designation && contact.designation.toLowerCase().includes(query) || contact.notes && contact.notes.toLowerCase().includes(query) || contact.metAt && contact.metAt.toLowerCase().includes(query) || (contact.tags || []).some(t => t.toLowerCase().includes(query)) || (contact.emails || []).some(e => e.value.toLowerCase().includes(query)) || (contact.phones || []).some(p => p.value.toLowerCase().includes(query));
      const matchesCategory = selectedCategory === 'All' || (selectedCategory === 'Favorites' ? Boolean(contact.isFavorite) : contact.category === selectedCategory);
      const matchesTag = !selectedTag || (contact.tags || []).includes(selectedTag);
      const matchesQuality = !onlyLowQuality || (typeof contact.extractionQualityScore === 'number' && contact.extractionQualityScore < 60);
      return matchesSearch && matchesCategory && matchesTag && matchesQuality;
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
  }, [allContacts, selectedCategory, selectedTag, onlyLowQuality, debouncedSearchQuery, sortBy]);
  useFocusEffect(useCallback(() => {
    fetchContacts();
  }, [fetchContacts]));
  return <SafeAreaView style={[styles.safeArea, {
    backgroundColor: colors.background
  }]} edges={['top', 'left', 'right']}>
    {/* Editorial Header */}
    <View style={styles.header}>
      {selectionMode ? <>
          <View style={{
          flex: 1,
          marginRight: 8
        }}>
            <Text style={[styles.headerTitle, {
            color: colors.textPrimary
          }]} numberOfLines={1}>{selectedIds.length} selected</Text>
            <Text style={[styles.countBadge, {
            color: colors.textMuted
          }]} numberOfLines={1}>
              Tap contacts to toggle
            </Text>
          </View>
          <View style={styles.selectionHeaderActions}>
            <TouchableOpacity style={[styles.selectionHeaderBtn, {
            backgroundColor: colors.surface,
            borderColor: colors.border
          }]} onPress={handleSelectAllToggle} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={allVisibleSelected ? 'Deselect all' : 'Select all'}>
              <Text style={[styles.selectionHeaderBtnText, {
              color: Palette.primary
            }]}>
                {allVisibleSelected ? 'Clear all' : 'Select all'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.selectionHeaderBtn, {
            backgroundColor: colors.surface,
            borderColor: colors.border
          }]} onPress={exitSelectionMode} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel="Cancel selection">
              <Text style={[styles.selectionHeaderBtnText, {
              color: colors.textSecondary
            }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </> : <>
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
        </>}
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

    {onlyLowQuality ? <View style={[styles.lowQualityBanner, {
      backgroundColor: Palette.warningLight,
      borderBottomColor: colors.borderSoft
    }]}>
        <Text style={styles.lowQualityBannerText}>Showing cards with quality score under 60%</Text>
        <TouchableOpacity onPress={() => setOnlyLowQuality(false)} accessibilityRole="button" accessibilityLabel="Clear quality filter">
          <Text style={styles.lowQualityClearText}>Clear</Text>
        </TouchableOpacity>
      </View> : null}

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
    })} /> : <FlatList data={contacts} keyExtractor={(item, index) => item.id || index.toString()} contentContainerStyle={[styles.listContent, selectionMode && {
      paddingBottom: 96
    }]} renderItem={({
      item,
      index
    }) => <ContactRow contact={item} selectionMode={selectionMode} selected={selectedIds.includes(item.id)} onLongPress={() => enterSelectionMode(item.id)} onPress={() => selectionMode ? toggleSelectId(item.id) : router.push({
      pathname: '/contact-details',
      params: {
        id: item.id
      }
    })} showDivider={index < contacts.length - 1} />} />}

    {selectionMode ? <View style={[styles.bulkActionBar, {
      backgroundColor: colors.card,
      borderTopColor: colors.border
    }]}>
        <TouchableOpacity style={[styles.bulkActionBtn, selectedIds.length === 0 && styles.bulkActionDisabled]} disabled={selectedIds.length === 0 || bulkBusy} onPress={() => setIsBulkCategoryModalVisible(true)} accessibilityRole="button" accessibilityLabel="Change category for selected contacts">
          <IconSymbol name="tag.fill" size={16} color={Palette.primary} />
          <Text style={[styles.bulkActionLabel, {
          color: colors.textPrimary
        }]}>Category</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.bulkActionBtn, selectedIds.length === 0 && styles.bulkActionDisabled]} disabled={selectedIds.length === 0 || bulkBusy} onPress={handleBulkExport} accessibilityRole="button" accessibilityLabel="Export selected contacts">
          <IconSymbol name="square.and.arrow.up" size={16} color={colors.textPrimary} />
          <Text style={[styles.bulkActionLabel, {
          color: colors.textPrimary
        }]}>Export</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.bulkActionBtn, selectedIds.length === 0 && styles.bulkActionDisabled]} disabled={selectedIds.length === 0 || bulkBusy} onPress={handleBulkDelete} accessibilityRole="button" accessibilityLabel="Delete selected contacts">
          <IconSymbol name="trash.fill" size={16} color={Palette.error} />
          <Text style={[styles.bulkActionLabel, {
          color: Palette.error
        }]}>Delete</Text>
        </TouchableOpacity>
      </View> : null}

    {/* Bulk Change Category Bottom Sheet Modal */}
    <Modal visible={isBulkCategoryModalVisible} transparent animationType="slide" onRequestClose={() => setIsBulkCategoryModalVisible(false)}>
      <Pressable style={styles.bottomSheetBackdrop} onPress={() => setIsBulkCategoryModalVisible(false)}>
        <Pressable style={[styles.bottomSheetContent, {
        backgroundColor: colors.card,
        borderColor: colors.border
      }]} onPress={e => e.stopPropagation()}>
          <View style={[styles.modalHeader, {
          borderBottomColor: colors.borderSoft
        }]}>
            <Text style={[styles.modalTitle, {
            color: colors.textPrimary
          }]}>Change Category ({selectedIds.length})</Text>
            <TouchableOpacity onPress={() => setIsBulkCategoryModalVisible(false)} style={[styles.modalCloseBtn, {
            backgroundColor: colors.surface
          }]} accessibilityRole="button" accessibilityLabel="Close category picker">
              <IconSymbol name="xmark" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <View style={styles.sortOptionsList}>
            {CATEGORIES.map(cat => <TouchableOpacity key={cat} style={[styles.sortOption, {
            backgroundColor: colors.surface,
            borderColor: colors.borderSoft
          }]} onPress={() => handleBulkUpdateCategory(cat)} disabled={bulkBusy} activeOpacity={0.7}>
                <Text style={[styles.sortOptionText, {
              color: colors.textPrimary
            }]}>{cat}</Text>
                <IconSymbol name="chevron.right" size={14} color={colors.textMuted} />
              </TouchableOpacity>)}
          </View>
        </Pressable>
      </Pressable>
    </Modal>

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
  },
  selectionHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  selectionHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1
  },
  selectionHeaderBtnText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600'
  },
  bulkActionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1
  },
  bulkActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8
  },
  bulkActionDisabled: {
    opacity: 0.4
  },
  bulkActionLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  bottomSheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end'
  },
  bottomSheetContent: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    padding: 20,
    paddingBottom: 28
  },
  lowQualityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  lowQualityBannerText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600',
    color: '#78350F'
  },
  lowQualityClearText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.primary
  }
});