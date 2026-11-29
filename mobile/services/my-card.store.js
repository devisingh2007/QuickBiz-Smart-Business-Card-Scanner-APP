import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiService } from './api.service.js';
import { normalizeProfileCard, reconcileProfileCards } from './my-card.helpers.js';

const getStorageKey = (userId) => `@quickbiz_my_card_${userId || 'guest'}`;

class MyCardStore {
    card = null;
    currentUserId = null;

    constructor() {
        apiService.registerOnLogout(async () => {
            await this.clearAll();
        });
    }

    async getCard() {
        const userId = apiService.getUser()?.id || 'guest';
        const key = getStorageKey(userId);
        try {
            this.currentUserId = userId;
            const raw = await AsyncStorage.getItem(key);
            if (!raw) {
                this.card = null;
                return null;
            }
            this.card = normalizeProfileCard(JSON.parse(raw));
            return this.card;
        } catch {
            this.card = null;
            return null;
        }
    }

    async saveLocal(card) {
        const userId = apiService.getUser()?.id || this.currentUserId || 'guest';
        this.currentUserId = userId;
        const normalized = normalizeProfileCard(card);
        this.card = normalized;
        await AsyncStorage.setItem(getStorageKey(userId), JSON.stringify(normalized));
        return normalized;
    }

    async saveCard(cardInput) {
        const normalized = normalizeProfileCard({
            ...cardInput,
            updatedAt: new Date().toISOString(),
        });
        await this.saveLocal(normalized);

        if (apiService.isAuthenticated()) {
            try {
                const savedRemote = await apiService.updateProfileCard(normalized);
                if (savedRemote) {
                    return await this.saveLocal(savedRemote);
                }
            } catch (err) {
                console.warn('[MyCardStore] Offline or failed syncing profile card:', err?.message || err);
            }
        }
        return normalized;
    }

    async syncWithCloud() {
        const localCard = await this.getCard();
        if (!apiService.isAuthenticated()) {
            return localCard;
        }
        try {
            const remoteCard = await apiService.getProfileCard();
            const { card, action } = reconcileProfileCards(localCard, remoteCard);
            if (action === 'push_remote' && card) {
                const updatedRemote = await apiService.updateProfileCard(card);
                return await this.saveLocal(updatedRemote || card);
            }
            if (action === 'save_local' && card) {
                return await this.saveLocal(card);
            }
            return card;
        } catch (err) {
            console.warn('[MyCardStore] Failed syncing profile card on startup/login:', err?.message || err);
            return localCard;
        }
    }

    async clearAll() {
        const userId = this.currentUserId || apiService.getUser()?.id || 'guest';
        this.card = null;
        try {
            await AsyncStorage.removeItem(getStorageKey(userId));
        } catch {
            // Ignore cleanup failure
        }
        this.currentUserId = null;
    }
}

export const myCardStore = new MyCardStore();
export default myCardStore;
