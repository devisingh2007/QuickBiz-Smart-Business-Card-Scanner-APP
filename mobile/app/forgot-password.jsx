import React, { useEffect, useState, } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, } from 'react-native';
import { SafeAreaView, } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, } from 'expo-router';
import { BorderRadius, Palette, Spacing, Typography, } from '@/constants/theme';
import { useTheme, } from '@/hooks/use-theme';
import { InputField, } from '@/components/ui/InputField';
import { PrimaryButton, } from '@/components/ui/PrimaryButton';
import { SunsetStripe, } from '@/components/ui/SunsetStripe';
import { IconSymbol, } from '@/components/ui/icon-symbol';
import { apiService, } from '@/services/api.service';

const EMAIL_PATTERN = /\S+@\S+\.\S+/;

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const {
    colors,
    isDark
  } = useTheme();

  const [step, setStep] = useState('email'); // 'email' | 'reset' | 'success'
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => {
      setCooldown(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const validateEmailStep = () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setErrors({
        email: 'Email address is required'
      });
      return false;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setErrors({
        email: 'Please enter a valid email address'
      });
      return false;
    }
    setErrors({});
    return true;
  };

  const validateResetStep = () => {
    const nextErrors = {};
    const cleanedCode = code.trim();
    if (!/^\d{6}$/.test(cleanedCode)) {
      nextErrors.code = 'Enter the 6-digit code sent to your email';
    }
    if (!newPassword) {
      nextErrors.newPassword = 'New password is required';
    } else if (newPassword.length < 8) {
      nextErrors.newPassword = 'Password must be at least 8 characters long';
    } else if (!/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      nextErrors.newPassword = 'Password must contain at least one letter and one number';
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = 'Passwords do not match';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleRequestCode = async () => {
    if (!validateEmailStep()) return;
    setLoading(true);
    try {
      await apiService.forgotPassword(email.trim().toLowerCase());
      setCooldown(60);
      setStep('reset');
    } catch (err) {
      Alert.alert('Request Failed', err?.message || 'Unable to request password reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (cooldown > 0 || loading) return;
    setLoading(true);
    try {
      await apiService.forgotPassword(email.trim().toLowerCase());
      setCooldown(60);
      Alert.alert('Code Sent', 'If an account matches this email, a new 6-digit code has been sent.');
    } catch (err) {
      Alert.alert('Resend Failed', err?.message || 'Unable to resend reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!validateResetStep()) return;
    setLoading(true);
    try {
      await apiService.resetPassword(email.trim().toLowerCase(), code.trim(), newPassword);
      setStep('success');
    } catch (err) {
      Alert.alert('Reset Failed', err?.message || 'Could not reset password. Verify the code and try again.');
    } finally {
      setLoading(false);
    }
  };

  return <SafeAreaView style={[styles.container, {
    backgroundColor: colors.background
  }]} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{
      flex: 1
    }}>
        <View style={[styles.topBar, {
        borderBottomColor: colors.borderSoft
      }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back to Sign In">
            <IconSymbol name="chevron.left" size={20} color={colors.textPrimary} />
            <Text style={[styles.backText, {
            color: colors.textPrimary
          }]}>Sign In</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.headerBlock}>
            <View style={[styles.iconBadge, {
            backgroundColor: isDark ? colors.surface : Palette.cream,
            borderColor: isDark ? colors.border : Palette.beigeDeep
          }]}>
              <IconSymbol name={step === 'success' ? 'checkmark.seal.fill' : 'lock.fill'} size={24} color={Palette.primary} />
            </View>
            <Text style={[styles.title, {
            color: colors.textPrimary
          }]}>
              {step === 'email' ? 'Reset Password' : step === 'reset' ? 'Enter Reset Code' : 'Password Updated'}
            </Text>
            <Text style={[styles.subtitle, {
            color: colors.textSecondary
          }]}>
              {step === 'email'
                ? 'Enter your account email to receive a 6-digit verification code valid for 15 minutes.'
                : step === 'reset'
                ? `We sent a 6-digit code to ${email.trim().toLowerCase()}. Enter it below with your new password.`
                : 'Your password has been changed and all active sessions on other devices have been invalidated.'}
            </Text>
          </View>

          <View style={[styles.formPanel, {
          backgroundColor: isDark ? colors.card : colors.surfaceCream,
          borderColor: isDark ? colors.cardBorder : colors.borderBeige
        }]}>
            {step === 'email' ? <>
                <InputField label="Email Address" placeholder="e.g. name@company.com" value={email} onChangeText={setEmail} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} leftIcon={<IconSymbol name="envelope.fill" size={16} color={colors.textMuted} />} />
                <PrimaryButton title="Send Reset Code" onPress={handleRequestCode} loading={loading} style={styles.submitBtn} />
              </> : step === 'reset' ? <>
                <InputField label="6-Digit Reset Code" placeholder="e.g. 123456" value={code} onChangeText={val => setCode(val.replace(/\D/g, '').slice(0, 6))} error={errors.code} keyboardType="number-pad" maxLength={6} autoCapitalize="none" leftIcon={<IconSymbol name="checkmark.circle.fill" size={16} color={colors.textMuted} />} />

                <InputField label="New Password" placeholder="Min 8 chars, 1 letter & 1 number" value={newPassword} onChangeText={setNewPassword} error={errors.newPassword} secureTextEntry={!showNewPassword} autoCapitalize="none" autoCorrect={false} leftIcon={<IconSymbol name="lock.fill" size={16} color={colors.textMuted} />} rightElement={<TouchableOpacity onPress={() => setShowNewPassword(v => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel={showNewPassword ? 'Hide password' : 'Show password'}>
                      <IconSymbol name={showNewPassword ? 'eye.slash' : 'eye'} size={18} color={colors.textMuted} />
                    </TouchableOpacity>} />

                <InputField label="Confirm Password" placeholder="Re-enter your new password" value={confirmPassword} onChangeText={setConfirmPassword} error={errors.confirmPassword} secureTextEntry={!showConfirmPassword} autoCapitalize="none" autoCorrect={false} leftIcon={<IconSymbol name="lock.fill" size={16} color={colors.textMuted} />} rightElement={<TouchableOpacity onPress={() => setShowConfirmPassword(v => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}>
                      <IconSymbol name={showConfirmPassword ? 'eye.slash' : 'eye'} size={18} color={colors.textMuted} />
                    </TouchableOpacity>} />

                <PrimaryButton title="Reset Password" onPress={handleResetPassword} loading={loading} style={styles.submitBtn} />

                <View style={styles.secondaryActions}>
                  <TouchableOpacity disabled={cooldown > 0 || loading} onPress={handleResendCode} accessibilityRole="button" accessibilityLabel="Resend reset code">
                    <Text style={[styles.linkText, {
                  color: cooldown > 0 ? colors.textMuted : Palette.primary
                }]}>
                      {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => {
                setStep('email');
                setErrors({});
              }} accessibilityRole="button" accessibilityLabel="Change email address">
                    <Text style={[styles.linkText, {
                  color: colors.textSecondary
                }]}>Change email</Text>
                  </TouchableOpacity>
                </View>
              </> : <PrimaryButton title="Back to Sign In" onPress={() => router.replace('/auth')} style={styles.submitBtn} />}
          </View>

          <View style={styles.closingStripe}>
            <SunsetStripe height={4} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>;
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  topBar: {
    height: 48,
    paddingHorizontal: Spacing.lg,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4
  },
  backText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '500'
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xxxl,
    flexGrow: 1,
    justifyContent: 'center'
  },
  headerBlock: {
    alignItems: 'center',
    marginBottom: Spacing.xl
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md
  },
  title: {
    ...Typography.heading1,
    fontSize: 25,
    textAlign: 'center',
    marginBottom: 6
  },
  subtitle: {
    ...Typography.bodySm,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: Spacing.sm
  },
  formPanel: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.xl,
    marginBottom: Spacing.lg
  },
  submitBtn: {
    marginTop: Spacing.sm
  },
  secondaryActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.lg
  },
  linkText: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  closingStripe: {
    alignItems: 'center'
  }
});
