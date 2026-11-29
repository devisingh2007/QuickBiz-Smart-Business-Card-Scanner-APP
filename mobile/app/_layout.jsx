import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider, } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter, } from 'expo-router';
import { StatusBar, } from 'expo-status-bar';
import { useEffect, useState, } from 'react';
import { View, ActivityIndicator, Platform, } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics, } from 'react-native-safe-area-context';
import 'react-native-reanimated';
import { ThemeProvider as AppThemeProvider, useTheme, } from '@/hooks/use-theme';
import { apiService, } from '@/services/api.service';
import { contactStore, } from '@/services/contact.store';
import { imageService, } from '@/services/image.service';
import { myCardStore, } from '@/services/my-card.store';
import { ErrorBoundary, } from '@/components/ErrorBoundary';
export const unstable_settings = {
  anchor: '(tabs)'
};
function RootNavigator() {
  const router = useRouter();
  const {
    isDark,
    colorScheme
  } = useTheme();
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const navigateToContactFromResponse = response => {
      const contactId = response?.notification?.request?.content?.data?.contactId;
      if (contactId) {
        router.push({
          pathname: '/contact-details',
          params: {
            id: String(contactId)
          }
        });
      }
    };
    Notifications.getLastNotificationResponseAsync().then(response => {
      if (response) {
        navigateToContactFromResponse(response);
      }
    }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(navigateToContactFromResponse);
    return () => sub.remove();
  }, [router]);
  return <NavigationThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{
      headerShown: false
    }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding/index" />
        <Stack.Screen name="auth" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="permissions/index" />
        <Stack.Screen name="review" options={{
        presentation: 'modal'
      }} />
        <Stack.Screen name="contact-details" />
        <Stack.Screen name="my-card" />
        <Stack.Screen name="my-card-edit" />
        <Stack.Screen name="analytics" />
        <Stack.Screen name="(tabs)" />
      </Stack>
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </NavigationThemeProvider>;
}
export default function RootLayout() {
  const [sessionRestored, setSessionRestored] = useState(false);
  useEffect(() => {
    // Restore JWT token from AsyncStorage before routing.
    // This ensures that authenticated users are not logged out on every Expo Go reload.
    apiService.restoreSession().finally(() => {
      setSessionRestored(true);
      imageService.cleanupOrphanedImages().catch(() => {});
      contactStore.initialize().then(() => contactStore.rescheduleReminders()).catch(() => {});
      myCardStore.syncWithCloud().catch(() => {});
    });
  }, []);

  // Block rendering until we know if the user has a stored session.
  if (!sessionRestored) {
    return <View style={{
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center'
    }}>
        <ActivityIndicator />
      </View>;
  }
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppThemeProvider>
        <ErrorBoundary>
          <RootNavigator />
        </ErrorBoundary>
      </AppThemeProvider>
    </SafeAreaProvider>;
}