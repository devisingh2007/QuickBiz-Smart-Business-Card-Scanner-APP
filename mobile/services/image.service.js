import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const SAVE_CARD_IMAGES_KEY = '@quickbiz_save_card_images';
const CARD_IMAGES_DIR_NAME = 'cardImages';
const CONTACTS_STORAGE_PREFIX = '@quickbiz_contacts_';
const MAX_LONG_SIDE_PX = 800;
const JPEG_QUALITY = 0.7;

const getCardImagesDir = () => new Directory(Paths.document, CARD_IMAGES_DIR_NAME);

const ensureCardImagesDir = () => {
    const dir = getCardImagesDir();
    if (!dir.exists) {
        dir.create({ idempotent: true });
    }
    return dir;
};

/**
 * Normalize a stored relative filename (e.g. "card_123.jpg" or "cardImages/card_123.jpg")
 * down to a safe single-segment filename. Returns null for unsafe or empty values.
 */
export const extractCardImageFilename = (relativeValue) => {
    if (!relativeValue || typeof relativeValue !== 'string') return null;
    const trimmed = relativeValue.trim().replace(/\\/g, '/');
    if (!trimmed || trimmed.includes('..') || trimmed.startsWith('file://') || trimmed.startsWith('/')) {
        return null;
    }
    const stripped = trimmed.startsWith(`${CARD_IMAGES_DIR_NAME}/`)
        ? trimmed.slice(CARD_IMAGES_DIR_NAME.length + 1)
        : trimmed;
    if (!stripped || stripped.includes('/')) {
        return null;
    }
    return stripped;
};

/**
 * Resolve a stored relative card image filename to a local file:// URI.
 */
export const resolveCardImageUri = (relativeFilename) => {
    const filename = extractCardImageFilename(relativeFilename);
    if (!filename) return null;
    return new File(getCardImagesDir(), filename).uri;
};

export const formatStorageSize = (bytes) => {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const imageService = {
    async isSaveImagesEnabled() {
        try {
            const val = await AsyncStorage.getItem(SAVE_CARD_IMAGES_KEY);
            if (val === null) return true; // default on
            return val !== 'false';
        } catch {
            return true;
        }
    },

    async setSaveImagesEnabled(enabled) {
        try {
            await AsyncStorage.setItem(SAVE_CARD_IMAGES_KEY, enabled ? 'true' : 'false');
        } catch (err) {
            console.warn('[ImageService] Failed to save setting:', err);
        }
    },

    getUri(relativeFilename) {
        return resolveCardImageUri(relativeFilename);
    },

    /**
     * Resize source image to max 800px on the long side, compress at JPEG 0.7,
     * and store under document/cardImages/<unique>.jpg.
     * Returns only the relative filename (never uploaded to server).
     */
    async saveCardImage(sourceUri) {
        if (!sourceUri) return null;

        let initialRef = null;
        let finalRef = null;
        try {
            const dir = ensureCardImagesDir();

            initialRef = await ImageManipulator.manipulate(sourceUri).renderAsync();
            finalRef = initialRef;

            const width = initialRef.width || 0;
            const height = initialRef.height || 0;
            const longSide = Math.max(width, height);

            if (longSide > MAX_LONG_SIDE_PX) {
                const resizeTarget =
                    width >= height ? { width: MAX_LONG_SIDE_PX } : { height: MAX_LONG_SIDE_PX };
                finalRef = await ImageManipulator.manipulate(sourceUri).resize(resizeTarget).renderAsync();
            }

            const rendered = await finalRef.saveAsync({
                compress: JPEG_QUALITY,
                format: SaveFormat.JPEG,
            });

            const uniqueName = `card_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
            const destFile = new File(dir, uniqueName);
            const tempFile = new File(rendered.uri);
            tempFile.copy(destFile);

            try {
                if (tempFile.exists) tempFile.delete();
            } catch {
                // ignore cache cleanup error
            }

            return uniqueName;
        } catch (err) {
            console.warn('[ImageService] Failed to save card thumbnail:', err);
            return null;
        } finally {
            try {
                if (finalRef && finalRef !== initialRef && typeof finalRef.release === 'function') {
                    finalRef.release();
                }
                if (initialRef && typeof initialRef.release === 'function') {
                    initialRef.release();
                }
            } catch {
                // ignore SharedRef release errors
            }
        }
    },

    async deleteCardImage(relativeFilename) {
        const filename = extractCardImageFilename(relativeFilename);
        if (!filename) return;
        try {
            const file = new File(getCardImagesDir(), filename);
            if (file.exists) {
                file.delete();
            }
        } catch (err) {
            console.warn('[ImageService] Failed to delete card image:', err);
        }
    },

    async getStorageSizeBytes() {
        try {
            const dir = getCardImagesDir();
            if (!dir.exists) return 0;
            const entries = dir.list();
            let total = 0;
            for (const entry of entries) {
                if (entry instanceof Directory) continue;
                try {
                    const info = entry.info();
                    if (info && typeof info.size === 'number') {
                        total += info.size;
                    }
                } catch {
                    // skip unreadable file
                }
            }
            return total;
        } catch (err) {
            console.warn('[ImageService] Failed to compute storage size:', err);
            return 0;
        }
    },

    /**
     * Remove image files inside cardImages/ that are no longer referenced by any saved contact
     * across any local user partition in AsyncStorage.
     */
    async cleanupOrphanedImages() {
        try {
            const dir = getCardImagesDir();
            if (!dir.exists) return 0;

            const allKeys = await AsyncStorage.getAllKeys();
            const contactKeys = allKeys.filter((k) => k.startsWith(CONTACTS_STORAGE_PREFIX));
            const referenced = new Set();

            for (const key of contactKeys) {
                const raw = await AsyncStorage.getItem(key);
                if (!raw) continue;
                // Let parse errors abort cleanup to avoid accidental deletion on corrupt read
                const list = JSON.parse(raw);
                if (!Array.isArray(list)) continue;
                for (const contact of list) {
                    const filename = extractCardImageFilename(contact?.cardImageUri);
                    if (filename) referenced.add(filename);
                }
            }

            let deletedCount = 0;
            const entries = dir.list();
            for (const entry of entries) {
                if (entry instanceof Directory) continue;
                if (!referenced.has(entry.name)) {
                    try {
                        entry.delete();
                        deletedCount += 1;
                    } catch {
                        // ignore single deletion failure
                    }
                }
            }
            return deletedCount;
        } catch (err) {
            console.warn('[ImageService] Skipped orphan cleanup:', err);
            return 0;
        }
    },
};
